import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { effectiveBackground, backgroundChoices, publishedBackground, publishedControls, CONTROL_STYLES, createStageClipboard, applyStageClipboard } from "../src/editor-core.mjs";

const read = file => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const catalog = JSON.parse(read("published/backgrounds/index.json")).backgrounds;
const html = read("index.html");

test("every listed background is a small PNG beside the published maps", () => {
  assert.equal(new Set(catalog.map(b => b.id)).size, catalog.length);
  for (const { id, name } of catalog) {
    assert.match(id, /^[a-z0-9_-]+$/);
    assert.ok(name);
    const png = fs.readFileSync(new URL(`../published/backgrounds/${id}.png`, import.meta.url));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", id);
    assert.ok(png.length < 12000, id + " " + png.length + " bytes: the game embeds every background in its page");
    const ratio = png.readUInt32BE(16) / png.readUInt32BE(20);
    assert.ok(ratio > 2.2 && ratio < 2.6, id + " " + ratio);
  }
});

test("camp shows the forest until another is chosen; a stage starts with the plain sky", () => {
  assert.equal(effectiveBackground("", true, catalog), "forest");
  assert.equal(effectiveBackground("", false, catalog), "");
  assert.equal(effectiveBackground("city", true, catalog), "city");
  assert.equal(effectiveBackground("gone", false, catalog), "");
  assert.equal(effectiveBackground("city", false, []), "");
  assert.equal(backgroundChoices(catalog, false)[0].id, "");
  assert.ok(backgroundChoices(catalog, true).every(b => b.id));
});

test("a draft naming a picture that was removed cannot publish it and stop the game build", () => {
  assert.deepEqual(publishedBackground("city", catalog), { background: "city" });
  assert.deepEqual(publishedBackground("gone", catalog), {});
  assert.deepEqual(publishedBackground("", catalog), {});
  assert.deepEqual(publishedBackground("city", []), { background: "city" });
});

test("copying a whole stage carries its background", () => {
  const source = { stage: { id: "s1_1", name: "a", background: "desert" }, objects: [] };
  assert.equal(applyStageClipboard(createStageClipboard(source), { stage: { id: "s1_2", name: "b" } }).stage.background, "desert");
});

test("the choice is saved, restored and published everywhere the map size is", () => {
  const saved = html.split("gridSize:+$('gridSize').value,background:mapBackground").length - 1;
  assert.equal(saved, 2, "draft and preset");
  const restored = html.split("mapBackground=").length - 1;
  // declaration, undo, paste, draft, preset switch, new draft, online load, picker
  assert.equal(restored, 8);
  assert.equal(html.split("...publishedBackground(mapBackground,backgroundCatalog)").length - 1, 2, "camp and stage export");
  assert.equal(html.split("layout?.background||''").length - 1, 3, "camp, stages and the online load button");
});

test("the touch key look is one map's own choice: saved, restored, copied and published with it (2027-01-02)", () => {
  assert.deepEqual(CONTROL_STYLES.map(c => c.id), ["", "bright"]);
  assert.deepEqual(publishedControls(""), {}, "no choice publishes nothing");
  assert.deepEqual(publishedControls("bright"), { controls: "bright" });
  assert.deepEqual(publishedControls("gone"), {});
  const source = { stage: { id: "s1_1", name: "a", controls: "bright" }, objects: [] };
  assert.equal(applyStageClipboard(createStageClipboard(source), { stage: { id: "s1_2", name: "b" } }).stage.controls, "bright");
  for (const [text, count] of [["background:mapBackground,controls:mapControls", 3], ["...publishedControls(mapControls)", 2], ["layout?.controls||''", 3]]) assert.equal(html.split(text).length - 1, count, text);
  // declaration, undo, paste, draft, preset switch, new draft, online load, picker
  assert.equal(html.match(/mapControls=(?!=)/g).length, 8);
});
