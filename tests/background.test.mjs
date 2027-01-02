import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { effectiveBackground, backgroundChoices, publishedBackground, CONTROL_STYLES, createStageClipboard, applyStageClipboard, mapContentChanged, sameDocument } from "../src/editor-core.mjs";
import { linkOf, setLink, takeOldControls, tuneName, NO_PICTURE } from "../src/backgrounds.mjs";
import { mergeShared, resolveShared } from "../src/online-sync.mjs";
import { mediaType } from "../src/media.mjs";
import { settle } from "../scripts/settle-published.mjs";

const read = file => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const catalog = JSON.parse(read("published/backgrounds/index.json")).backgrounds;
const html = read("index.html");

test("every listed background is a small PNG beside the published maps", () => {
  assert.equal(new Set(catalog.map(b => b.id)).size, catalog.length);
  for (const { id, name, file } of catalog) {
    assert.match(id, /^[a-z0-9_-]+$/);
    assert.ok(name);
    if (file) { const data = fs.readFileSync(new URL("../published/backgrounds/" + file, import.meta.url)); assert.equal(mediaType(data), file.split(".").pop()); assert.ok(data.length <= 300000); continue; }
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

// User decision 2027-01-02: a stage only picks its background; music and keys come with it.
test("a background carries its music and key look for every stage that uses it", () => {
  assert.deepEqual(CONTROL_STYLES.map(c => c.id), ["", "bright"]);
  const market = { id: "market", name: "台灣菜市場" };
  let links = setLink([], market, { controls: "bright" }); links = setLink(links, market, { music: "snow" });
  assert.deepEqual(links, [{ id: "market", name: "台灣菜市場", music: "snow", controls: "bright" }]);
  assert.deepEqual(linkOf(links, "market"), { music: "snow", controls: "bright" }); assert.deepEqual(linkOf(links, "forest"), { music: "", controls: "" });
  links = setLink(links, NO_PICTURE, { music: "night" }); assert.equal(linkOf(links, "").music, "night", "a stage without a picture has a choice too");
  links = setLink(setLink(links, market, { controls: "" }), market, { music: "hearth" });
  assert.deepEqual(links.map(x => x.id), ["default"], "back to normal leaves nothing behind");
  assert.equal(tuneName([{ id: "hearth", name: "營火" }], ""), "營火");
  assert.doesNotMatch(html, /mapControls|controlsPicker/, "no choice per map is left");
});

test("an old draft's per-map key look moves to its background instead of vanishing", () => {
  const presets = { "stage:s1_5": { stage: { background: "market", controls: "bright" } }, "stage:s1_1": { stage: { background: "volcano", controls: "" } }, "camp:camp": { stage: { controls: "bright" } } };
  const { links, moved } = takeOldControls(presets, undefined, catalog);
  assert.deepEqual(links.map(x => [x.id, x.controls]), [["market", "bright"], ["forest", "bright"]]); assert.deepEqual(moved, ["台灣菜市場", "森林"]);
  assert.ok(Object.values(presets).every(p => !("controls" in p.stage)));
  assert.deepEqual(takeOldControls({ a: { stage: { background: "market", controls: "bright" } } }, links, catalog).moved, [], "already so online");
});

test("the key look a published map still carries from before does not count as an edit", () => {
  const map = controls => ({ mapId: "s1_5", kind: "stage", layout: { background: "market", ...controls }, stageConfig: {} });
  assert.equal(mapContentChanged(map({}), map({ controls: "bright" })), false);
  assert.equal(sameDocument({ stageConfig: { customContent: { backgrounds: [{ id: "market", controls: "bright" }] } } }, { stageConfig: { customContent: { backgrounds: [{ id: "market" }] } } }), false, "but a background's own does");
  const result = settle({ file: { schemaVersion: 1, revision: 1, customContent: {} }, docs: { s1_5: map({ controls: "bright" }) }, versions: () => [] });
  assert.equal("controls" in result.docs.s1_5.layout, false);
});

test("two people linking different backgrounds, or different fields of one, both keep their change", () => {
  const empty = { ingredients: [], nodeTypes: [], monsters: [], dishes: [] }, with_ = backgrounds => ({ ...empty, backgrounds });
  const base = with_([{ id: "market", name: "菜市場", controls: "bright" }]);
  const both = mergeShared(base, with_([{ id: "market", name: "菜市場", controls: "bright", music: "snow" }]), with_([{ id: "market", name: "菜市場" }, { id: "cave", name: "地洞", music: "cave" }]));
  assert.deepEqual(both.conflicts, []); assert.deepEqual(both.shared.backgrounds, [{ id: "market", name: "菜市場", music: "snow" }, { id: "cave", name: "地洞", music: "cave" }]);
  assert.deepEqual(mergeShared(base, with_([{ id: "market", name: "菜市場", music: "snow" }]), with_([{ id: "market", name: "菜市場", music: "city" }])).conflicts.map(c => [c.label, c.detail]), [["背景「菜市場」", "音樂"]].map(x => x));
  assert.equal("backgrounds" in mergeShared(empty, empty, empty).shared, false);
  const file = { revision: 1, customContent: base }, older = { s: { layout: { sharedRevision: 2 }, stageConfig: { customContent: empty } } };
  assert.deepEqual(resolveShared(file, older).shared.backgrounds, base.backgrounds, "settings published without backgrounds do not wipe them");
});

test("published links name pictures and tunes that exist", () => {
  const tunes = JSON.parse(read("published/music/index.json")).tunes, shared = JSON.parse(read("published/shared.json")).customContent;
  assert.equal(tunes[0].id, "hearth"); assert.equal(new Set(tunes.map(t => t.id)).size, tunes.length);
  for (const { id, music } of shared.backgrounds) { assert.ok(id === "default" || catalog.some(b => b.id === id), id); if (music) assert.ok(tunes.some(t => t.id === music), music); }
});
