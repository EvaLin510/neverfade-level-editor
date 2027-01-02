// Runs after every push that touches published/ (.github/workflows/settle.yml).
//   node scripts/settle-published.mjs        settle the working copy
// Keeps published/shared.json the one source of the shared settings: takes over newer stamped
// ones, writes them back into every stage file, and puts back maps an old editor tab replaced
// with a version that was already superseded. Rules: README, "One source for shared settings".
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { sameDocument, withGlobalCatalog } from "../src/editor-core.mjs";
import { resolveShared, staleMap } from "../src/online-sync.mjs";
import { CARRIER, FOLDERS } from "../src/media.mjs";
import { settleUploads } from "./settle-uploads.mjs";

// The comparison overlooks what only travels in a map file, so that has to be asked for by itself.
export const needsWriting = (before, after) => !sameDocument(before, after) || ["upload", "controls"].some(key => before.layout && key in before.layout);

// docs: { label: document }, oldest publish first. versions(label): newest first [{ message, document }].
export function settle({ file, docs, versions }) {
  const { shared, revision } = resolveShared(file, docs), next = {}, putBack = [];
  for (const [label, document] of Object.entries(docs)) {
    const good = staleMap(versions(label));
    if (good) putBack.push(label);
    const { upload: _arrived, controls: _old, ...layout } = (good || document).layout || {};
    next[label] = withGlobalCatalog({ ...(good || document), layout }, shared);
  }
  return { file: { schemaVersion: 1, revision, customContent: shared }, docs: next, putBack };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1e9 });
  const read = path => JSON.parse(fs.readFileSync(path, "utf8"));
  const manifest = read("published/manifest.json").maps, paths = { camp: manifest.camp, ...manifest.stages };
  const history = path => git("log", "-25", "--format=%H%x09%ct%x09%s", "--", path).trim().split("\n").filter(Boolean).map(line => line.split("\t"));
  const logs = Object.fromEntries(Object.entries(paths).map(([label, path]) => [label, history(path)]));
  const order = git("log", "-400", "--format=%H").trim().split("\n");
  const age = label => { const at = order.indexOf(logs[label][0]?.[0]); return at < 0 ? Infinity : at; };
  const labels = Object.keys(paths).sort((a, b) => age(b) - age(a));
  const before = Object.fromEntries(labels.map(label => [label, read(paths[label])]));
  const result = settle({
    file: read("published/shared.json"), docs: before,
    versions: label => !/^Publish map/.test(logs[label][0]?.[2]) ? [] : logs[label].flatMap(([sha, , message]) => {
      // Some early versions end with a literal "\\n" or are not valid at all; they only matter as history.
      try { return [{ message, document: JSON.parse(git("show", sha + ":" + paths[label]).replace(/(?:\\n)+\s*$/, "")) }]; } catch { return []; }
    })
  });
  // Uploaded pictures and music, piece by piece in the carrier's history.
  const lists = Object.fromEntries(Object.entries(FOLDERS).map(([kind, { dir }]) => [kind, read("published/" + dir + "/index.json")]));
  const carried = git("log", "-400", "--format=%H", "--grep=^Publish map", "--", paths[CARRIER]).trim().split("\n").filter(Boolean).reverse().map(sha => {
    try { const text = git("show", sha + ":" + paths[CARRIER]); return text.includes('"upload"') ? JSON.parse(text) : null; } catch { return null; }
  });
  const uploads = settleUploads(carried, lists);
  for (const [file, bytes] of uploads.files) fs.writeFileSync("published/" + file, bytes);
  for (const file of uploads.removed) fs.rmSync("published/" + file, { force: true });
  for (const note of uploads.notes) console.log(note);
  const write = (path, value) => fs.writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
  for (const label of labels) if (needsWriting(before[label], result.docs[label])) { write(paths[label], result.docs[label]); console.log("settled " + label + (result.putBack.includes(label) ? " (older map put back)" : "")); }
  for (const [kind, { dir }] of Object.entries(FOLDERS)) if (!sameDocument(uploads.lists[kind], lists[kind])) write("published/" + dir + "/index.json", uploads.lists[kind]);
  if (!sameDocument(result.file, read("published/shared.json"))) { write("published/shared.json", result.file); console.log("shared settings now revision " + result.file.revision); }
}
