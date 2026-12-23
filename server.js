import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT ?? 8080);

const root = process.env.SERVE_DIST === "1" ? path.join(__dirname, "dist", "pages") : __dirname;

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".jpg": "image/jpeg",
  ".js": "application/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function resolveRequestPath(requestUrl = "/") {
  const pathname = new URL(requestUrl, "http://localhost").pathname;
  const normalizedPath =
    pathname === "/" ? "/index.html" : pathname.replace(/^\/online-experiment(?=\/|$)/, "");
  return normalizedPath || "/index.html";
}

function sendNotFound(res) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
}

const server = http.createServer((req, res) => {
  const requestPath = resolveRequestPath(req.url);
  if (!/^\/(?:index\.html|app\.js|runtime-config\.js|styles\.css|vendor\/(?:jspsych-8\.2\.1-plugins-2\.1\.0\.js|jspsych-8\.2\.1\.css|NOTICE\.txt)|(?:logic|config|pages|assets)\/[\w./%-]+\.(?:js|jpg)|config\/invitations\.json)$/.test(requestPath)) {
    return sendNotFound(res);
  }
  const filePath = path.join(root, requestPath);
  const extension = path.extname(filePath);
  const contentType = MIME_TYPES[extension] ?? "text/plain; charset=utf-8";

  fs.readFile(filePath, (error, data) => {
    if (error) {
      sendNotFound(res);
      return;
    }

    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
