// 実際の招待を配布せず照合する。全リクエストをローカル資材または模擬応答で処理する。
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import puppeteer from "puppeteer";
import { parseLedger } from "./invitations.mjs";
import { parseCsv } from "../tests/browser-fixtures.mjs";
import { getEnabledStimuli, shuffleStimuliForParticipant } from "../config/stimuli.js";
import { renderInvitationReport } from "./invitation-report.mjs";

const { values: opts } = parseArgs({ options: {
  "private-dir": { type: "string" }, "public-state": { type: "string", default: "unknown" },
  "visual-only": { type: "boolean" },
} });
const root = fileURLToPath(new URL("../", import.meta.url));
const dir = await fs.realpath(path.resolve(opts["private-dir"]));
const rel = path.relative(root, dir);
assert.ok(path.isAbsolute(rel) || rel.startsWith(".." + path.sep), "Keep reports outside this repository");
const out = path.join(dir, "link-check" + (opts["visual-only"] ? "-visual" : ""));
const screens = path.join(out, "screens");
await fs.mkdir(screens, { recursive: true });
const { records, base } = parseLedger(await fs.readFile(path.join(dir, "invitations.csv")), false);
assert.equal(base, "https://takakat.github.io/brightness-matching/");
const active = records.filter((r) => r.status === "active");
const visual = [0, 1, 2].map((i) => active.find((r) => r.conditionIndex === i));
const others = active.filter((r) => !visual.includes(r));
assert.equal(new Set(active.map(r => r.url)).size, 60);
for (const i of [0, 1, 2]) assert.equal(active.filter(r => r.conditionIndex === i).length, 20);
const dist = path.join(root, "dist", "pages");
const built = new Map();
const mime = { ".html":"text/html", ".css":"text/css", ".js":"application/javascript", ".jpg":"image/jpeg", ".json":"application/json" };
for (const name of await fs.readdir(dist, { recursive: true })) {
  const contentType = mime[path.extname(name)];
  if (!contentType || name === "deploy-manifest.json") continue;
  const data = await fs.readFile(path.join(dist, name));
  assert.ok(data.equals(await fs.readFile(path.join(root, name))), "Rebuild before testing");
  built.set(name.replaceAll("\\", "/"), { contentType, body:data });
}
const runtime = built.get("runtime-config.js");
const config = runtime.body.toString();
assert.match(config, /allowTestMode: false/);
assert.match(config, /useConditionAssignment: false/);
assert.match(config, /saveData: (true|false)/);
assert.match(config, /experimentId: "[A-Za-z0-9_-]+"/);
const dummy = "OFFLINE_INVITATION_CHECK";
runtime.body = Buffer.from(config.replace("saveData: false", "saveData: true")
  .replace(/experimentId: "[A-Za-z0-9_-]+"/, 'experimentId: "' + dummy + '"'));
assert.equal(JSON.parse(built.get("config/invitations.json").body).test, false);
const origin = new URL(base).origin;

async function route(request, uploads) {
  const url = new URL(request.url());
  const method = request.method();
  if (method === "GET" && url.origin === origin && url.href.startsWith(base)) {
    const asset = url.pathname.slice(new URL(base).pathname.length) || "index.html";
    assert.ok(built.has(asset), "Unknown asset");
    return request.respond(built.get(asset));
  }
  if (method === "GET" && url.protocol === "blob:" && url.origin === origin) return request.continue();
  if (method === "GET" && url.protocol === "data:") return request.continue();
  if (method === "GET" && url.origin === origin && url.pathname === "/favicon.ico") return request.respond({status:204});
  assert.ok(url.href === "https://pipe.jspsych.org/api/data/", "Unexpected destination");
  const headers = { "access-control-allow-origin":origin, "access-control-allow-methods":"POST, OPTIONS",
    "access-control-allow-headers":"content-type" };
  if (method === "OPTIONS") return request.respond({ status:204, headers });
  assert.equal(method, "POST");
  const body = JSON.parse(request.postData() ?? await request.fetchPostData());
  assert.equal(body.experimentID, dummy);
  const kind = body.filename.split("_")[0];
  assert.ok(["consent","responses"].includes(kind) && !uploads.has(kind), "Invalid or duplicate submission");
  uploads.set(kind, body);
  return request.respond({ status:201, headers, contentType:"application/json", body:'{"message":"Success"}' });
}

