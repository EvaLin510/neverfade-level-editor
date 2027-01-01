import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { publishedMapProblems, summarizePublishResults } from "../src/editor-core.mjs";

const map = (layout = {}, extra = {}) => ({ kind: "stage", mapId: "s1_3", layout: { platforms: [{ id: "ground", x: 0, y: 360, w: 1200, h: 50 }], ...layout }, ...extra });

test("a valid map has no problems; the ground's own bottom edge is allowed", () => {
  assert.deepEqual(publishedMapProblems(map({ ladders: [{ id: "1", x: 5, y: 310, h: 100 }] })), []);
});

test("an object below the ground is named with its position and distance", () => {
  assert.deepEqual(publishedMapProblems(map({ ladders: [{ id: "149", x: 98, y: 300, h: 122 }] })), ["梯子 149（X=98）低於地面底部 12px"]);
  assert.deepEqual(publishedMapProblems(map({}, { processingStations: [{ id: "station_1", x: 467, y: 415 }] })), ["加工台 station_1（X=467）低於地面底部 5px"]);
  assert.deepEqual(publishedMapProblems(map({ playerSpawn: { x: 40, y: 411 } })), ["玩家出生點（X=40）低於地面底部 1px"]);
});

test("missing, duplicate or flat ground is reported", () => {
  assert.match(publishedMapProblems({ layout: { platforms: [] } })[0], /剛好一塊，目前有 0 塊/);
  assert.match(publishedMapProblems(map({ objects: [{ id: "ground", x: 0, y: 1, h: 1 }] }))[0], /目前有 2 塊/);
  assert.match(publishedMapProblems({ layout: { platforms: [{ id: "ground", x: 0, y: 360, h: 0 }] } })[0], /位置或高度不正確/);
});

test("a platform below the main ground cannot pass as the ground", () => {
  const swapped = { layout: { platforms: [{ id: "ground", x: 532, y: 430, w: 96, h: 14 }, { id: "editor_platform_1", x: 0, y: 360, w: 1200, h: 50 }] } };
  assert.match(publishedMapProblems(swapped)[0], /X=532，Y=430.*誤當成主地面/);
});

test("both publish buttons check before anything is sent", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const single = html.split("async function publishCurrentMap()")[1].split("async function postPublishDocument")[0];
  const all = html.split("async function publishAllChangedMaps()")[1].split("\n")[0];
  const dialog = html.split("function confirmPublish(")[1].split("\n}")[0];
  assert.ok(single.indexOf("await confirmPublish(") > 0 && single.indexOf("await confirmPublish(") < single.indexOf("fetch("));
  assert.ok(all.indexOf("await confirmPublish(") > 0 && all.indexOf("await confirmPublish(") < all.indexOf("postPublishDocument("));
  for (const check of ["publishedMapProblems(", "checkStage("]) assert.ok(dialog.includes(check));
  assert.match(dialog, /go\.hidden=!!failed\.length/, "no publish button while anything fails");
  assert.match(summarizePublishResults([{ label: "s1_1", ok: true }, { label: "s1_3", ok: false, error: "未送出" }]), /失敗：s1_3（未送出）/);
});

test("a map whose stations are all four-player-only cannot be published", () => {
  const four = { id: "station_1", x: 467, y: 360, minPartySize: 4 }, normal = { id: "station_2", x: 597, y: 360 };
  assert.match(publishedMapProblems(map({}, { processingStations: [four] }))[0], /至少留一座/);
  assert.deepEqual(publishedMapProblems(map({}, { processingStations: [four, normal] })), []);
});
