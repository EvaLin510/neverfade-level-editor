import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createStageClipboard,
  applyStageClipboard,
  exportMovingPlatforms,
  publishedMapObjects,
} from "../src/editor-core.mjs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// Published format (game-side contract): layout.movingPlatforms[] with
// id, x, y, w, h (A point = top-left), endX, endY (B point = top-left),
// speed (px/s), dwell (seconds), moveMode (pingpong|loop|oneway), label.
// The key is only written when the map actually has moving platforms, so
// existing maps without them keep byte-identical published documents.
const editorPlatform = {
  id: 7, type: "movingPlatform", x: 100, y: 300, w: 128, h: 24,
  endX: 452, endY: 240, speed: 95, dwell: 1.5, moveMode: "loop", label: "升降台",
};

test("exportMovingPlatforms carries the full A/B path parameters", () => {
  assert.deepEqual(exportMovingPlatforms([editorPlatform]), [{
    id: "editor_moving_platform_7",
    x: 100, y: 300, w: 128, h: 24,
    endX: 452, endY: 240,
    speed: 95, dwell: 1.5, moveMode: "loop", label: "升降台",
  }]);
  assert.deepEqual(exportMovingPlatforms([{ type: "platform", x: 0, y: 360, w: 1200, h: 50 }]), []);
});

test("exportMovingPlatforms fills editor defaults and rejects bad modes", () => {
  const [mp] = exportMovingPlatforms([
    { id: 3, type: "movingPlatform", x: 50, y: 200, w: 128, h: 24, moveMode: "spin" },
  ]);
  assert.equal(mp.endX, 290); // x + 240, same default as addObject/B handle
  assert.equal(mp.endY, 200);
  assert.equal(mp.speed, 80);
  assert.equal(mp.dwell, 1);
  assert.equal(mp.moveMode, "pingpong");
  assert.equal(mp.label, "移動地面");
});

test("publish -> reload -> republish does not drift A/B parameters (stage and camp)", () => {
  for (const kind of ["stage", "camp"]) {
    let objects = [
      { id: 1, type: "platform", x: 0, y: 360, w: 1200, h: 50, label: "主地面" },
      { ...editorPlatform },
      { id: 8, type: "movingPlatform", x: 600, y: 180, w: 96, h: 14, endX: 600, endY: 90, speed: 60, dwell: 0, moveMode: "oneway", label: "移動地面" },
    ];
    const first = exportMovingPlatforms(objects);
    for (let i = 0; i < 5; i++) {
      const doc = { kind, layout: { platforms: [{ id: "ground", x: 0, y: 360, w: 1200, h: 50 }], movingPlatforms: exportMovingPlatforms(objects) } };
      objects = publishedMapObjects(doc);
      assert.deepEqual(exportMovingPlatforms(objects), first, `${kind} roundtrip ${i + 1}`);
    }
    const moving = objects.filter((o) => o.type === "movingPlatform");
    assert.equal(moving.length, 2);
    assert.equal(moving[0].endX, 452);
    assert.equal(moving[0].dwell, 1.5);
    assert.equal(moving[1].moveMode, "oneway");
  }
});

test("whole-stage copy/paste keeps every moving-platform parameter without drift", () => {
  const source = {
    stage: { id: "s1_1", name: "第一關", width: 1200, height: 410, gridSize: 32, config: {} },
    objects: [{ ...editorPlatform }],
    ingredients: [], dishes: [],
  };
  let target = {
    stage: { id: "s1_2", name: "第二關", width: 1200, height: 410, gridSize: 32, config: {} },
    objects: [], ingredients: [], dishes: [],
  };
  for (let i = 0; i < 5; i++) {
    target = applyStageClipboard(createStageClipboard(i === 0 ? source : target), target);
    assert.deepEqual(target.objects, [{ ...editorPlatform }]);
  }
});

test("publishing no longer blocks maps with moving platforms", () => {
  assert.doesNotMatch(html, /正式遊戲目前沒有動態地面/);
  assert.doesNotMatch(html, /營地含有移動地面/);
  assert.doesNotMatch(html, /請先移除移動地面/);
  assert.doesNotMatch(html, /存在移動地面時會阻止正式匯出/);
});

test("productionPatch exports movingPlatforms for stage and camp layouts", () => {
  assert.match(html, /exportMovingPlatforms/);
  // Both branches of productionPatch spread the exported list into the layout.
  const spreads = html.match(/\.\.\.\(movingPlatforms\.length\?\{movingPlatforms\}:\{\}\)/g) || [];
  assert.equal(spreads.length, 2);
  // Moving platforms must not be reported as ignored/unexported objects.
  assert.match(html, /!\[.platform.,.movingPlatform.,.resource./);
});
