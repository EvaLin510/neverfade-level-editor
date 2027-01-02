import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkStage, spawnedNodeCounts, unreachablePlatforms } from "../src/stage-check.mjs";
import { mapContentChanged, sameDocument } from "../src/editor-core.mjs";

const catalog = {
  ingredients: [{ id: "herb", name: "草藥" }, { id: "meat", name: "獸肉" }],
  nodeTypes: [{ id: "herb", outputs: [{ ingredient: "herb", qty: 1 }] }],
  monsters: [{ id: "wolf", rank: "normal", meatYield: 1, drops: [{ item: "meat", rate: 1 }] }],
  dishes: [{ id: "stew", recipe: [{ ingredient: "herb", qty: 1 }, { ingredient: "meat", qty: 2 }] }]
};
const ground = { id: "ground", x: 0, y: 360, w: 1200, h: 50 };
const stage = ({ herbs = 3, wolves = 2, stew = 6, layout = {}, stations = [{ id: "a" }, { id: "b", minPartySize: 4 }] } = {}) => ({
  layout: { platforms: [ground], nodeSpots: Array.from({ length: herbs }, () => ({ resourceTypeId: "herb" })), ...layout },
  processingStations: stations,
  stageConfig: { timeSec: 420, enemyWaveIntervalSec: 80, nodeRespawnSec: 55, nodes: { herb: herbs }, goals: { stew }, reserveGoals: { stew: 4 }, enemies: [{ id: "wolf", count: wolves * 2 }], customContent: catalog }
});

test("a stage with enough of everything passes", () => assert.equal(checkStage(stage()).ok, true));

const herbRow = document => checkStage(document).supply.find(x => x.label === "草藥");

// 420s with 28s respawn (four players) gives 13 harvests a point; the menu uses 20 herbs, 65% of 31.
test("gathering is compared in portions, like monster drops; too little is refused with the points to add", () => {
  const row = herbRow(stage({ herbs: 2 }));
  assert.deepEqual([row.ok, row.have, row.total, row.unit, row.party], [false, 26, 31, "份採集", 4]);
  assert.equal(row.text, "少 5 份：再放 1 個「草藥」");
  const layout = { nodeSpots: [{ resourceTypeId: "herb" }, { resourceTypeId: "herb" }, { resourceTypeId: "__disabled__" }] };
  assert.match(herbRow(stage({ herbs: 2, layout })).text, /或改用停用的點（有 1 個）/);
  assert.equal(herbRow(stage({ herbs: 3 })).ok, true);
});

const only = (goals, custom = {}, config = {}) => {
  const base = stage({ herbs: 1 });
  return { ...base, stageConfig: { ...base.stageConfig, goals, reserveGoals: {}, ...config, customContent: { ...catalog, ...custom } } };
};

test("exactly enough portions passes, one more serving does not", () => {
  const nodeTypes = [{ id: "herb", harvestsPerNode: 4, outputs: [{ ingredient: "herb", qty: 5 }] }];
  const row = (servings, herbs) => herbRow({ ...only({ herb: servings }, { nodeTypes }), layout: { platforms: [ground], nodeSpots: Array.from({ length: herbs }, () => ({ resourceTypeId: "herb" })) } });
  assert.deepEqual([row(13, 2).have, row(13, 2).total, row(13, 2).ok], [40, 40, true]);
  assert.deepEqual([row(14, 2).have, row(14, 2).total, row(14, 2).ok], [40, 44, false]);
});

test("every source of an ingredient adds up: several kinds of point and monster drops", () => {
  const nodeTypes = [...catalog.nodeTypes, { id: "bush", name: "草叢", outputs: [{ ingredient: "herb", qty: 2 }] }];
  const base = only({ herb: 12 }, { nodeTypes });
  const both = { ...base, layout: { ...base.layout, nodeSpots: [{ resourceTypeId: "herb" }, { resourceTypeId: "bush" }] } };
  assert.deepEqual([herbRow(base).ok, herbRow(both).ok, herbRow(both).have], [false, true, 21]);
  const monsters = [{ id: "wolf", rank: "normal", drops: [{ item: "herb", rate: 1 }] }];
  const mixed = herbRow({ ...both, stageConfig: { ...both.stageConfig, customContent: { ...catalog, nodeTypes, monsters } } });
  assert.deepEqual([mixed.ok, mixed.unit, mixed.have > 21], [true, "份採集＋掉落", true]);
});

test("an ingredient without any source is named: refused on the menu, a reminder when only reserve dishes use it", () => {
  const ingredients = [...catalog.ingredients, { id: "ore", name: "礦石" }];
  const nowhere = report => report.supply.find(x => x.label === "礦石");
  const refused = checkStage(only({ ore: 2 }, { ingredients }));
  assert.deepEqual([refused.ok, nowhere(refused).ok, nowhere(refused).have], [false, false, 0]);
  assert.match(nowhere(refused).text, /^這關沒有來源，少 \d+ 份/);
  const reminded = checkStage(only({ herb: 1 }, { ingredients }, { reserveGoals: { ore: 2 } }));
  assert.deepEqual([reminded.ok, nowhere(reminded).ok, nowhere(reminded).warn], [true, true, true]);
  assert.match(nowhere(reminded).text, /^這關沒有來源，備用少 \d+ 份；不影響發布$/);
  const unplaced = herbRow(stage({ herbs: 0 }));
  assert.match(unplaced.text, /^這關沒有來源，少 31 份：再放 3 個/);
});

