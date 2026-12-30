import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  GROUND_LOCKED_Y, isGroundObject, lockGroundObjects,
  normalizeObjectsToLand, publishedMapObjects,
  createStageClipboard, applyStageClipboard,
} from "../src/editor-core.mjs";

// User decision 2026-12-30: the main ground is locked at y=360 everywhere
// (stages and camp). Dragging/inspector cannot move it vertically; loading
// a draft/published map or pasting a stage auto-corrects y to 360 so the
// next publish exports 360. Height stays as authored (50).
const ground359 = { id: 1, type: "platform", x: 0, y: 359, w: 1200, h: 50, label: "主地面" };
const platform = { id: 2, type: "platform", x: 100, y: 288, w: 160, h: 14, label: "固定地面" };

test("ground identity: main ground only, not ordinary platforms", () => {
  assert.equal(GROUND_LOCKED_Y, 360);
  assert.equal(isGroundObject(ground359), true);
  assert.equal(isGroundObject({ ...ground359, label: "營地主地面" }), true);
  assert.equal(isGroundObject({ id: "ground", type: "platform", y: 359 }), true);
  assert.equal(isGroundObject(platform), false);
  assert.equal(isGroundObject({ type: "movingPlatform", label: "主地面", y: 359 }), false);
});

test("loading corrects ground 359 -> 360, other objects untouched, height kept", () => {
  const [g, p] = lockGroundObjects([ground359, platform]);
  assert.equal(g.y, 360);
  assert.equal(g.h, 50);
  assert.equal(p.y, 288);
  assert.equal(ground359.y, 359); // input not mutated
});

test("normalize (draft load / export grounding) locks ground and re-seats riders", () => {
  const rider = { id: 3, type: "processing", x: 200, y: 359 - 48, w: 64, h: 48, label: "加工台" };
  const { objects, invalid } = normalizeObjectsToLand([ground359, rider]);
  assert.deepEqual(invalid, []);
  assert.equal(objects[0].y, 360);
  assert.equal(objects[1].y, 360 - 48);
});

test("published map reload: ground 359 loads as 360 (stage and camp)", () => {
  const doc = { layout: { platforms: [
    { id: "ground", x: 0, y: 359, w: 1200, h: 50 },
    { id: "editor_platform_2", x: 100, y: 288, w: 160, h: 14 },
  ] } };
  const objs = publishedMapObjects(doc);
  assert.equal(objs[0].y, 360);
  assert.equal(objs[1].y, 288);
});

test("paste whole stage: pasted ground corrected to 360", () => {
  const src = { stage: { id: "s1_2", name: "第二關", width: 1200, height: 410 },
    objects: [{ ...ground359 }], ingredients: [], dishes: [] };
  const tgt = { stage: { id: "s1_1", name: "第一關" }, objects: [] };
  const pasted = applyStageClipboard(createStageClipboard(src), tgt);
  assert.equal(pasted.objects[0].y, 360);
  assert.equal(pasted.stage.id, "s1_1");
});

test("round trip x5: publish export shape stays 360, no drift", () => {
  let y = 359;
  for (let i = 0; i < 5; i++) {
    const objs = publishedMapObjects({ layout: { platforms: [
      { id: "ground", x: 0, y, w: 1200, h: 50 }] } });
    y = objs[0].y;
    assert.equal(y, 360);
  }
});

test("index.html: drag keeps ground y, inspector Y locked, new ground defaults 360", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /isGroundObject\(o\)\)\{o\.y=GROUND_LOCKED_Y/); // drag
  assert.match(html, /id="objY"[^>]*disabled/); // inspector Y locked for ground
  assert.match(html, /label='主地面';o\.y=GROUND_LOCKED_Y;o\.h=50/); // add ground default
});
