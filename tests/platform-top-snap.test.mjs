import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  snapYToJumpGuide,
  snapMovingPlatformEnd,
  findBelowPlatformTop,
  resolvePlatformTopSnap,
  JUMP_GUIDE_SNAP_TOLERANCE,
  PLATFORM_TOP_RELATIVE_TOLERANCE,
  PLATFORM_BELOW_HORIZONTAL_REACH,
} from "../src/editor-core.mjs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// The reported case: lower platform top at 263, dragged platform top at 197
// looks like "60" against the guide lines but the top-to-top gap is 66,
// which the player cannot jump. It must relative-snap to 203 (gap exactly 60).
const lower = { id: 1, type: "platform", x: 100, y: 263, w: 200, h: 24 };
const ground = { id: "ground", type: "platform", x: 0, y: 360, w: 1200, h: 50, label: "主地面" };

test("66px case: dragging near 197 above a 263 top relative-snaps to 203 (gap 60)", () => {
  const dragged = { id: 2, type: "movingPlatform", x: 150, y: 197, w: 128, h: 24 };
  const result = resolvePlatformTopSnap(dragged, [ground, lower, dragged], {
    stageHeight: 544, jumpHeight: 60, baselineY: 360,
  });
  assert.equal(result.y, 203);
  assert.equal(result.gap, 60);
  assert.equal(result.belowTop, 263);
  assert.equal(result.snapped, true);
  assert.equal(result.snapKind, "relative");
});

test("relative snap wins over the absolute guide line", () => {
  // Guide lines from baseline 360 step 30: ...,180,210,240. Raw 197 is
  // 13 from 210 (inside guide tolerance 15) but relative target 203 must win.
  const dragged = { id: 2, type: "platform", x: 150, y: 197, w: 128, h: 24 };
  const result = resolvePlatformTopSnap(dragged, [ground, lower], {
    stageHeight: 544, jumpHeight: 60, baselineY: 360,
  });
  assert.equal(result.y, 203);
  assert.equal(result.snapKind, "relative");
});

test("dead zone removed: top 197 is 12 from guide line 209 and still snaps", () => {
  // baseline 359 -> guide lines ...,209,179 (step 30). 197 is 12 away:
  // outside the old tolerance 10, inside the new 15 (half the line spacing).
  assert.equal(JUMP_GUIDE_SNAP_TOLERANCE, 15);
  const result = snapYToJumpGuide(197, 544, 60, undefined, 359);
  assert.equal(result.snapped, true);
  assert.equal(result.y, 209);
  // No dead zone anywhere between two lines 30 apart.
  for (let y = 179; y <= 209; y++) {
    assert.equal(snapYToJumpGuide(y, 544, 60, undefined, 359).snapped, true, `y=${y}`);
  }
});

test("findBelowPlatformTop picks nearest horizontally-overlapping land top below, ground included", () => {
  const dragged = { id: 2, type: "movingPlatform", x: 150, y: 197, w: 128, h: 24 };
  const farSide = { id: 3, type: "platform", x: 600, y: 220, w: 100, h: 24 }; // no x overlap
  const above = { id: 4, type: "platform", x: 150, y: 120, w: 200, h: 24 }; // above, not below
  const facility = { id: 5, type: "longtable", x: 150, y: 230, w: 128, h: 48 }; // not land
  const below = findBelowPlatformTop(dragged, [ground, lower, farSide, above, facility, dragged]);
  assert.equal(below.top, 263);
  assert.equal(below.gap, 66);
  assert.equal(below.object.id, 1);

  // Over only the ground: ground top counts as the below top.
  const overGround = findBelowPlatformTop({ id: 9, type: "platform", x: 700, y: 294, w: 128, h: 24 }, [ground, lower]);
  assert.equal(overGround.top, 360);
  assert.equal(overGround.gap, 66);

  // Nothing below (dragged under the ground top) -> null.
  assert.equal(findBelowPlatformTop({ id: 9, type: "platform", x: 700, y: 380, w: 128, h: 24 }, [ground]), null);
  // Same-level top is not "below".
  assert.equal(findBelowPlatformTop({ id: 9, type: "platform", x: 150, y: 263, w: 128, h: 24 }, [lower]), null);
});

test("gap is reported even when no snap engages, and guides-off disables snapping only", () => {
  const dragged = { id: 2, type: "platform", x: 150, y: 150, w: 128, h: 24 }; // gap 113
  const far = resolvePlatformTopSnap(dragged, [ground, lower], {
    stageHeight: 544, jumpHeight: 60, baselineY: 360,
  });
  assert.equal(far.belowTop, 263);
  assert.equal(far.gap, 263 - far.y);

  const off = resolvePlatformTopSnap({ ...dragged, y: 197 }, [ground, lower], {
    stageHeight: 544, jumpHeight: 60, baselineY: 360, guidesEnabled: false,
  });
  assert.equal(off.y, 197);
  assert.equal(off.snapped, false);
  assert.equal(off.gap, 66);
});

