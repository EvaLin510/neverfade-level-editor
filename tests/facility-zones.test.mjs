import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { facilityForbiddenZones, facilityPlacementForbidden } from "../src/editor-core.mjs";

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

test("dragging a facility shows translucent grey forbidden zones and rejects drops there", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /facility-forbidden-zone/, "grey zone overlay exists");
  assert.match(html, /showFacilityZones\(o\.type\)/, "zones show when facility drag starts");
  assert.match(html, /facilityPlacementForbidden\(o,stage\.clientWidth\)/, "drag candidate is checked");
  assert.ok(facilityForbiddenZones("processing", 1200).length >= 3);
  assert.equal(facilityForbiddenZones("delivery", 1200).length, 1);
  assert.deepEqual(facilityForbiddenZones("platform", 1200), []);
});
