import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const script = html.slice(html.indexOf('<script type="module">'));
const markup = html.slice(html.indexOf("<header>"), html.indexOf('<script type="module">'));

test("every element the script looks up by id exists exactly once", () => {
  const generated = new Set([...script.matchAll(/id="([\w-]+)"/g)].map(m => m[1]));
  const wanted = new Set([...script.matchAll(/\$\((?:'|")([\w-]+)(?:'|")\)/g)].map(m => m[1]));
  for (const id of wanted) {
    const count = markup.split(`id="${id}"`).length - 1;
    assert.ok(count === 1 || (count === 0 && generated.has(id)), `${id}: ${count}`);
  }
});

test("each settings area says whether it affects one stage or all of them", () => {
  const left = markup.slice(markup.indexOf('<aside class="panel">'), markup.indexOf('<section class="workspace">'));
  const right = markup.slice(markup.indexOf('<aside class="panel right">'));
  const shared = left.slice(left.indexOf('data-pane="shared"'));
  assert.match(shared, /class="scope global"><b>影響全部關卡/);
  assert.match(left.slice(0, left.indexOf('data-pane="shared"')), /<b>只影響這一關<\/b>/);
  assert.match(right, /<b>只影響這一關<\/b>/);
  for (const id of ["globalDishList", "monsterCatalog", "nodeCatalog", "ingredientCatalog"]) assert.ok(shared.includes(`id="${id}"`), id);
  for (const id of ["inspector", "stageMetaEditor", "menuList", "starThresholdEditor"]) assert.ok(right.includes(`id="${id}"`), id);
});

test("catalog rows render their remove buttons instead of NaN", () => {
  assert.doesNotMatch(script, /'\+\s*\+\s*'/);
});

test("the side panels fold with named buttons that keep their name and swap + for −", () => {
  const bar = markup.slice(markup.indexOf('<section class="workspace">'), markup.indexOf('id="layerToolbar"'));
  assert.match(bar, /<div class="bar"><button class="btn fold" id="fsLeftBtn"[^>]*aria-expanded="true">全域資訊欄<span class="sign" aria-hidden="true">−<\/span><\/button>/);
  assert.match(bar, /id="fsRightBtn"[^>]*aria-expanded="true">關卡資訊欄<span class="sign" aria-hidden="true">−<\/span><\/button><\/div>/);
  assert.match(script, /\.sign'\)\.textContent=shown\?'−':'＋'/);
  assert.doesNotMatch(html, /prevStageBtn|nextStageBtn/);
});

test("every menu starts folded; only a failed publish check opens by itself", () => {
  for (const tag of markup.match(/<details[^>]*>/g)) assert.doesNotMatch(tag, /\sopen/, tag);
  const opened = script.match(/<details[^\n]{0,80}? open'/g) || [];
  assert.deepEqual(opened, ["<details'+(x.ok?'':' open'"]);
});
