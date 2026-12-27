import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  buildCustomContent,
  catalogFromCustomContent,
  pickPublishedCustomContent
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
  // Stage menu dishes must not overwrite the global dish templates.
  assert.deepEqual(restored.dishes, catalog().dishes);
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
