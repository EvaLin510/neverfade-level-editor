import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  buildCustomContent,
  catalogFromCustomContent,
  pickPublishedCustomContent,
  selectPublishAll,
  withGlobalCatalog
} from "../src/editor-core.mjs";

const catalog = () => ({
  ingredients: [{ id: "meat", name: "獸肉" }, { id: "leather", name: "獸皮" }],
  dishes: [{ id: "roast_pork", name: "烤豬", deliveryValue: 50 }],
  collection: { nodeTypes: [{ id: "berry", name: "果實採集點", outputs: [{ ingredient: "berry", qty: 1 }] }] },
  monsters: [{ id: "mob_1a", drops: [{ item: "leather", rate: 0 }, { item: "meat", rate: 1 }] }]
});

test("global catalog round-trips through published customContent", () => {
  const custom = buildCustomContent(catalog(), [{ name: "烤豬", target: 2, recipe: [] }]);
  const restored = catalogFromCustomContent(
    { ...catalog(), monsters: [{ id: "mob_1a", drops: [{ item: "meat", rate: 0.042 }] }] },
    JSON.parse(JSON.stringify(custom))
  );
  assert.deepEqual(restored.monsters[0].drops, [{ item: "leather", rate: 0 }, { item: "meat", rate: 1 }]);
  assert.deepEqual(restored.collection.nodeTypes, catalog().collection.nodeTypes);
  assert.deepEqual(restored.ingredients, catalog().ingredients);
  // Global dish definitions round-trip; stage counts never leak into them.
  assert.deepEqual(restored.dishes, [{ ...catalog().dishes[0], recipe: [] }]);
});

test("pickPublishedCustomContent uses the one catalog and flags conflicts", () => {
  const a = buildCustomContent(catalog(), []);
  const b = buildCustomContent({ ...catalog(), monsters: [{ id: "mob_1a", drops: [{ item: "meat", rate: 0.5 }] }] }, []);
  assert.equal(pickPublishedCustomContent([{ stageConfig: {} }, { stageConfig: { customContent: a } }]).custom, a);
  assert.equal(pickPublishedCustomContent([{ stageConfig: { customContent: a } }, { stageConfig: { customContent: a } }]).conflict, false);
  assert.equal(pickPublishedCustomContent([{ stageConfig: { customContent: a } }, { stageConfig: { customContent: b } }]).conflict, true);
  assert.equal(pickPublishedCustomContent([{ stageConfig: {} }]).custom, null);
});

test("stage publish document carries the global customContent", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  // Both camp and stage production patches must build customContent, and the
  // published stage document must embed it (previously the stage patch had no
  // customContent, so JSON.stringify silently dropped the global catalog).
  assert.ok(html.includes("customContent:buildCustomContent(defaultWorld.gameContent,dishes)"),
    "stage production patch includes global customContent");
  assert.ok(html.includes("customContent:patch.customContent"),
    "published stage document embeds customContent");
  assert.ok(html.includes("pickPublishedCustomContent"),
    "editor load restores the global catalog from published stages");
});

test("seeded game-content keeps the author's drop rates", () => {
  const seeded = JSON.parse(fs.readFileSync(new URL("../data/game-content.json", import.meta.url), "utf8"));
  for (const monster of seeded.monsters) {
    const meat = monster.drops.find(d => d.item === "meat");
    const leather = monster.drops.find(d => d.item === "leather");
    assert.equal(meat?.rate, 1, monster.id + " meat rate");
    assert.equal(leather?.rate, 0, monster.id + " leather rate");
  }
});

test("dish composition and smoke are global, stage only picks counts", () => {
  const globalCatalog = {
    ...catalog(),
    dishes: [{
      id: "roast_pork", name: "烤豬", deliveryValue: 50, weight: 2, smoke: false,
      recipe: [{ ingredient: "獸肉", qty: 4 }, { ingredient: "果實", qty: 2 }]
    }]
  };
  // Stage menu carries only target/reserve counts for the dish.
  const custom = buildCustomContent(globalCatalog, [{ name: "烤豬", target: 2, reserve: 1 }]);
  assert.deepEqual(custom.dishes, globalCatalog.dishes,
    "published customContent dishes are the global definitions, without stage counts");
  const restored = catalogFromCustomContent(
    { ...catalog(), dishes: [{ id: "roast_pork", name: "烤豬", deliveryValue: 50, smoke: true, recipe: [] }] },
    JSON.parse(JSON.stringify(custom))
  );
  assert.deepEqual(restored.dishes, globalCatalog.dishes,
    "reopening the editor restores global recipe and smoke, not seeded defaults");
});

test("editor UI splits global dish definition from per-stage counts", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const left = html.split('<aside class="panel">')[1].split('<section class="workspace">')[0];
  const right = html.split('<aside class="panel right">')[1].split("</aside>")[0];
  assert.ok(left.includes("<h3>菜色</h3>"), "left column owns global dish definitions");
  assert.ok(left.includes("globalDishList"), "global dish editor lives in the left column");
  assert.ok(right.includes("本關菜單"), "right column only picks per-stage counts");
  assert.ok(!right.includes("冒煙"), "smoke toggle is not per-stage");
  assert.ok(!right.includes("食材配方"), "recipe editing is not per-stage");
});

test("publish-all injects global catalog into untouched stages without overwriting layout", () => {
  const published = { kind: "stage", mapId: "s1_2", layout: { platforms: [{ id: "authored" }] }, stageConfig: { goals: { roast_pork: 2 }, nodeHp: 2 } };
  const generated = { kind: "stage", mapId: "s1_2", layout: { platforms: [{ id: "seed" }] }, stageConfig: { customContent: { dishes: [{ id: "roast_pork", smoke: true }] } } };
  const changed = selectPublishAll([{ label: "s1_2", path: "published/stages/s1_2.json", document: generated, publishedDocument: published, touched: false }]);
  assert.equal(changed.length, 1);
  assert.deepEqual(changed[0].document.layout, published.layout);
  assert.deepEqual(changed[0].document.stageConfig.goals, { roast_pork: 2 });
  assert.equal("nodeHp" in changed[0].document.stageConfig, false);
  assert.equal(changed[0].document.stageConfig.customContent.dishes[0].smoke, true);
  // Already carrying the same catalog: nothing to publish.
  const upToDate = withGlobalCatalog(published, generated.stageConfig.customContent);
  assert.equal(selectPublishAll([{ label: "s1_2", document: generated, publishedDocument: upToDate, touched: false }]).length, 0);
  // Untouched and published copy unavailable: never overwrite with seed defaults.
  assert.equal(selectPublishAll([{ label: "s1_2", document: generated, publishedDocument: null, touched: false }]).length, 0);
});
