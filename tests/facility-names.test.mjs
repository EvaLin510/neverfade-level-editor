import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// User 2027-01-03: 加工臺/加工台 -> 爐台, 交付臺/交付台 -> 送餐區.
// published/ is the author's published data and is not rewritten here.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OLD_NAMES = /加工[臺台站]|交付[臺台]|送餐[臺台]/;

function collect(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) collect(path, out);
    else if (/\.(mjs|html|json)$/.test(name)) out.push(path);
  }
  return out;
}

test("facility display names are 爐台 and 送餐區 everywhere", () => {
  const files = [...collect(join(ROOT, "src")), ...collect(join(ROOT, "data")), join(ROOT, "index.html")];
  let stove = 0, hatch = 0;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, OLD_NAMES, `${file} still uses an old facility name`);
    stove += (text.match(/爐台/g) || []).length;
    hatch += (text.match(/送餐區/g) || []).length;
  }
  assert.ok(stove > 0 && hatch > 0, "new names must actually appear");
});