test("relative tolerance boundary: gap 70 snaps, gap 71 falls back to guide", () => {
  assert.equal(PLATFORM_TOP_RELATIVE_TOLERANCE, 10);
  const at70 = resolvePlatformTopSnap({ id: 2, type: "platform", x: 150, y: 193, w: 128, h: 24 }, [lower], {
    stageHeight: 544, jumpHeight: 60, baselineY: 360,
  });
  assert.equal(at70.y, 203);
  assert.equal(at70.snapKind, "relative");
  const at71 = resolvePlatformTopSnap({ id: 2, type: "platform", x: 150, y: 192, w: 128, h: 24 }, [lower], {
    stageHeight: 544, jumpHeight: 60, baselineY: 360,
  });
  assert.notEqual(at71.snapKind, "relative");
});

test("B-endpoint drag relative-snaps to below top minus jump height", () => {
  const platform = { id: 2, type: "movingPlatform", x: 400, y: 300, w: 128, h: 24, endX: 150, endY: 197 };
  const result = snapMovingPlatformEnd(platform, 150, 197, {
    stageWidth: 1200, stageHeight: 544, jumpHeight: 60, baselineY: 360,
    objects: [ground, lower, platform],
  });
  assert.equal(result.endY, 203);
  assert.equal(result.gap, 60);
  assert.equal(result.belowTop, 263);
  assert.equal(result.snapKind, "relative");
});

test("editor wires drag overlay: top marker line and gap label for body and B ghost", () => {
  assert.match(html, /resolvePlatformTopSnap/);
  assert.match(html, /drag-top-marker/);
  assert.match(html, /drag-gap-label/);
  assert.match(html, /頂面間距/);
  // No hardcoded tolerance 10 left in the snap call sites.
  assert.doesNotMatch(html, /snapYToJumpGuide\(rawY,stage\.clientHeight,jumpGuideHeight,10/);
});

test("screenshot case: horizontally offset platform within jump width is the below platform, not the ground", () => {
  // 2026-12-30 screenshot: moving platform top 165, pink fixed platform top
  // 240 but horizontally offset by 40px (no overlap). Old overlap-only rule
  // fell through to the ground and the label read 195px.
  const pink = { id: 10, type: "platform", x: 140, y: 240, w: 210, h: 14 };
  const dragged = { id: 11, type: "movingPlatform", x: 390, y: 165, w: 70, h: 24 };
  const below = findBelowPlatformTop(dragged, [ground, pink, dragged]);
  assert.equal(below.object.id, 10);
  assert.equal(below.top, 240);
  assert.equal(below.gap, 75);
  assert.equal(below.horizontalGap, 40);
});

test("below-platform horizontal reach is one jump width (91px), boundary included", () => {
  assert.equal(PLATFORM_BELOW_HORIZONTAL_REACH, 91);
  const pink = { id: 10, type: "platform", x: 140, y: 240, w: 210, h: 14 }; // right edge 350
  const at91 = findBelowPlatformTop({ id: 11, type: "movingPlatform", x: 441, y: 165, w: 70, h: 24 }, [ground, pink]);
  assert.equal(at91.object.id, 10);
  const at92 = findBelowPlatformTop({ id: 11, type: "movingPlatform", x: 442, y: 165, w: 70, h: 24 }, [ground, pink]);
  assert.equal(at92.object.id, "ground");
  assert.equal(at92.gap, 195);
  // Left side counts too.
  const left = findBelowPlatformTop({ id: 11, type: "movingPlatform", x: 0, y: 165, w: 70, h: 24 }, [ground, pink]);
  assert.equal(left.object.id, 10);
  assert.equal(left.horizontalGap, 70);
});

test("offset platform still relative-snaps to top-to-top 60", () => {
  const pink = { id: 10, type: "platform", x: 140, y: 240, w: 210, h: 14 };
  const dragged = { id: 11, type: "movingPlatform", x: 390, y: 174, w: 70, h: 24 }; // gap 66, offset 40
  const result = resolvePlatformTopSnap(dragged, [ground, pink, dragged], {
    stageHeight: 544, jumpHeight: 60, baselineY: 360,
  });
  assert.equal(result.y, 180);
  assert.equal(result.gap, 60);
  assert.equal(result.belowId, 10);
});

test("gap label sits clear above the A-B path label", () => {
  // A-B label is centred on the path midpoint at the platform centre height;
  // the gap label must be offset well above the dragged top, not y-6.
  assert.match(html, /label\.style\.top=Math\.max\(18,y-34\)\+'px'/);
  assert.doesNotMatch(html, /label\.style\.top=Math\.max\(18,y-6\)/);
});
