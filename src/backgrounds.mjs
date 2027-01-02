// What a background brings along, for every stage that uses it: its music and the look of the
// touch keys (user decision 2027-01-02: a stage only picks its background). Kept as the shared
// list `customContent.backgrounds` [{ id, name, music, controls }], so it is merged and published
// like dishes and monsters. Only backgrounds somebody set differently have an entry.
import { CONTROL_STYLES } from "./editor-core.mjs?v=20270102k";

// Stages without a picture show the plain night sky; they have a choice of their own.
export const NO_PICTURE = { id: "default", name: "夜空（沒選背景）" };
export const FIRST_TUNE = "hearth";

export const linkOf = (links, id) => { const entry = (links || []).find(x => x.id === (id || NO_PICTURE.id)); return { music: entry?.music || "", controls: entry?.controls === "bright" ? "bright" : "" }; };

export function setLink(links, background, change) {
  const next = { id: background.id || NO_PICTURE.id, name: background.name, ...linkOf(links, background.id), ...change };
  if (next.music === FIRST_TUNE) next.music = "";
  const entry = Object.fromEntries(Object.entries(next).filter(([, value]) => value));
  const rest = (links || []).filter(x => x.id !== entry.id), at = (links || []).findIndex(x => x.id === entry.id);
  if (!next.music && !next.controls) return rest;
  rest.splice(at < 0 ? rest.length : at, 0, entry);
  return rest;
}

export const tuneName = (tunes, id) => (tunes || []).find(t => t.id === (id || FIRST_TUNE))?.name || "已刪除的音樂";
export const styleName = id => CONTROL_STYLES.find(c => c.id === (id || "")).name;

// Before 2027-01-02 each map chose its own keys. A draft that still holds such a choice hands it
// to the background it uses, so the look does not change by itself. Returns what was moved.
export function takeOldControls(presets, links, catalog, { campDefault = "forest" } = {}) {
  const moved = [];
  for (const [key, preset] of Object.entries(presets || {})) {
    const stage = preset?.stage; if (!stage || !("controls" in stage)) continue;
    const id = stage.background || (key === "camp:camp" ? campDefault : NO_PICTURE.id);
    if (stage.controls === "bright" && linkOf(links, id).controls !== "bright") {
      const background = id === NO_PICTURE.id ? NO_PICTURE : (catalog || []).find(b => b.id === id) || { id, name: id };
      links = setLink(links, background, { controls: "bright" }); moved.push(background.name);
    }
    delete stage.controls;
  }
  return { links, moved };
}