const essay = "架空の動作確認用回答です。".repeat(13).slice(0,150);
const start = "#consent-submit-button";
const nextSD = "#jspsych-survey-likert-next";
const nextMatch = "#jspsych-html-button-response-btngroup button";
const nextWrite = "#jspsych-survey-text-next";
const id = n => "stimulus_" + String(n).padStart(3, "0");
function scenarios(record, detailed) {
  // 最低評価・最高評価を明示的に分け、残りの同点も検査する。
  const low = detailed ? 4 : (record.assignmentNo * 7 % 20) + 1;
  const high = (low + 12) % 20 + 1;
  const scores = Object.fromEntries(Array.from({length:20}, (_, i) =>
    [id(i+1), i+1 === low ? 0 : i+1 === high ? 10 : 1 + i % 9]));
  const ranked = Object.keys(scores).sort((a,b) => scores[a]-scores[b]);
  return { scores, ranked, writing: record.conditionIndex === 2 ? id(high) : id(low) };
}

async function consent(page, detailed, shot) {
  await page.waitForSelector(start, {visible:true});
  const initial = await page.evaluate(() => ({
    blank: ["signature","age","gender"].every(x=> !document.querySelector("#consent-"+x+"-input").value),
    checks: document.querySelectorAll("[data-consent-index]:not(:checked)").length,
    disabled: document.querySelector("#consent-submit-button").disabled,
    normal: !location.search && !("experimentState" in window),
    notice: ["Google Drive", "氏名", "完了コード"].every(s=>document.body.innerText.includes(s)),
  }));
  assert.deepEqual(initial, {blank:true, checks:6, disabled:true, normal:true, notice:true});
  if (detailed) await shot("consent");
  for (const el of await page.$$("[data-consent-index]")) await el.click();
  await page.type("#consent-age-input","30");
  await page.select("#consent-gender-input","prefer_not_to_say");
  assert.ok(await page.$eval(start, b=>b.disabled));
  await page.type("#consent-signature-input","Test User");
  assert.ok(await page.$eval(start,b=>!b.disabled));
  await page.click(start);
}

// 57件は各画面のフォームとキーイベントを使用。内部の実験状態・選定・保存処理には触れない。
async function automatic(page, scenario, group) {
  await page.waitForFunction((scores, writing, group, essay) => {
    const q = s=>document.querySelector(s);
    if (q(".finish-card")) return true;
    const btn = q("#jspsych-survey-likert-next, #jspsych-survey-text-next, #jspsych-html-button-response-btngroup button");
    if (!btn || btn.dataset.processed) return false;
    const img = q("img.sd-image,img.matching-stimulus,img.writing-target");
    if (!img || !img.complete || (q(".matching-shell") && btn.disabled)) return false;
    if (!img.naturalWidth || !img.getBoundingClientRect().width) throw Error("image");
    const artwork = img.src.split("/").pop().split(".")[0];
    btn.dataset.processed = "1";
    if (q(".sd-image")) {
      const radios = [...document.querySelectorAll("input[type=radio]")];
      if (![176,187].includes(radios.length) || radios.some(r=>r.checked)) throw Error("SD input");
      radios.forEach((radio,i) => {
        if (Number(radio.value) === (i >= 176 ? 10 : scores[artwork])) radio.click();
      });
    } else if (q("#comparison-patch")) {
      document.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight"}));
    } else if (q("textarea")) {
      const prompt = q(".writing-prompt-block").innerText;
      if (!prompt.includes(group === 0 ? "推薦文" : "客観的に記述") || writing !== artwork) throw Error("writing target");
      const area = q("textarea");
      if (!btn.disabled || area.value) throw Error("writing initial");
      area.value = essay.slice(0,149);
      area.dispatchEvent(new Event("input",{bubbles:true}));
      if (!btn.disabled) throw Error("writing 149");
      area.value = essay;
      area.dispatchEvent(new Event("input",{bubbles:true}));
    } else throw Error("unexpected trial");
    if (btn.disabled) throw Error("disabled");
    btn.click();
    return false;
  },{polling:12,timeout:75000},scenario.scores,scenario.writing,group,essay);
}

