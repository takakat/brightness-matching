import assert from "node:assert/strict";
import { localConsentDate, createConsentTrial } from "../pages/consent.js";

process.env.TZ = "Asia/Tokyo";
for (const expected of ["2026-01-01", "2026-12-23", "2028-02-29"]) {
  for (const hour of ["00:00:00", "08:59:59", "09:00:00", "23:59:59"]) {
    const time = new Date(expected + "T" + hour + "+09:00");
    assert.equal(localConsentDate(time), expected);
  }
}
globalThis.window = { location: { search: "" } };
const today = localConsentDate();
assert.ok(createConsentTrial({}).stimulus.includes('id="consent-date-input" type="date" value="' + today + '"'));
console.log("PASS consent date in local time, including the Japanese midnight and UTC boundaries");
