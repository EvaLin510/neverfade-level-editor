import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizeObjectsToLand, anchorLadders, LADDER_WIDTH, exportLadders, publishedMapObjects } from "../src/editor-core.mjs";

const scene = () => ([
  { id: "ground", type: "platform", label: "主地面", x: 0, y: 360, w: 1200, h: 50 },
  { id: "upper", type: "platform", label: "固定地面", x: 100, y: 240, w: 300, h: 14 },
  { id: "ladder", type: "ladder", label: "梯子", x: 180, y: 240, w: 28, h: 120 },
]);

test("dragging the upper platform down shortens the ladder, ground stays 360", () => {
  const objects = scene();
  objects[1].y = 300; // dragged down toward the ground
  const { objects: out } = normalizeObjectsToLand(objects);
  const ladder = out.find(o => o.id === "ladder");
  assert.equal(out.find(o => o.id === "ground").y, 360);
  assert.equal(ladder.y, 300, "ladder top anchors to the upper platform");
  assert.equal(ladder.y + ladder.h, 360, "ladder bottom anchors to the ground");
  assert.equal(ladder.h, 60, "ladder shortened instead of pushing the ground");
});

test("dragging the upper platform up never lengthens the ladder; it may hang", () => {
  const objects = scene();
  objects[1].y = 180;
  const { objects: out } = normalizeObjectsToLand(objects);
  const ladder = out.find(o => o.id === "ladder");
  assert.equal(out.find(o => o.id === "upper").y, 180);
  assert.equal(ladder.y, 180);
  assert.equal(ladder.h, 120, "height preserved, ladder hangs above the ground");
  assert.equal(ladder.y + ladder.h, 300);
});

test("lower surface moving down never stretches a hanging ladder", () => {
  const objects = [
    { id: "lower", type: "platform", label: "固定地面", x: 0, y: 330, w: 1200, h: 14 },
    { id: "upper", type: "platform", label: "固定地面", x: 100, y: 240, w: 300, h: 14 },
    { id: "ladder", type: "ladder", label: "梯子", x: 180, y: 240, w: 28, h: 60 },
  ];
  const { objects: out } = normalizeObjectsToLand(objects);
  const ladder = out.find(o => o.id === "ladder");
  assert.equal(out.find(o => o.id === "upper").y, 240, "upper platform not pushed up by the ladder");
  assert.equal(ladder.y, 240);
  assert.equal(ladder.h, 60, "intentionally hanging ladder keeps its height");
  assert.equal(ladder.y + ladder.h, 300, "bottom stays above the lower surface");
});

test("lower surface moving up into the ladder shortens it to fit", () => {
  const objects = scene();
  objects.push({ id: "lower", type: "platform", label: "固定地面", x: 0, y: 330, w: 1200, h: 14 });
  const { objects: out } = normalizeObjectsToLand(objects);
  const ladder = out.find(o => o.id === "ladder");
  assert.equal(ladder.y, 240);
  assert.equal(ladder.h, 90, "shortened so the bottom does not penetrate the lower surface");
  assert.equal(ladder.y + ladder.h, 330);
});

test("ground loaded at 359 locks to 360 without lengthening the ladder", () => {
  const objects = scene();
  objects[0].y = 359;
  objects[2].h = 119;
  const { objects: out } = normalizeObjectsToLand(objects);
  const ladder = out.find(o => o.id === "ladder");
  assert.equal(out.find(o => o.id === "ground").y, 360);
  assert.equal(ladder.h, 119, "height preserved; 1px hang is intentional");
  assert.equal(ladder.y + ladder.h, 359);
});

test("index drag handler does not whole-move ladders as riders", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /\['ladder','resource'/, "ladder must not be in the rider whole-move list");
});

test("within one drag, height cap restores shortening caused by guide snap", () => {
  const caps = new Map([["ladder", 97]]);
  const snappedDown = [
    { id: "ground", type: "platform", label: "主地面", x: 0, y: 360, w: 1200, h: 50 },
    { id: "upper", type: "platform", label: "固定地面", x: 86, y: 270, w: 170, h: 14 },
    { id: "ladder", type: "ladder", label: "梯子", x: 106, y: 263, w: 28, h: 97 },
  ];
  const mid = anchorLadders(snappedDown, caps).find(o => o.id === "ladder");
  assert.equal(mid.h, 90, "guide snap down shortens during the drag");
  const draggedUp = snappedDown.map(o => o.id === "upper" ? { ...o, y: 210 } : o.id === "ladder" ? { ...mid } : o);
  const end = anchorLadders(draggedUp, caps).find(o => o.id === "ladder");
  assert.equal(end.y, 210);
  assert.equal(end.h, 97, "same drag restores up to the drag-start height, never beyond");
  assert.equal(end.y + end.h, 307, "hangs above the ground");
});

test("ladder width is locked at 28 everywhere (user 2027-01-02)", () => {
  assert.equal(LADDER_WIDTH, 28);
  const exported = exportLadders([{ id: 1, type: "ladder", x: 100, y: 240, w: 64, h: 120 }]);
  assert.equal(exported[0].w, 28, "publish export forces 28");
  const loaded = publishedMapObjects({ layout: { ladders: [{ id: "9", x: 100, y: 240, w: 32, h: 120 }] } });
  assert.equal(loaded.find(o => o.type === "ladder").w, 28, "loading a published map normalizes to 28");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /\['ladder','🪜','梯子',28,128\]/, "new ladders are created 28 wide");
  assert.match(html, /梯子寬度鎖定 28/, "inspector width field is disabled for ladders");
});
