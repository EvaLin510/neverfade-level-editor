// Checks the published map DATA, not the editor's code. It lives outside
// tests/*.test.mjs so that one bad map is reported by the Test editor workflow
// without also blocking the editor website from deploying.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { publishedMapProblems } from "../../src/editor-core.mjs";

const read = path => JSON.parse(fs.readFileSync(new URL("../../" + path, import.meta.url), "utf8"));

test("all published maps have one authored ground and nothing below its bottom", () => {
  const files = ["published/camp.json", ...fs.readdirSync(new URL("../../published/stages", import.meta.url)).map(file => "published/stages/" + file)];
  assert.equal(files.length, 21);
  const problems = files.flatMap(file => publishedMapProblems(read(file)).map(problem => file + "：" + problem));
  assert.deepEqual(problems, []);
});
