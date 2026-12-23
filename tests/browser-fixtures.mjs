import assert from "node:assert/strict";

export function parseCsv(csv) {
  const text = csv.replace(/^\uFEFF/, "").replace(/\r?\n?$/, "\n");
  const cells = /(?:"((?:[^"]|"")*)"|([^,"\r\n]*))(,|\r?\n)/y;
  const rows = [];
  let fields = [];
  while (cells.lastIndex < text.length) {
    const match = cells.exec(text);
    assert.ok(match, "Malformed CSV");
    fields.push(match[1]?.replaceAll('""', '"') ?? match[2]);
    if (match[3] !== ",") {
      rows.push(fields);
      fields = [];
    }
  }
  const names = rows.shift();
  assert.equal(new Set(names).size, names.length);
  return rows.map((values) => {
    assert.equal(values.length, names.length);
    return Object.fromEntries(names.map((name, index) => [name, values[index]]));
  });
}
