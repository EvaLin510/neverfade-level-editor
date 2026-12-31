import test from "node:test";
import assert from "node:assert/strict";
import { publishedMapObjects } from "../src/editor-core.mjs";

// Published facility x conventions (game side): long table x is the CENTER
// (slots are centered on table.x), processing/delivery/spawn x is center,
// resource x/y is center, trash x is the left edge. Editor objects use
// left/top. Import must invert the export formulas exactly, otherwise every
// publish -> reload cycle shifts the facility (long table used to jump
// right by half its width each round trip).
const doc = {
  layout: {
    platforms: [{ id: "ground", x: 0, y: 360, w: 1200, h: 50 }],
    ladders: [],
    nodeSpots: [{ x: 200, y: 336, resourceTypeId: "berry" }],
    enemyRanges: [],
    props: [
      { id: "long_table_38", type: "table", x: 812, y: 360, width: 108, slots: 4 },
      { id: "trash_can_39", type: "trash", x: 963, y: 360 },
    ],
    deliveryBox: { x: 700, y: 360 },
    playerSpawn: { x: 100, y: 360 },
  },
  processingStations: [{ id: "station_1", x: 467, y: 360 }],
};

test("published facilities import at the position export wrote", () => {
  const objs = publishedMapObjects(doc);
  const by = type => objs.find(o => o.type === type);
  // long table: published center 812, width 108 -> editor left 758;
  // re-export center = 758 + 108/2 = 812 (no drift)
  assert.equal(by("longtable").x, 758);
  assert.equal(by("longtable").x + by("longtable").w / 2, 812);
  assert.equal(by("longtable").y, 312);
  assert.equal(by("trash").x, 963);
  assert.equal(by("processing").x, 467 - 32);
  assert.equal(by("delivery").x, 700 - 32);
  assert.equal(by("spawn").x, 100 - 16);
  assert.equal(by("resource").x, 200 - 24);
});

test("repeated publish/reload round trips do not move the long table", () => {
  let center = 812;
  for (let i = 0; i < 5; i++) {
    const objs = publishedMapObjects({
      layout: { props: [{ type: "table", x: center, y: 360, width: 108 }] },
    });
    const table = objs.find(o => o.type === "longtable");
    center = Math.round(table.x + table.w / 2); // editor export formula
  }
  assert.equal(center, 812);
});

test("a four-player-only station keeps its mark when a published map is loaded", () => {
  const stations = publishedMapObjects({ processingStations: [{ id: "station_1", x: 467, y: 360 }, { id: "station_2", x: 597, y: 360, minPartySize: 4 }] });
  assert.deepEqual(stations.map(o => o.fourPlayerOnly), [undefined, true]);
});
