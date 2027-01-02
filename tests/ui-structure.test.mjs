import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const script = html.slice(html.indexOf('<script type="module">'));
const markup = html.slice(html.indexOf("<body>"), html.indexOf('<script type="module">'));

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
  assert.match(shared, /class="panel-title">全部關卡共用/);
  for (const id of ["globalDishList", "monsterCatalog", "nodeCatalog", "ingredientCatalog"]) assert.ok(shared.includes(`id="${id}"`), id);
  for (const id of ["palette", "inspector", "stageMetaEditor", "menuList", "starThresholdEditor"]) assert.ok(right.includes(`id="${id}"`), id);
});

test("catalog rows render their remove buttons instead of NaN", () => {
  assert.doesNotMatch(script, /'\+\s*\+\s*'/);
});

test("the side panels fold with named buttons that keep their name and swap + for −", () => {
  const bar = markup.slice(markup.indexOf('<section class="workspace">'), markup.indexOf('<div class="stage-sizer">'));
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

test("everything needed to save and publish stays reachable in fullscreen", () => {
  // .workspace is the element that goes fullscreen; anything outside it disappears.
  const workspace = markup.slice(markup.indexOf('<section class="workspace">'), markup.indexOf("</section>"));
  for (const id of ["presetSelect", "copyStageBtn", "draftStatus", "saveBtn", "fetchPublishedBtn", "publishPassword", "publishBtn", "publishAllBtn", "publishPath", "toast"]) assert.ok(workspace.includes(`id="${id}"`), id);
});

test("placing an object keeps the palette open; picking one on the map shows its settings", () => {
  assert.match(markup, /data-tab="place" aria-selected="true">放置</);
  assert.match(script, /select\(o\.id,true\)/);
  assert.match(script, /if\(id!==null&&!keepTab\)showTab\('right','object'\)/);
});

test("the map keeps the room: two toolbar rows, no standing instructions", () => {
  const workspace = markup.slice(markup.indexOf('<section class="workspace">'), markup.indexOf('<div class="stage-sizer">'));
  assert.equal(workspace.split('<header>').length + workspace.split('<div class="bar').length - 2, 2);
  assert.doesNotMatch(markup, /<p class="hint"/);
  // Long labels wrap the rows on a phone held sideways (about 770px of room).
  for (const [, label] of workspace.matchAll(/<button class="btn(?! fold)[^>]*>([^<]*)</g)) assert.ok([...label].length <= 7, label);
  const rows = [...workspace.replace(/<div class="menu-pop[\s\S]*?<\/details>/g, "").matchAll(/<button class="btn(?! fold)[^>]*>([^<]*)</g)];
  for (const [, label] of rows) assert.ok([...label].length <= 4, label);
});

test("a phone held sideways starts with both panels folded and opens one at a time", () => {
  assert.match(script, /matchMedia\('\(min-width:761px\) and \(max-width:1000px\)'\)/);
  assert.match(script, /if\(tight\.matches&&!isOpen\(side\)&&isOpen\(other\)\)togglePanel/);
});

test("every module import carries the same version, so a browser never mixes an old file with new ones", () => {
  const src = new URL("../src/", import.meta.url), versions = new Set();
  for (const text of [html, ...fs.readdirSync(src).map(file => fs.readFileSync(new URL(file, src), "utf8"))]) {
    for (const [, path] of text.matchAll(/^import [^\n]* from ['"](\.[^'"]+)['"]/gm)) versions.add(path.split("?v=")[1]);
  }
  assert.equal(versions.size, 1, [...versions].join(", ")); assert.ok(![...versions].includes(undefined));
});

test("merging with online leaves no undo step that would bring the old version back", () => {
  const adopt = html.split(" adopt({take,shared,base,changed}){")[1].split("\n },")[0];
  assert.match(adopt, /undoStack\.length=redoStack\.length=0;historyEpoch\+\+/);
  assert.match(html, /if\(epoch===historyEpoch\)historyCommit\(before\)/);
});

test("the version check can only ask for a version that exists", () => {
  const { minimum } = JSON.parse(fs.readFileSync(new URL("../data/editor-version.json", import.meta.url), "utf8"));
  const current = html.match(/const EDITOR_VERSION='(\w+)'/)[1];
  assert.ok(minimum <= current); assert.ok(html.includes("online-sync.mjs?v=" + current), "EDITOR_VERSION matches ?v=");
});

test("menu and settings share one tab: what the publish check reads sits above it", () => {
  const right = markup.slice(markup.indexOf('<aside class="panel right">'));
  assert.deepEqual([...right.matchAll(/data-tab="(\w+)"/g)].map(x => x[1]), ["place", "object", "stage"]);
  const at = ["menuList", "stageMetaEditor", "stageFeasibility", "starThresholdEditor", "backgroundPicker", "stageName"].map(id => right.indexOf(`id="${id}"`));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.ok(at.every(x => x > right.indexOf('data-pane="stage"')));
});
