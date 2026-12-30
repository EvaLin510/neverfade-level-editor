import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEFAULT_PLAYER_JUMP_HEIGHT,
  resolveJumpGuideHeight,
  resolvePlatformTopSnap,
  exportMovingPlatforms,
  publishedMapObjects,
} from "../src/editor-core.mjs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// 2026-12-30 s1_2: user dragged both moving platforms, label showed green
// "恰可跳", but published tops were y=198 above a 263 top (gap 65, not
// jumpable at jump height 60). Root cause: a draft saved before the jump
// height changed 65 -> 60 persisted editorGuides.jumpHeight=65, loadData
// restored it, so relative snap targeted gap 65 (263-65=198) and the label
// judged green against 65. The guide height mirrors game physics; a stale
// saved value must never override the current game constant.
test("stale saved jump guide height 65 resolves to the game height 60", () => {
  assert.equal(DEFAULT_PLAYER_JUMP_HEIGHT, 60);
  assert.equal(resolveJumpGuideHeight(65), 60);
  assert.equal(resolveJumpGuideHeight(undefined), 60);
  assert.equal(resolveJumpGuideHeight(120), 60);
});

test("drag-to-green round trip: snap 203, export 203, reload 203", () => {
  const ground = { id: "ground", type: "platform", x: 0, y: 360, w: 1200, h: 50, label: "主地面" };
  const lower = { id: 86, type: "platform", x: 91, y: 263, w: 160, h: 14 };
  const mp = { id: 121, type: "movingPlatform", x: 283, y: 198, w: 46, h: 24, endX: 382, endY: 198, speed: 80, dwell: 1, moveMode: "pingpong" };
  const jumpHeight = resolveJumpGuideHeight(65); // stale draft value
  const snap = resolvePlatformTopSnap(mp, [ground, lower, mp], {
    stageHeight: 410, jumpHeight, baselineY: 360,
  });
  assert.equal(snap.y, 203);
  assert.equal(snap.gap, 60);
  // Body drag applies the same delta to endY.
  const dragged = { ...mp, y: snap.y, endY: mp.endY + snap.delta };
  const [exported] = exportMovingPlatforms([dragged]);
  assert.equal(exported.y, 203);
  assert.equal(exported.endY, 203);
  // Published document reload keeps 203.
  const doc = { layout: { platforms: [{ id: "ground", x: 0, y: 360, w: 1200, h: 50 }], movingPlatforms: [exported] } };
  const reloaded = publishedMapObjects(doc).find(o => o.type === "movingPlatform");
  assert.equal(reloaded.y, 203);
  assert.equal(reloaded.endY, 203);
});

test("editor never restores jump guide height from draft or history", () => {
  assert.match(html, /resolveJumpGuideHeight/);
  assert.doesNotMatch(html, /Number\(v\.editorGuides\?\.jumpHeight\)/);
  assert.doesNotMatch(html, /jumpGuideHeight=Number\(v\.jumpGuideHeight\)/);
});

// Body drag must carry the B endpoint by the body's total displacement,
// not just the snap delta: dragging y198 -> raw204 -> snapped203 used to
// leave endY at 197 (198 + snap delta -1), so the B end stayed unjumpable.
test("body drag and inspector move carry B endpoint by total displacement", () => {
  assert.match(html, /o\.endY=Number\(originalEndY\)\+\(o\.y-oy\)/);
  assert.match(html, /o\.endX=Number\(originalEndX\)\+\(o\.x-ox\)/);
  assert.doesNotMatch(html, /o\.endY=Number\(originalEndY\)\+snapInfo\.delta/);
});