// 代表3件はブラウザのマウス座標・キーボードで最後まで進める。
async function detailedTrials(page, scenario, group, shot, stage) {
  async function next(selector) {
    const button = await page.waitForSelector(selector, {visible:true});
    await button.click();
    await page.waitForFunction(el=>!el.isConnected, {polling:15}, button);
    await button.dispose();
  }
  async function sd(phase, count) {
    for (let i=0; i<count; i++) {
      stage(phase+" SD "+(i+1));
      await page.waitForSelector("img.sd-image",{visible:true});
      const artwork = await page.$eval(".sd-image", img=>img.src.split("/").pop().split(".")[0]);
      const radios = await page.$$eval("input[type=radio]", all=>all.map(el=>[el.name,el.value,el.checked]));
      assert.ok([16*11,17*11].includes(radios.length) && radios.every(x=>!x[2]));
      if (phase==="pre" && i===0) await shot("sd");
      for (let k=0; k<radios.length/11; k++) {
        const value = k===16 ? 10 : scenario.scores[artwork];
        const position = await page.evaluate(index=>{
          const radio = document.querySelectorAll("input[type=radio]")[index];
          radio.scrollIntoView({block:"end",behavior:"instant"});
          const b=radio.getBoundingClientRect();
          const x=b.x+b.width/2, y=b.y+b.height/2;
          if (document.elementFromPoint(x,y)!==radio) throw Error("radio obscured");
          return {x,y};
        }, k*11+value);
        await page.mouse.click(position.x, position.y);
      }
      assert.equal((await page.$$("input[type=radio]:checked")).length,radios.length/11);
      await next(nextSD);
    }
  }
  async function match(phase) {
    for (let i=0;i<20;i++) {
      stage(phase+" matching "+(i+1));
      await page.waitForSelector("#comparison-patch",{visible:true});
      const layout = await page.evaluate(()=>{
        const image = document.querySelector(".matching-stimulus");
        const left=image.getBoundingClientRect();
        const right=document.querySelector("#comparison-patch").getBoundingClientRect();
        return image.naturalWidth>0 && left.left>=0 && left.right<right.left &&
          right.right<=innerWidth && Math.abs(left.height-right.height)<1 &&
          Math.abs(left.width-right.width)<1 &&
          Math.abs(left.width-left.height*image.naturalWidth/image.naturalHeight)<1;
      });
      assert.ok(layout, "painting and patch placement");
      if (!i && phase==="pre") await shot("matching");
      const read = ()=>page.$eval("#comparison-patch",p=>Number(getComputedStyle(p).backgroundColor.match(/\d+/)[0]));
      const initial = await read();
      await page.keyboard.press("a");
      assert.equal(await read(), initial-1);
      await page.keyboard.press("d");
      assert.equal(await read(),initial);
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      assert.equal(await read(),initial+1);
      await next(nextMatch);
    }
  }
  await sd("pre",20);
  await match("pre");
  stage("writing");
  await page.waitForSelector("textarea",{visible:true});
  assert.ok(await page.$eval(".writing-target", (im,id)=>im.naturalWidth>0 && im.src.endsWith("/"+id+".jpg"),scenario.writing));
  const prompt=await page.$eval(".writing-prompt-block",p=>p.innerText);
  assert.ok(prompt.includes(group===0 ? "推薦文" : "客観的に記述"));
  // jsPsychの自動フォーカス後も教示の冒頭が表示されているか確認する。
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await shot("writing");
  const top = await page.$eval(".writing-prompt-block",p=>p.getBoundingClientRect().top);
  assert.ok(top>=0,"Writing prompt starts outside viewport");
  assert.equal(await page.$eval("textarea",a=>a.value),"");
  await page.click("textarea");
  await page.keyboard.sendCharacter(essay.slice(0,149)+" ");
  assert.equal(await page.$eval("#writing-count",c=>c.innerText),"149");
  assert.ok(await page.$eval(nextWrite,b=>b.disabled));
  await page.keyboard.press("Backspace");
  await page.keyboard.sendCharacter(essay.slice(149));
  assert.equal(await page.$eval("#writing-count",c=>c.innerText),"150");
  assert.ok(await page.$eval(nextWrite,b=>!b.disabled));
  await next(nextWrite);
  await match("post");
  await sd("post",10);
}

