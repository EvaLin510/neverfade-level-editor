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
  const dialog = html.split("function confirmPublish(")[1].split("\n}")[0];
  assert.ok(html.includes("publishMaps({io:onlineIo,editor:onlineEditor,label})"), "both buttons go through the one merge-then-publish path");
  assert.ok(html.split("const onlineEditor={")[1].split("\n};")[0].includes("return confirmPublish("));
  for (const check of ["publishedMapProblems(", "checkStage("]) assert.ok(dialog.includes(check));
  assert.match(dialog, /go\.hidden=!!failed\.length/, "no publish button while anything fails");
  assert.match(summarizePublishResults([{ label: "s1_1", ok: true }, { label: "s1_3", ok: false, error: "未送出" }]), /失敗：s1_3（未送出）/);
});

test("a map whose stations are all four-player-only cannot be published", () => {
  const four = { id: "station_1", x: 467, y: 360, minPartySize: 4 }, normal = { id: "station_2", x: 597, y: 360 };
  assert.match(publishedMapProblems(map({}, { processingStations: [four] }))[0], /至少留一座/);
  assert.deepEqual(publishedMapProblems(map({}, { processingStations: [four, normal] })), []);
});

test("stages 1-5 are locked by default and the toggle round-trips", async () => {
  const { DEFAULT_LOCKED_STAGES, lockedStageIds, toggleStageLock } = await import("../src/editor-core.mjs");
  assert.deepEqual(DEFAULT_LOCKED_STAGES, ["s1_1", "s1_2", "s1_3", "s1_4", "s1_5"]);
  assert.ok(lockedStageIds(null).has("s1_5") && !lockedStageIds(null).has("s2_1"));
  const unlocked = toggleStageLock(null, "s1_1");
  assert.ok(!lockedStageIds(unlocked).has("s1_1") && lockedStageIds(unlocked).has("s1_2"));
  assert.ok(lockedStageIds(toggleStageLock(unlocked, "s1_1")).has("s1_1"));
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes("已鎖定，不能發布"), "publish path refuses locked stages");
  assert.ok(html.includes("stageLockBtn"), "lock toggle button exists");
});

test("a dish with an empty recipe blocks publishing", async () => {
  const { checkStage } = await import("../src/stage-check.mjs");
  const document = {
    layout: { platforms: [{ id: "ground", x: 0, y: 360, w: 1200, h: 50 }] },
    processingStations: [{ id: "a", x: 400, y: 360 }, { id: "b", x: 600, y: 360, minPartySize: 4 }],
    stageConfig: { goals: { dish_x: 1 }, customContent: { dishes: [{ id: "dish_x", name: "新成品", recipe: [] }] } }
  };
  const report = checkStage(document);
  assert.equal(report.ok, false);
  assert.match(report.lines.find(line => line.label === "菜色配方").text, /新成品.*配方是空的/);
});
