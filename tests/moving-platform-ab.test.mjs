import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createStageClipboard,
  applyStageClipboard,
  snapMovingPlatformEnd,
  movingPlatformPathInfo,
} from "../src/editor-core.mjs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("duplicate-stage button and its handler are removed, copy/paste kept", () => {
  assert.doesNotMatch(html, /id="duplicateBtn"/);
  assert.doesNotMatch(html, /duplicateCurrentStage/);
  assert.match(html, /id="copyStageBtn"/);
  assert.match(html, /id="pasteStageBtn"/);
});

test("dragging B updates endX/endY and snaps Y to the 60px jump guide", () => {
  const platform = { type: "movingPlatform", x: 100, y: 300, w: 128, h: 24, endX: 340, endY: 300 };
  // baseline (ground top) 360, jump 60 -> guide lines every 30: ...,240,270,300,330
  const result = snapMovingPlatformEnd(platform, 452, 246, {
    stageWidth: 1200, stageHeight: 544, jumpHeight: 60, baselineY: 360,
  });
  assert.equal(result.endX, 452);
  assert.equal(result.endY, 240);
  assert.equal(result.snapped, true);
});

test("B drag clamps inside the stage and reports distance/height diff", () => {
  const platform = { type: "movingPlatform", x: 100, y: 300, w: 128, h: 24 };
  const result = snapMovingPlatformEnd(platform, 5000, -500, {
    stageWidth: 1200, stageHeight: 544, jumpHeight: 60, baselineY: 360,
  });
  assert.equal(result.endX, 1200 - 128);
  assert.equal(result.endY, 0);
  const info = movingPlatformPathInfo({ ...platform, endX: result.endX, endY: result.endY });
  assert.equal(info.dx, 972);
  assert.equal(info.dy, -300);
  assert.equal(info.distance, Math.round(Math.hypot(972, 300)));
  assert.equal(info.heightDiff, -300);
});

test("guides disabled: B drag does not snap", () => {
  const platform = { type: "movingPlatform", x: 100, y: 300, w: 128, h: 24 };
  const result = snapMovingPlatformEnd(platform, 452, 246, {
    stageWidth: 1200, stageHeight: 544, jumpHeight: 60, baselineY: 360, guidesEnabled: false,
  });
  assert.equal(result.endY, 246);
  assert.equal(result.snapped, false);
});

test("B endpoint survives stage clipboard roundtrip without drift", () => {
  const preset = {
    stage: { id: "s1_1", name: "關卡1", width: 1200, height: 544, gridSize: 32, config: {} },
    objects: [{ type: "movingPlatform", x: 100, y: 300, w: 128, h: 24, endX: 452, endY: 240, speed: 80, dwell: 1, moveMode: "pingpong" }],
    ingredients: [], dishes: [],
  };
  const target = {
    stage: { id: "s1_2", name: "關卡2", width: 1200, height: 544, gridSize: 32, config: {} },
    objects: [], ingredients: [], dishes: [],
  };
  let current = target;
  for (let i = 0; i < 5; i++) {
    current = applyStageClipboard(createStageClipboard(i === 0 ? preset : current), current);
    const moving = current.objects.find((o) => o.type === "movingPlatform");
    assert.equal(moving.endX, 452);
    assert.equal(moving.endY, 240);
  }
});

test("canvas renders a draggable B handle with ghost and path for selected moving platform", () => {
  assert.match(html, /moving-end-handle/);
  assert.match(html, /moving-end-ghost/);
  assert.match(html, /moving-path-line/);
  assert.match(html, /snapMovingPlatformEnd/);
});
