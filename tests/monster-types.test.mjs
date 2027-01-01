import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createMonsterType, createNodeType, applyMonsterRank, exportMovingPlatforms } from "../src/editor-core.mjs";
import { checkStage } from "../src/stage-check.mjs";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const monsters = JSON.parse(fs.readFileSync(new URL("../data/game-content.json", import.meta.url), "utf8")).monsters;

test("the add buttons call functions that exist (2027-01-02: both did nothing)", () => {
  for (const id of ["addMonsterType", "addNodeType"]) {
    const handler = html.match(new RegExp("\\$\\('" + id + "'\\)\\.onclick=(\\w+);"))?.[1];
    assert.ok(handler && html.includes("function " + handler + "("), id);
  }
});
test("a new kind gets a free id and the strength of its tier and rank", () => {
  const first = createMonsterType(monsters), second = createMonsterType([...monsters, first]);
  assert.notEqual(first.id, second.id);
  const elite = monsters.find(m => m.id === "mob_1elite");
  applyMonsterRank(first, "elite", monsters);
  assert.deepEqual([first.rank, first.hp, first.atk], ["elite", elite.hp, elite.atk]);
  assert.notEqual(createNodeType([]).id, createNodeType([createNodeType([])]).id);
});
test("moving platforms never publish the same id twice", () => {
  const ids = exportMovingPlatforms([{ type: "movingPlatform", id: 9, publishedId: "editor_moving_platform_122" }, { type: "movingPlatform", id: 122 }]).map(p => p.id);
  assert.deepEqual(ids, ["editor_moving_platform_122", "editor_moving_platform_122_2"]);
});
test("publishing one stage also sends changed shared settings to the others", () => {
  assert.match(html, /async function publishCurrentMap\(\)[\s\S]{0,400}stagesNeedingSharedSettings\(result\)[\s\S]{0,900}for\(const \[i,c\] of shared\.entries\(\)\)/);
});

test("using the published version everywhere backs the draft up before removing it", () => {
  const handler = html.split("$('fetchAllPublishedBtn').onclick=")[1].split("\n")[0];
  assert.ok(handler.indexOf("-backup-before-online") < handler.indexOf("removeItem") && handler.indexOf("editorReady=false") < handler.indexOf("removeItem"));
});
