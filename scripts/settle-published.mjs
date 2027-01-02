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

// docs: { label: document }, oldest publish first. versions(label): newest first [{ message, document }].
export function settle({ file, docs, versions }) {
  const { shared, revision } = resolveShared(file, docs), next = {}, putBack = [];
  for (const [label, document] of Object.entries(docs)) {
    const good = staleMap(versions(label));
    if (good) putBack.push(label);
    next[label] = withGlobalCatalog(good || document, shared);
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
  const write = (path, value) => fs.writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
  for (const label of labels) if (!sameDocument(result.docs[label], before[label])) { write(paths[label], result.docs[label]); console.log("settled " + label + (result.putBack.includes(label) ? " (older map put back)" : "")); }
  if (!sameDocument(result.file, read("published/shared.json"))) { write("published/shared.json", result.file); console.log("shared settings now revision " + result.file.revision); }
}