test("too few monsters for the meat on the menu is refused", () => {
  assert.equal(checkStage(stage({ wolves: 1 })).supply.find(x => x.label === "獸肉").ok, false);
});

test("one line per ingredient: normal menu, with the reserve dishes added, and what the map gives", () => {
  const row = (document, label) => { const found = checkStage(document).supply.filter(x => x.label === label); assert.equal(found.length, 1); return found[0]; };
  const meat = wolves => { const x = row(stage({ wolves }), "獸肉"); return [x.ok, x.warn, x.have >= x.need, x.have >= x.total]; };
  assert.deepEqual(meat(1), [false, false, false, false]);
  assert.deepEqual(meat(2), [true, true, true, false]);
  assert.deepEqual(meat(4), [true, false, true, true]);
  assert.match(row(stage({ wolves: 2 }), "獸肉").text, /^備用少 \d+ 份；不影響發布$/);
  // Gathering has to cover the reserve dishes too: 12 servings are 19, with reserve 31.
  const herb = row(stage({ herbs: 2 }), "草藥");
  assert.deepEqual([herb.need, herb.total, herb.have, herb.ok], [19, 31, 26, false]);
});

test("a stage without a four-player station is refused", () => {
  const report = checkStage(stage({ stations: [{ id: "a" }] }));
  assert.equal(report.ok, false);
  assert.match(report.lines.find(x => x.label === "四人加工台").text, /沒有放/);
});

test("node counts follow the game: typed spots always spawn, random ones fill the quota", () => {
  const spots = ["herb", "herb", "__random__", "__disabled__", undefined].map(resourceTypeId => ({ resourceTypeId }));
  assert.deepEqual(spawnedNodeCounts(spots, { herb: 3, berry: 4 }), { herb: 3, berry: 1 });
});

test("jump height is the game's 60px; a ladder opens higher platforms", () => {
  const at = (y, ladders = []) => unreachablePlatforms({ platforms: [ground, { id: "p", x: 300, y, w: 120, h: 14 }], ladders });
  assert.deepEqual(at(300), []);
  assert.match(at(290)[0], /平台（X=300，Y=290）跳不上去，也沒有掛梯子/);
  assert.deepEqual(at(200, [{ x: 340, y: 200, w: 28, h: 100 }]), []);
  assert.match(at(200, [{ x: 340, y: 200, w: 28, h: 40 }])[0], /有掛梯子，但梯子底部太高/);
});

test("platforms may be reached from each other and from moving platforms, not across a wide gap", () => {
  const steps = [ground, { id: "a", x: 0, y: 300, w: 100, h: 14 }, { id: "b", x: 150, y: 240, w: 100, h: 14 }];
  assert.deepEqual(unreachablePlatforms({ platforms: steps }), []);
  const far = { id: "c", x: 700, y: 240, w: 100, h: 14 };
  assert.equal(unreachablePlatforms({ platforms: [...steps, far] }).length, 1);
  assert.deepEqual(unreachablePlatforms({ platforms: [...steps, far], movingPlatforms: [{ id: "m", x: 280, y: 240, w: 60, h: 20, endX: 620, endY: 240 }] }), []);
});

// Stage 1 with two and three players was play-tested and approved (2027-01-01).
// Whatever changes here must keep letting that balance through.
test("the tested baseline stage passes the supply check and every platform is reachable", () => {
  const report = checkStage(JSON.parse(fs.readFileSync(new URL("./fixtures/stage-1-baseline.json", import.meta.url), "utf8")));
  assert.deepEqual([...report.supply, ...report.lines].filter(x => !x.ok), []);
});

test("a stage that only receives shared definitions does not count as a changed map", () => {
  const before = { mapId: "s1_4", layout: { a: 1 }, stageConfig: { timeSec: 1, deliveryValues: { stew: 1 }, customContent: { dishes: [] } } };
  assert.equal(mapContentChanged({ ...before, stageConfig: { ...before.stageConfig, deliveryValues: { stew: 2 }, customContent: { dishes: [1] } } }, before), false);
  assert.equal(mapContentChanged({ ...before, layout: { a: 2 } }, before), true);
});

test("publishing skips a map whose only difference is the editor's own numbering", () => {
  const doc = (n, x = 1) => ({ mapId: "s1_4", layout: { platforms: [{ id: "editor_platform_" + n, x }], ladders: [{ id: String(n + 9), x: 5 }], enemyRanges: [{ platformId: "editor_platform_" + n }] } });
  assert.equal(sameDocument(doc(64), doc(21)), true);
  assert.equal(sameDocument(doc(64, 2), doc(21)), false);
});