function checkFiles(uploads, record, scenario, detailed) {
  assert.equal(uploads.size,2);
  const consents=parseCsv(uploads.get("consent").data);
  const data=uploads.get("responses").data;
  const rows=parseCsv(data);
  assert.equal(consents.length,1);
  assert.equal(rows.length,71);
  const c=consents[0];
  assert.equal(c.consent_signature,"Test User");
  assert.ok(c.consent_complete==="true" && c.consent_agreed_count==="6" && c.consent_date);
  assert.ok(c.participant_id===record.participantId && c.attempt_id && !("completion_code" in c));
  for (const [kind,upload] of uploads) {
    assert.ok(upload.filename === [kind, record.participantId, c.attempt_id].join("_")+".csv");
    assert.ok(!upload.data.includes(record.token));
  }
  assert.ok(!/Test User|consent_signature|consent_date/.test(data));
  const code = rows[0].completion_code;
  assert.match(code,/^[A-HJ-NP-Z2-9]{10}$/);
  assert.ok(rows.every(r=> r.participant_id===record.participantId && r.attempt_id===c.attempt_id &&
    r.condition_index===String(record.conditionIndex) && r.condition_id===record.conditionId &&
    r.condition_source==="invite" && r.completion_code===code && r.consent_gender==="prefer_not_to_say" &&
    r.consent_age==="30" && r.selected_target_stimulus_id===scenario.ranked[0]));
  const phases={pre_sd:20,pre_matching:20,writing:1,post_matching:20,post_sd:10};
  assert.deepEqual(rows.map(r=>r.phase),Object.entries(phases).flatMap(([p,n])=>Array(n).fill(p)));
  const preOrder=shuffleStimuliForParticipant(getEnabledStimuli(20),record.participantId).map(s=>s.id);
  const matchingOrder=scenario.ranked.slice(0,5).flatMap(s=>Array(4).fill(s));
  for (const phase of ["pre","post"]) {
    const sd=rows.filter(r=>r.phase===phase+"_sd");
    assert.deepEqual(sd.map(r=>r.stimulus_id),phase==="pre" ? preOrder : scenario.ranked.slice(0,10));
    assert.ok(sd.every(r=> r.sd_question_count==="16" && +r.evaluation_score===scenario.scores[r.stimulus_id]));
    const checks=sd.filter(r=>r.attention_check_present==="true");
    assert.equal(checks.length,phase==="pre"?3:2);
    assert.ok(checks.every(r=>r.attention_check_passed==="true"));
    const matching=rows.filter(r=>r.phase===phase+"_matching");
    assert.deepEqual(matching.map(r=>r.stimulus_id),matchingOrder);
    for (const stimulus of scenario.ranked.slice(0,5)) {
      const trials=matching.filter(r=>r.stimulus_id===stimulus);
      assert.deepEqual(trials.map(r=>r.matching_start_direction).sort(),["bright_start","bright_start","dark_start","dark_start"]);
      for (const r of trials) {
        const initial=+r.matching_initial_value;
        const [min,max]=r.matching_start_direction==="bright_start"?[160,224]:[32,96];
        assert.ok(initial>=min && initial<=max && +r.matching_value===initial+1);
        assert.equal(+r.matching_adjustment_count,detailed?5:1);
      }
    }
  }
  const w=rows.find(r=>r.phase==="writing");
  assert.equal(w.stimulus_id,scenario.writing);
  assert.equal(w.writing_task_stimulus_role,record.conditionIndex===2?"non_target":"target");
  assert.ok(w.essay===essay && w.char_count==="150");
  return {code,attempt:c.attempt_id};
}

