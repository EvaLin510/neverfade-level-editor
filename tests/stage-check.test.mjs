import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkStage, spawnedNodeCounts, unreachablePlatforms } from "../src/stage-check.mjs";
import { mapContentChanged, selectPublishAll } from "../src/editor-core.mjs";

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

test("too few gathering points is refused with the number to reserve", () => {
  const layout = { nodeSpots: [{ resourceTypeId: "herb" }, { resourceTypeId: "herb" }, { resourceTypeId: "__disabled__" }] };
  const row = checkStage({ ...stage({ herbs: 2, layout }) }).supply.find(x => x.label === "草藥");
  assert.deepEqual([row.ok, row.have, row.need], [false, 2, 3]);
  assert.match(row.text, /少 1 個.*停用的採集點改成「草藥」（地圖上有 1 個停用）/);
});

test("too few monsters for the meat on the menu is refused", () => {
  assert.equal(checkStage(stage({ wolves: 1 })).supply.find(x => x.label === "獸肉").ok, false);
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

test("publish-all skips a map whose only difference is the editor's own numbering", () => {
  const doc = (n, x = 1) => ({ mapId: "s1_4", layout: { platforms: [{ id: "editor_platform_" + n, x }], ladders: [{ id: String(n + 9), x: 5 }], enemyRanges: [{ platformId: "editor_platform_" + n }] } });
  const pick = (document, publishedDocument) => selectPublishAll([{ label: "s1_4", touched: true, document, publishedDocument }]).length;
  assert.equal(pick(doc(64), doc(21)), 0);
  assert.equal(pick(doc(64, 2), doc(21)), 1);
});
