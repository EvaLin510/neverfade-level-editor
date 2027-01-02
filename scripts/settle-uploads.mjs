// Puts uploaded files together (see src/media.mjs). Called by settle-published.mjs.
// versions: the carrier's published versions, oldest first. lists: { picture, music } = the two
// index.json files. Returns what to write; an upload is dealt with once, by its id in `seen`.
import { FOLDERS, cleanName, problemWith, mediaType } from "../src/media.mjs";

export function settleUploads(versions, lists) {
  const files = [], removed = [], notes = [], pieces = new Map();
  const next = Object.fromEntries(Object.entries(lists).map(([kind, list]) => [kind, { ...list, [FOLDERS[kind].list]: [...list[FOLDERS[kind].list]], seen: [...(list.seen || [])] }]));
  const done = (kind, id) => { next[kind].seen = [...next[kind].seen, id].slice(-60); };
  for (const upload of versions.map(doc => doc?.layout?.upload).filter(Boolean)) {
    const { id, kind } = upload, folder = FOLDERS[kind];
    if (!folder || !/^up_[a-z0-9]{6,20}$/.test(id) || next[kind].seen.includes(id)) continue;
    const entries = next[kind][folder.list];
    if (upload.remove) {
      const at = entries.findIndex(x => x.id === upload.remove && /^up_/.test(x.id));
      if (at >= 0) { removed.push(folder.dir + "/" + entries[at].file); entries.splice(at, 1); notes.push("removed " + upload.remove); }
      done(kind, id); continue;
    }
    if (!(upload.of >= 1 && upload.of <= 60 && upload.part >= 1 && upload.part <= upload.of) || typeof upload.data !== "string") continue;
    const got = pieces.get(id) || pieces.set(id, []).get(id); got[upload.part - 1] = upload.data;
    if (got.filter(x => x !== undefined).length < upload.of) continue;
    done(kind, id);
    const bytes = Buffer.from(got.join(""), "base64"), problem = problemWith(kind, bytes), name = cleanName(upload.name);
    if (problem || !name) { notes.push("refused " + id + ": " + (problem || "no name")); continue; }
    const file = id + "." + mediaType(bytes), gain = Math.max(-24, Math.min(12, Number(upload.gain) || 0));
    files.push([folder.dir + "/" + file, bytes]); entries.push({ id, name, file, ...(kind === "music" && gain ? { gain } : {}) }); notes.push("added " + file);
  }
  return { files, removed, notes, lists: next };
}