const browser = await puppeteer.launch({headless:true, args:[
  "--disable-background-networking", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
  "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND",
]});
const session = await browser.target().createCDPSession();
const downloads=new Map();
session.on("Browser.downloadProgress", ({state,filePath})=>{
  if (state==="completed" && filePath) downloads.get(path.dirname(filePath))?.push(path.basename(filePath));
});
const codes=new Set(), attempts=new Set();
const results=[];
async function test(record) {
  const detailed=visual.includes(record);
  const group=record.conditionIndex;
  const no=record.assignmentNo;
  const result={no,group,visual:detailed,ok:false};
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),"bm-link-"));
  const context=await browser.createBrowserContext();
  const received=[];
  const uploads=new Map();
  const errors=[];
  downloads.set(temp,received);
  let step="prepare";
  try {
    await session.send("Browser.setDownloadBehavior",{behavior:"allow",browserContextId:context.id,downloadPath:temp,eventsEnabled:true});
    const page=await context.newPage();
    await page.setViewport({width:detailed?[1440,1366,1280][group]:1280,height:detailed?960:800});
    page.setDefaultTimeout(45000);
    await page.setBypassServiceWorker(true);
    await page.setCacheEnabled(true);
    await page.setRequestInterception(true);
    page.on("request",req=>route(req,uploads).catch(err=>{
      errors.push(err);
      if (!req.isInterceptResolutionHandled()) return req.abort().catch(()=>{});
    }));
    page.on("pageerror",e=>errors.push(e));
    async function shot(name) {
      await page.evaluate(async()=>{await document.fonts.ready});
      await page.screenshot({path:path.join(screens,"group-"+group+"-"+name+".png"), fullPage:name==="finish" || name==="consent"});
    }
    const scenario=scenarios(record,detailed);
    step="startup";
    await page.goto(record.url,{waitUntil:"load"});
    assert.ok(page.url()===record.url);
    await page.waitForSelector(start);
    if (detailed) await page.reload({waitUntil:"load"});
    step="consent";
    const studyTitle = await page.$eval(".consent-document h2", el => el.innerText.trim());
    const metadataTitle = await page.$$eval(".consent-meta-label", labels =>
      labels.find(el => el.innerText.trim() === "研究課題名")?.nextElementSibling?.innerText.trim());
    assert.ok(studyTitle && studyTitle === metadataTitle);
    await consent(page,detailed,shot);
    assert.equal(uploads.size,0);
    step="trials";
    if (detailed) await detailedTrials(page,scenario,group,shot,s=>{step=s;});
    else await automatic(page,scenario,group);
    step="finish";
    await page.waitForSelector("#completion-code",{visible:true});
    assert.equal(errors.length,0);
    step="debriefing";
    const debriefing = await page.$eval(".finish-card .lead", el => el.innerText.trim());
    assert.ok(debriefing.startsWith("事前説明では「" + studyTitle + "」とお伝えしましたが、"));
    step="CSV";
    const {code,attempt}=checkFiles(uploads,record,scenario,detailed);
    assert.ok(!codes.has(code) && !attempts.has(attempt));
    codes.add(code);
    attempts.add(attempt);
    step="completion code";
    assert.ok(await page.$eval("#completion-code",(el,expected)=>el.innerText.trim()===expected,code));
    assert.equal(await page.$("#support-code,#download-consent"),null);
    assert.ok(await page.$("#download-responses"));
    assert.ok(await page.$eval(".finish-card",el=>el.innerText.includes("完了コードだけ") && el.innerText.includes("検収")));
    const readable = await page.$eval("#download-responses", b => {
      const style=getComputedStyle(b);
      return style.color!==style.backgroundColor && b.innerText.includes("回答用を再保存");
    });
    assert.ok(readable,"Invisible backup button label");
    if (detailed) {
      // 確認資料の画像には実際の参加者ID・ダミー完了コードを残さない。
      await page.addStyleTag({content:".backups code,#completion-code{filter:blur(9px)}"});
      await shot("finish");
    }
    step="download";
    const response=uploads.get("responses");
    async function verifyDownload() {
      const deadline=Date.now()+10000;
      while(!received.length && Date.now()<deadline) await delay(50);
      assert.ok(received.shift()===response.filename);
      const files=await fs.readdir(temp);
      assert.ok(files.length===1 && files[0]===response.filename);
      const file=path.join(temp,response.filename);
      const bytes=await fs.readFile(file,"utf8");
      assert.ok(bytes.replace(/^\uFEFF/,"")===response.data);
      await fs.unlink(file);
    }
    await verifyDownload();
    if (detailed) {
      await page.click("#download-responses");
      await verifyDownload();
    }
    assert.ok(!errors.length && !received.length && uploads.size===2);
    Object.assign(result,{ok:true,rows:71,checks:5,matching:40,files:uploads.size,downloaded:true});
  } catch (err) {
    result.error=step;
    // エラー本文にはURLやIDが含まれる場合があるため、種類と行番号のみ記録する。
    const cause=errors[0]??err;
    const at=cause.stack?.match(/check-invitation-links\.mjs:(\d+)/)?.[1];
    console.log("FAIL", no, group, step, cause.name, "line",at);
  } finally {
    await context.close();
    downloads.delete(temp);
    assert.equal(path.dirname(temp),path.resolve(os.tmpdir()));
    assert.ok(path.basename(temp).startsWith("bm-link-"));
    await fs.rm(temp,{recursive:true,force:true,maxRetries:3});
    results.push(result);
    if (detailed || results.length%3===0) console.log("Checked",results.length,"passed",results.filter(r=>r.ok).length,
      detailed?"visual group "+group+" #"+no:"");
  }
}
try {
  const running=visual.map(test);
  if (!opts["visual-only"]) {
    const queue=[...others];
    for (let i=0;i<2;i++) running.push((async()=>{while(queue.length) await test(queue.shift());})());
  }
  await Promise.all(running);
} finally {
  await browser.close();
}
const report={testedAt:new Date().toISOString(),publicState:opts["public-state"],results:results.sort((a,b)=>a.no-b.no)};
await fs.writeFile(path.join(out,"results.json"),JSON.stringify(report,null,2)+"\n");
await fs.writeFile(path.join(out,"index.html"),renderInvitationReport(report));
console.log("Passed by group", [0,1,2].map(g=>results.filter(r=>r.ok&&r.group===g).length));
if (results.some(r=>!r.ok) || results.length!==(opts["visual-only"]?3:60)) process.exitCode=1;
