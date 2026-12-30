import test from "node:test";
import assert from "node:assert/strict";
import { createStageClipboard, applyStageClipboard } from "../src/editor-core.mjs";

// Copy whole stage settings -> paste onto another stage overwrites ALL of the
// target's settings (objects, map size, stage config, menu/ingredients) but
// keeps the target stage id and name.
const stageA = {
  stage: { id: "s1_1", name: "第一關", width: 1200, height: 410, gridSize: 32,
    config: { timeSec: 480, goals: { stewed_chicken: 2 }, reserveGoals: { roast_pork: 1 },
      nodes: { berry: 3 }, enemies: [{ id: "mob_1a", count: 2 }],
      deliveryStarThresholds: [50, 100, 150], starThresholdMode: "manual" } },
  objects: [
    { id: 1, type: "platform", x: 0, y: 360, w: 1200, h: 50, label: "主地面" },
    { id: 2, type: "facility", facilityType: "longTable", x: 758, y: 324, w: 108, h: 36 },
  ],
  ingredients: ["果實", "草藥"],
  dishes: [{ id: "stewed_chicken", name: "燉雞", target: 2, reserve: 0, price: 30, recipe: [] }],
};
const stageB = {
  stage: { id: "s1_2", name: "第二關", width: 960, height: 544, gridSize: 16,
    config: { timeSec: 300, goals: {}, nodes: {}, enemies: [] } },
  objects: [{ id: 9, type: "platform", x: 0, y: 300, w: 960, h: 50 }],
  ingredients: ["礦石"],
  dishes: [],
};

test("paste overwrites all target settings, keeps target id and name", () => {
  const clip = createStageClipboard(stageA);
  assert.equal(clip.sourceStageId, "s1_1");
  assert.equal(clip.sourceStageName, "第一關");
  const pasted = applyStageClipboard(clip, stageB);
  assert.equal(pasted.stage.id, "s1_2");
  assert.equal(pasted.stage.name, "第二關");
  assert.equal(pasted.stage.width, 1200);
  assert.equal(pasted.stage.height, 410);
  assert.equal(pasted.stage.gridSize, 32);
  assert.deepEqual(pasted.stage.config, stageA.stage.config);
  assert.deepEqual(pasted.objects, stageA.objects);
  assert.deepEqual(pasted.ingredients, stageA.ingredients);
  assert.deepEqual(pasted.dishes, stageA.dishes);
});

test("clipboard is isolated from later edits and paste is repeatable without drift", () => {
  const clip = createStageClipboard(stageA);
  stageA.objects[1].x = 999;
  stageA.stage.config.timeSec = 1;
  const once = applyStageClipboard(clip, stageB);
  assert.equal(once.objects[1].x, 758);
  assert.equal(once.stage.config.timeSec, 480);
  const twice = applyStageClipboard(clip, once);
  assert.deepEqual(twice, once);
  once.objects[1].x = 0;
  assert.equal(applyStageClipboard(clip, stageB).objects[1].x, 758);
});

test("invalid clipboard or target is rejected", () => {
  assert.throws(() => createStageClipboard(null));
  assert.throws(() => createStageClipboard({ stage: { id: "x" } }));
  assert.throws(() => applyStageClipboard(null, stageB));
  assert.throws(() => applyStageClipboard(createStageClipboard(stageA), null));
});
