import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { mapContentChanged } from "../src/editor-core.mjs";
import { LIMITS, cleanName, gainFor, mediaType, newUploadId, problemWith, removeDocument, toBase64, uploadDocuments } from "../src/media.mjs";
import { uploadMedia, removeMedia } from "../src/uploader.mjs";
import { settleUploads } from "../scripts/settle-uploads.mjs";
import { needsWriting, settle } from "../scripts/settle-published.mjs";

const bytes = (head, size) => { const data = new Uint8Array(size).map((_, i) => i * 7 % 251); data.set(head); return data; };
const MP3 = size => bytes([0x49, 0x44, 0x33], size), PNG = bytes([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10], 900);
const carrier = () => ({ mapId: "s4_5", kind: "stage", layout: { platforms: [{ id: "ground", x: 1 }] }, stageConfig: { goals: {} } });
const lists = () => ({ picture: { schemaVersion: 1, backgrounds: [{ id: "forest", name: "森林" }] }, music: { schemaVersion: 1, tunes: [{ id: "hearth", name: "營火" }] } });

test("files are told by their bytes, not their name, and kept small", () => {
  assert.equal(mediaType(PNG), "png"); assert.equal(mediaType(MP3(50)), "mp3"); assert.equal(mediaType(new TextEncoder().encode("<html><script>")), null);
  assert.equal(problemWith("music", MP3(1000)), ""); assert.match(problemWith("music", PNG), /MP3/); assert.match(problemWith("picture", MP3(10)), /PNG/);
  assert.match(problemWith("music", MP3(LIMITS.music + 1)), /3 MB/);
  assert.equal(cleanName("  <b>夏日'海邊.mp3"), "b夏日海邊"); assert.match(newUploadId(), /^up_[a-z0-9]{6,20}$/);
  assert.equal(toBase64(MP3(70000)), Buffer.from(MP3(70000)).toString("base64"));
});

test("a track is turned to the loudness of the game's own tunes", () => {
  const wave = level => Float32Array.from({ length: 32000 }, (_, i) => level * Math.sin(i * 2 * Math.PI * 1000 / 32000));
  const loud = gainFor(wave(.9), wave(.9), 32000), soft = gainFor(wave(.09), wave(.09), 32000);
  assert.ok(loud < -18 && loud > -24); assert.ok(Math.abs(soft - loud - 20) < .3);
});

test("a file sent in pieces arrives whole, once, and leaves the map alone", () => {
  const song = MP3(5000), docs = uploadDocuments(carrier(), { id: "up_abc123", kind: "music", name: "海邊", bytes: song, gain: -3 }, 1000);
  assert.ok(docs.length > 5); for (const doc of docs) assert.equal(mapContentChanged(doc, carrier()), false, "nobody is asked about a changed map");
  const early = settleUploads(docs.slice(0, -1), lists()); assert.deepEqual(early.files, []); assert.deepEqual(early.lists.music.seen, []);
  const { files, lists: after } = settleUploads(docs, lists());
  assert.equal(files[0][0], "music/up_abc123.mp3"); assert.ok(Buffer.from(song).equals(files[0][1]));
  assert.deepEqual(after.music.tunes[1], { id: "up_abc123", name: "海邊", file: "up_abc123.mp3", gain: -3 });
  assert.deepEqual(settleUploads(docs, after).files, [], "the same pieces are still in the history");
  const gone = settleUploads([...docs, removeDocument(carrier(), "music", "up_abc123", "up_zzz999")], after);
  assert.deepEqual(gone.removed, ["music/up_abc123.mp3"]); assert.equal(gone.lists.music.tunes.length, 1);
  assert.equal(settleUploads([removeDocument(carrier(), "music", "hearth", "up_zzz998")], lists()).lists.music.tunes.length, 1, "the game's own tunes cannot be removed");
});

test("the repository refuses what the editor would not have sent", () => {
  const sneak = (kind, data, name = "x") => { const doc = uploadDocuments(carrier(), { id: "up_abc124", kind, name, bytes: data })[0]; return settleUploads([doc], lists()); };
  assert.deepEqual(sneak("picture", new TextEncoder().encode("<svg onload=alert(1)>")).files, []); assert.deepEqual(sneak("music", PNG).files, []); assert.deepEqual(sneak("picture", PNG, "").files, []);
  const doc = uploadDocuments(carrier(), { id: "../../x", kind: "picture", name: "x", bytes: PNG })[0]; assert.deepEqual(settleUploads([doc], lists()).files, []);
});

test("settling takes the piece out of the stage file", () => {
  const shared = { ingredients: [], nodeTypes: [], monsters: [], dishes: [] }, [doc] = uploadDocuments(carrier(), { id: "up_abc125", kind: "picture", name: "x", bytes: PNG });
  const result = settle({ file: { schemaVersion: 1, revision: 3, customContent: shared }, docs: { s4_5: doc }, versions: () => [] });
  assert.equal("upload" in result.docs.s4_5.layout, false); assert.equal(result.file.revision, 3);
  assert.equal(needsWriting(doc, result.docs.s4_5), true, "the file without the piece is really written"); assert.equal(needsWriting(result.docs.s4_5, result.docs.s4_5), false);
});

test("uploading from the editor: progress, a stranger's publish in between, then the finished list", async () => {
  const log = [{ sha: "c0", message: "start", doc: carrier() }], sent = []; let list = lists();
  const settleNow = () => { list = settleUploads([...log].reverse().map(c => c.doc), list).lists; };
  const io = { head: async () => log[0].sha, file: async sha => log.find(c => c.sha === sha).doc, log: async () => log, wait: async () => settleNow(), list: async (sha, kind) => list[kind],
    post: async doc => { log.unshift({ sha: "c" + log.length, message: "Publish map: s4_5", doc }); sent.push(doc);
      if (sent.length === 1) { const theirs = carrier(); theirs.layout.platforms[0].x = 99; log.unshift({ sha: "c" + log.length, message: "Publish map: s4_5", doc: theirs }); } } };
  const steps = [], result = await uploadMedia(io, { id: "up_abc126", kind: "music", name: "歌", bytes: MP3(300000) }, (i, of) => steps.push(i + "/" + of));
  assert.deepEqual(steps, ["1/3", "2/3", "3/3"]); assert.equal(result.list.tunes.at(-1).name, "歌");
  assert.equal(log[0].doc.layout.platforms[0].x, 99, "their map is put back on top"); assert.equal(log[0].doc.layout.upload, undefined);
  assert.equal((await removeMedia(io, "music", "up_abc126")).list.tunes.length, 1);
});

test("the limits match what the game accepts, and the dialog says the files are public", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /檔案會公開在網路上，任何人都能下載。請只上傳你有使用權的內容。/);
  assert.match(fs.readFileSync(new URL("../src/background-panel.mjs", import.meta.url), "utf8"), /不能有任何人聲/);
  assert.deepEqual([LIMITS.picture, LIMITS.music], [300000, 3000000]);
});
