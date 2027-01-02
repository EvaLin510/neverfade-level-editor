import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { facilityForbiddenZones, facilityPlacementForbidden, PROCESSING_CLEARANCE } from "../src/editor-core.mjs";

test("processing and long table cannot sit under phone landscape controls (user 2027-01-02)", () => {
  for (const type of ["processing", "longtable"]) {
    assert.ok(facilityPlacementForbidden({ type, x: 100, y: 312, w: 64, h: 48 }), type + " left control zone");
    assert.ok(facilityPlacementForbidden({ type, x: 1080, y: 312, w: 64, h: 48 }), type + " right control zone");
    assert.equal(facilityPlacementForbidden({ type, x: 500, y: 312, w: 64, h: 48 }), null, type + " middle is fine");
    assert.equal(facilityPlacementForbidden({ type, x: 100, y: 120, w: 64, h: 48 }), null, type + " high left is above controls");
  }
});

test("processing station surface must not be higher than 4x jump height", () => {
  // ground 360, jump 60: surface y < 120 hides materials above the view
  assert.ok(facilityPlacementForbidden({ type: "processing", x: 500, y: 60, w: 64, h: 48 }), "surface 108 too high");
  assert.equal(facilityPlacementForbidden({ type: "processing", x: 500, y: 72, w: 64, h: 48 }), null, "surface 120 exactly is allowed");
  assert.equal(facilityPlacementForbidden({ type: "longtable", x: 500, y: 60, w: 128, h: 48 }), null, "long table has no height rule");
});

test("delivery box only avoids the interact button, not the whole right zone", () => {
  assert.ok(facilityPlacementForbidden({ type: "delivery", x: 1068, y: 324, w: 64, h: 48 }), "current x=1100 centre overlaps interact button");
  assert.equal(facilityPlacementForbidden({ type: "delivery", x: 1018, y: 324, w: 64, h: 48 }), null, "centre 1050 clears the button");
  assert.equal(facilityPlacementForbidden({ type: "delivery", x: 1100, y: 200, w: 64, h: 48 }), null, "above the button is fine");
  assert.equal(facilityPlacementForbidden({ type: "delivery", x: 60, y: 324, w: 64, h: 48 }), null, "left side is not restricted for delivery");
});

test("processing station keeps one player width clear on both sides (user 2027-01-02)", () => {
  assert.equal(PROCESSING_CLEARANCE, 26, "one player width");
  const station = { id: 1, type: "processing", x: 400, y: 312, w: 64, h: 48 };
  const table = { id: 2, type: "longtable", x: 600, y: 312, w: 128, h: 48 };
  // 25px edge gap to the table is too close, exactly 26 is allowed
  assert.ok(facilityPlacementForbidden({ ...station, x: 600 - 25 - 64 }, 1200, [table]), "25px from long table");
  assert.equal(facilityPlacementForbidden({ ...station, x: 600 - 26 - 64 }, 1200, [table]), null, "26px from long table");
  // dragging the table towards the station is rejected the same way
  assert.ok(facilityPlacementForbidden({ ...table, x: 400 + 64 + 25 }, 1200, [station]), "table 25px from station");
  assert.equal(facilityPlacementForbidden({ ...table, x: 400 + 64 + 26 }, 1200, [station]), null, "table 26px from station");
  // a facility on a different surface does not block
  assert.equal(facilityPlacementForbidden({ ...station, x: 600 - 25 - 64 }, 1200, [{ ...table, y: 200 }]), null, "different height");
  // the dragged station itself is not its own obstacle
  assert.equal(facilityPlacementForbidden(station, 1200, [station]), null, "self excluded");
  // control pads grow by one player width for processing only
  assert.ok(facilityPlacementForbidden({ ...station, x: 185 + 25 }, 1200, []), "25px clear of left pad");
  assert.equal(facilityPlacementForbidden({ ...station, x: 185 + 26 }, 1200, []), null, "26px clear of left pad");
  assert.ok(facilityPlacementForbidden({ ...station, x: 1015 - 26 - 64 + 1 }, 1200, []), "25px clear of right pad");
  assert.equal(facilityPlacementForbidden({ ...station, x: 1015 - 26 - 64 }, 1200, []), null, "26px clear of right pad");
  assert.equal(facilityPlacementForbidden({ ...table, x: 185 }, 1200, []), null, "long table pad unchanged");
  // map edges keep one player width, even above the control pads
  assert.ok(facilityPlacementForbidden({ ...station, x: 25, y: 120 }, 1200, []), "25px from left edge");
  assert.equal(facilityPlacementForbidden({ ...station, x: 26, y: 120 }, 1200, []), null, "26px from left edge");
  assert.ok(facilityPlacementForbidden({ ...station, x: 1200 - 26 - 64 + 1, y: 120 }, 1200, []), "25px from right edge");
  assert.equal(facilityPlacementForbidden({ ...station, x: 1200 - 26 - 64, y: 120 }, 1200, []), null, "26px from right edge");
});

test("dragging a facility shows translucent grey forbidden zones and rejects drops there", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /facility-forbidden-zone/, "grey zone overlay exists");
  assert.match(html, /showFacilityZones\(o\)/, "zones show when facility drag starts");
  assert.match(html, /facilityPlacementForbidden\(o,stage\.clientWidth,objects\)/, "drag candidate is checked against other facilities");
  assert.ok(facilityForbiddenZones("processing", 1200).length >= 3);
  assert.equal(facilityForbiddenZones("delivery", 1200).length, 1);
  assert.deepEqual(facilityForbiddenZones("platform", 1200), []);
});
