import test from "node:test";
import assert from "node:assert/strict";
import { mapContentChanged } from "../src/editor-core.mjs";
import { mergeShared, planPublish, publishMaps, readOnline, resolveShared, staleMap, syncOnto } from "../src/online-sync.mjs";
import { settle } from "../scripts/settle-published.mjs";

const clone = value => JSON.parse(JSON.stringify(value));
const STAGES = ["s1_1", "s1_2", "s3_3"];
const monster = (id, drop, extra = {}) => ({ id, name: id, drops: [{ item: drop, rate: 1 }], size: 32, ...extra });
const SHARED = {
  ingredients: [{ id: "meat", name: "獸肉" }], nodeTypes: [{ id: "berry", name: "果實採集點" }],
  monsters: [monster("mob_1elite", "crystal"), monster("mob_1boss", "meat")],
  dishes: [{ id: "roast_pork", name: "烤豬", deliveryValue: 50 }, { id: "dish_jam", name: "魔法果醬", deliveryValue: 70 }]
};
const stage = (label, x, shared = SHARED, goals = {}) => ({ mapId: label, kind: "stage", layout: { platforms: [{ id: "ground", x }] }, stageConfig: { goals, customContent: clone(shared) } });

// The published repository: every post is one commit, as the publisher makes them.
function server() {
  const commits = [];
  const api = {
    push(changes, message) { commits.unshift({ sha: "c" + commits.length, message, docs: clone({ ...commits[0]?.docs, ...changes }), file: commits[0]?.file }); },
    posts: [], deploys: 0, beforePost: null,
    // The repair step that runs after every push.
    settle() {
      const newest = label => commits.findIndex((c, i) => JSON.stringify(c.docs[label]) !== JSON.stringify(commits[i + 1]?.docs[label]));
      const labels = Object.keys(api.docs).sort((a, b) => newest(b) - newest(a));
      const result = settle({ file: commits[0].file, docs: Object.fromEntries(labels.map(l => [l, api.docs[l]])), versions: label => commits.filter((c, i) => JSON.stringify(c.docs[label]) !== JSON.stringify(commits[i + 1]?.docs[label])).map(c => ({ message: c.message, document: c.docs[label] })) });
      api.push(result.docs, "Settle shared settings after a publish"); commits[0].file = clone(result.file);
    },
    // A change made in the repository itself: shared.json and every stage together.
    manual(shared, changes = {}) {
      const docs = Object.fromEntries(STAGES.map(label => { const doc = clone(changes[label] || api.docs[label]); doc.stageConfig.customContent = shared; return [label, doc]; }));
      api.push(docs, "by hand"); commits[0].file = clone({ schemaVersion: 1, revision: commits[0].file.revision + 1, customContent: shared });
    },
    get docs() { return commits[0].docs; },
    io() {
      const at = sha => commits.find(c => c.sha === sha).docs;
      return {
        head: async () => commits[0].sha, docs: async sha => clone(at(sha)), file: async (sha, label) => clone(at(sha)[label]),
        shared: async sha => clone(commits.find(c => c.sha === sha).file), log: async () => commits.map(({ sha, message }) => ({ sha, message })), wait: async () => {},
        post: async (document, last) => { if (last) api.deploys++; const hook = api.beforePost; if (hook) await hook(document); api.posts.push(document.mapId); api.push({ [document.mapId]: document }, "Publish map: " + document.mapId); }
      };
    }
  };
  api.push({ camp: { mapId: "camp", kind: "camp", layout: { platforms: [] } }, ...Object.fromEntries(STAGES.map((label, i) => [label, stage(label, i)])) }, "start");
  commits[0].file = { schemaVersion: 1, revision: 1, customContent: clone(SHARED) };
  return api;
}

// One person's browser: the maps and shared settings they see, and the version they started from.
function browser(name) {
  const own = { base: null, docs: {}, shared: null, asked: [], answer: () => null, shown: [] };
  own.editor = {
    base: () => own.base,
    mine(online) {
      const start = (own.base || online).docs;
      return { shared: clone(own.shared), maps: Object.fromEntries(Object.entries(own.docs).filter(([label, doc]) => mapContentChanged(doc, start[label])).map(([label, doc]) => [label, clone(doc)])) };
    },
    choose: async conflicts => { own.asked.push(conflicts.map(c => c.id)); return own.answer(conflicts); },
    adopt({ take, shared, base }) { Object.assign(own.docs, clone(take)); own.shared = clone(shared); own.base = clone(base); },
    confirm: async (plan, info) => { own.shown.push({ maps: plan.filter(x => !x.catalogOnly).map(x => x.label), shared: info.sharedNames }); await own.whileOpen?.(); return true; }
  };
  own.open = async io => { const online = await readOnline(io); if (own.shared) return syncOnto(own.editor, online, { mustChoose: true }); own.docs = clone(online.docs); own.shared = clone(online.shared); own.base = clone(online); };
  own.publish = (io, label = null) => publishMaps({ io, editor: own.editor, label });
  return own;
}
const all = (conflicts, value) => Object.fromEntries(conflicts.map(c => [c.id, value]));
const sharedOnline = web => { web.settle(); const versions = STAGES.map(label => web.docs[label].stageConfig.customContent); versions.forEach(v => assert.deepEqual(v, versions[0], "every stage carries the same shared settings")); return versions[0]; };
// What a tab opened before 20270102e sends: no stamp, its own old shared settings.
const oldTab = (web, label, document) => web.push({ [label]: document }, "Publish map: " + label);
const groundX = (web, label) => web.docs[label].layout.platforms[0].x;

test("2027-01-02 05:37: publishing one stage from an old draft leaves newer shared settings alone", async () => {
  const web = server(), io = web.io(), ann = browser();
  await ann.open(io);
  const newer = clone(SHARED); newer.monsters[0].drops = [{ item: "scroll", rate: 1 }];
  web.manual(newer);
  ann.docs.s3_3.layout.platforms[0].x = 33;
  await ann.publish(io, "s3_3");
  assert.equal(groundX(web, "s3_3"), 33);
  assert.deepEqual(sharedOnline(web), newer);
  assert.deepEqual(web.posts, ["s3_3"], "nothing else was sent");
  assert.deepEqual(ann.asked, []);
});

test("2027-01-02 11:46: publish-all from an old draft sends only what was edited", async () => {
  const web = server(), io = web.io(), ann = browser(), before = clone(SHARED);
  before.dishes.pop();
  web.manual(before);
  await ann.open(io);
  web.manual(SHARED, { s1_1: stage("s1_1", 99, SHARED, { dish_jam: 3 }) });
  ann.docs.s1_2.layout.platforms[0].x = 12;
  await ann.publish(io);
  assert.deepEqual(web.posts, ["s1_2"]);
  assert.deepEqual(sharedOnline(web), SHARED);
  assert.equal(groundX(web, "s1_1"), 99);
  assert.deepEqual(web.docs.s1_1.stageConfig.goals, { dish_jam: 3 });
});

test("two people on their own stages and different shared items both keep everything", async () => {
  const web = server(), io = web.io(), ann = browser(), bo = browser();
  await ann.open(io); await bo.open(io);
  ann.docs.s1_1.layout.platforms[0].x = 11; ann.shared.monsters[0].size = 48;
  bo.docs.s1_2.layout.platforms[0].x = 22; bo.shared.monsters[0].drops = [{ item: "leather", rate: 1 }]; bo.shared.dishes[0].deliveryValue = 55;
  await ann.publish(io, "s1_1");
  await bo.publish(io, "s1_2");
  const shared = sharedOnline(web);
  assert.deepEqual([groundX(web, "s1_1"), groundX(web, "s1_2")], [11, 22]);
  assert.deepEqual([shared.monsters[0].size, shared.monsters[0].drops[0].item, shared.dishes[0].deliveryValue], [48, "leather", 55]);
  assert.deepEqual([...ann.asked, ...bo.asked], []);
});

test("the same map or the same shared field edited twice is asked about, and either answer holds", async () => {
  for (const answer of ["online", "mine"]) {
    const web = server(), io = web.io(), ann = browser(), bo = browser();
    await ann.open(io); await bo.open(io);
    ann.docs.s1_1.layout.platforms[0].x = 11; ann.shared.monsters[0].size = 48;
    bo.docs.s1_1.layout.platforms[0].x = 22; bo.shared.monsters[0].size = 64;
    await ann.publish(io, "s1_1");
    bo.answer = conflicts => all(conflicts, answer);
    await bo.publish(io, "s1_1");
    assert.deepEqual(bo.asked, [["map:s1_1", "monsters:mob_1elite"]]);
    assert.deepEqual([groundX(web, "s1_1"), sharedOnline(web).monsters[0].size], answer === "mine" ? [22, 64] : [11, 48]);
  }
});

test("cancelling the question publishes nothing and keeps the draft", async () => {
  const web = server(), io = web.io(), ann = browser(), bo = browser();
  await ann.open(io); await bo.open(io);
  ann.docs.s1_1.layout.platforms[0].x = 11; await ann.publish(io, "s1_1");
  bo.docs.s1_1.layout.platforms[0].x = 22;
  assert.equal(await bo.publish(io, "s1_1"), null);
  assert.equal(groundX(web, "s1_1"), 11); assert.equal(bo.docs.s1_1.layout.platforms[0].x, 22);
});

test("someone publishing while the publish dialog is open is merged before sending", async () => {
  const web = server(), io = web.io(), ann = browser(), bo = browser();
  await ann.open(io); await bo.open(io);
  ann.docs.s1_1.layout.platforms[0].x = 11; bo.docs.s1_2.layout.platforms[0].x = 22; bo.shared.monsters[1].size = 64;
  ann.whileOpen = async () => { ann.whileOpen = null; await bo.publish(io, "s1_2"); };
  await ann.publish(io);
  assert.deepEqual([groundX(web, "s1_1"), groundX(web, "s1_2"), sharedOnline(web).monsters[1].size], [11, 22, 64]);
});

test("two publishes crossing each other halfway repair themselves", async () => {
  const web = server(), io = web.io(), ann = browser(), bo = browser();
  await ann.open(io); await bo.open(io);
  ann.shared.monsters[0].size = 48; ann.docs.s1_1.layout.platforms[0].x = 11;
  bo.docs.s3_3.layout.platforms[0].x = 77; bo.shared.dishes[0].deliveryValue = 60;
  let sent = 0;
  web.beforePost = async () => { if (++sent === 1) { web.beforePost = null; await bo.publish(io, "s3_3"); } };
  const done = await ann.publish(io);
  const shared = sharedOnline(web);
  assert.equal(groundX(web, "s3_3"), 77, "the other person's map survived");
  assert.deepEqual([shared.monsters[0].size, shared.dishes[0].deliveryValue], [48, 60]);
  assert.equal(done.verified, true);
});

test("a map overwritten in the gap by another map edit is asked about, not lost", async () => {
  const web = server(), io = web.io(), ann = browser();
  await ann.open(io);
  ann.docs.s1_1.layout.platforms[0].x = 11;
  web.beforePost = async () => { web.beforePost = null; web.push({ s1_1: stage("s1_1", 22) }, "Publish map: s1_1"); };
  ann.answer = conflicts => all(conflicts, "online");
  await ann.publish(io, "s1_1");
  assert.deepEqual(ann.asked, [["map:s1_1"]]);
  assert.equal(groundX(web, "s1_1"), 22);
});

test("2027-01-02 13:52: an old tab stopped halfway changes nothing the game or the editor reads", async () => {
  const web = server(), io = web.io(), stale = clone(SHARED);
  stale.dishes.pop(); stale.monsters[0].drops = [{ item: "meat", rate: 1 }];
  oldTab(web, "s1_1", stage("s1_1", 0, stale)); oldTab(web, "s1_2", stage("s1_2", 1, stale));
  assert.deepEqual((await readOnline(io)).shared, SHARED, "ignored at once, before any repair");
  assert.deepEqual(sharedOnline(web), SHARED);
});

test("an old tab's new map is kept, a map it only had lying around is not", () => {
  const web = server();
  oldTab(web, "s1_1", stage("s1_1", 50)); web.settle();
  assert.equal(groundX(web, "s1_1"), 50);
  oldTab(web, "s1_1", stage("s1_1", 0)); web.settle();
  assert.equal(groundX(web, "s1_1"), 50, "the version from before 50 does not come back");
  const at = (x, message, stamp) => ({ message, document: { ...stage("s1_1", x), layout: { ...stage("s1_1", x).layout, ...(stamp ? { sharedRevision: stamp } : {}) } } });
  assert.equal(staleMap([at(1, "Publish map: s1_1", 3), at(2, "x"), at(1, "x")]), null, "a stamped publish may go back on purpose");
  assert.equal(staleMap([at(1, "Publish map: s1_1"), at(1, "Restore"), at(2, "x"), at(1, "x")]), null, "so may a restore by hand");
});

test("a shared change is one publish with the person's own stage, and survives an old tab right after", async () => {
  const web = server(), io = web.io(), ann = browser();
  await ann.open(io);
  ann.docs.s1_2.layout.platforms[0].x = 12; ann.shared.monsters[0].size = 48;
  await ann.publish(io, "s1_2");
  assert.deepEqual([web.posts, web.deploys], [["s1_2"], 1]);
  assert.equal((await readOnline(io)).shared.monsters[0].size, 48, "counts before the repair step ran");
  web.settle();
  for (const label of STAGES) oldTab(web, label, stage(label, STAGES.indexOf(label)));
  assert.equal(sharedOnline(web).monsters[0].size, 48); assert.equal(groundX(web, "s1_2"), 12);
});

test("shared settings changed with no stage of one's own travel in one stage file", async () => {
  const web = server(), io = web.io(), ann = browser();
  await ann.open(io);
  ann.shared.monsters[0].size = 48;
  await ann.publish(io, "camp");
  assert.deepEqual(web.posts, ["camp", "s1_1"]); assert.equal(groundX(web, "s1_1"), 0);
  assert.equal(sharedOnline(web).monsters[0].size, 48);
});

test("the same shared field changed at the same moment in two different stages is asked about", async () => {
  for (const answer of ["mine", "online"]) {
    const web = server(), io = web.io(), ann = browser(), bo = browser();
    await ann.open(io); await bo.open(io);
    ann.shared.monsters[0].size = 48; bo.shared.monsters[0].size = 64;
    web.beforePost = async () => { web.beforePost = null; await bo.publish(io, "s1_2"); };
    ann.answer = conflicts => all(conflicts, answer);
    await ann.publish(io, "s1_1");
    assert.deepEqual(ann.asked, [["monsters:mob_1elite"]]);
    assert.equal(sharedOnline(web).monsters[0].size, answer === "mine" ? 48 : 64);
  }
});

test("an interrupted publish of several maps keeps the rest for next time", async () => {
  const web = server(), io = web.io(), ann = browser();
  let pending = null; ann.editor.sending = labels => { pending = labels; };
  await ann.open(io);
  for (const label of STAGES) ann.docs[label].layout.platforms[0].x += 40;
  web.beforePost = document => document.mapId === "s1_2" ? new Promise(() => {}) : null; // the phone stops the tab here
  ann.publish(io); await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual([web.posts, pending], [["s1_1"], STAGES]);
  web.beforePost = null; await ann.open(io);
  assert.deepEqual(Object.keys(ann.editor.mine({ docs: ann.base.docs }).maps), ["s1_2", "s3_3"]);
  web.posts.length = 0; await ann.publish(io);
  assert.deepEqual([web.posts, pending], [["s1_2", "s3_3"], null]);
});

test("a tab older than the publishing rules cannot publish", async () => {
  const web = server(), io = { ...web.io(), outdated: async () => "20990101" }, ann = browser();
  await ann.open(io); ann.docs.s1_1.layout.platforms[0].x = 11;
  await assert.rejects(ann.publish(io, "s1_1"), /重新整理/); assert.deepEqual(web.posts, []);
});

test("two equal stamps are merged, the later one wins where they disagree", () => {
  const a = clone(SHARED), b = clone(SHARED); a.monsters[0].size = 48; a.monsters[1].size = 50; b.monsters[1].size = 64;
  const doc = (label, shared) => ({ ...stage(label, 0, shared), layout: { sharedRevision: 2 } });
  const { shared, revision } = resolveShared({ revision: 1, customContent: SHARED }, { s1_2: doc("s1_2", a), s1_1: doc("s1_1", b) });
  assert.deepEqual([revision, shared.monsters[0].size, shared.monsters[1].size], [2, 48, 64]);
});

test("a draft from before bases existed asks about every difference and sends nothing by itself", async () => {
  const web = server(), io = web.io(), ann = browser();
  ann.docs = clone(web.docs); ann.docs.s1_2.layout.platforms[0].x = 5; ann.shared = clone(SHARED); ann.shared.dishes.pop(); ann.shared.ingredients.push({ id: "material_x", name: "新原料" }, { id: "material_y", name: "新原料" });
  ann.answer = conflicts => all(conflicts, "online");
  await ann.open(io);
  assert.deepEqual(ann.asked, [["map:s1_2", "ingredients:only-mine", "dishes:only-online"]]);
  assert.deepEqual(ann.shared, SHARED);
  assert.deepEqual((await ann.publish(io)).results, []);
});

test("deleting: unchanged online follows the delete, a dish still served elsewhere stays", async () => {
  const web = server(), io = web.io(), ann = browser();
  await ann.open(io);
  ann.shared.monsters.pop(); ann.shared.dishes.pop();
  web.push({ s1_1: stage("s1_1", 0, SHARED, { dish_jam: 2 }) }, "Publish map: s1_1");
  await ann.publish(io);
  const shared = sharedOnline(web);
  assert.deepEqual(shared.monsters.map(m => m.id), ["mob_1elite"]);
  assert.ok(shared.dishes.some(d => d.id === "dish_jam"));
});

test("an edit made while sending waits for the next publish", async () => {
  const web = server(), io = web.io(), ann = browser();
  await ann.open(io);
  ann.docs.s1_1.layout.platforms[0].x = 11;
  web.beforePost = async () => { web.beforePost = null; ann.docs.s1_1.layout.platforms[0].x = 12; };
  await ann.publish(io, "s1_1");
  assert.deepEqual([web.posts.length, groundX(web, "s1_1"), ann.docs.s1_1.layout.platforms[0].x], [1, 11, 12]);
});

test("a failed stage stays in the draft and goes out next time", async () => {
  const web = server(), io = web.io(), ann = browser();
  await ann.open(io);
  ann.docs.s1_1.layout.platforms[0].x = 11; ann.docs.s1_2.layout.platforms[0].x = 12;
  web.beforePost = async document => { if (document.mapId === "s1_2") throw Error("網路中斷"); };
  const done = await ann.publish(io);
  assert.deepEqual(done.results.map(r => [r.label, r.ok]), [["s1_1", true], ["s1_2", false]]);
  web.beforePost = null; web.posts.length = 0;
  await ann.publish(io);
  assert.deepEqual(web.posts, ["s1_2"]); assert.equal(groundX(web, "s1_2"), 12);
});

test("the repair step keeps prices in step and drops menu entries for dishes that are gone", () => {
  const shared = { ...clone(SHARED), dishes: [{ id: "roast_pork", name: "烤豬", deliveryValue: 65 }] };
  const doc = stage("s1_1", 0, SHARED, { roast_pork: 2, dish_gone: 3, herb: 4 });
  doc.stageConfig.deliveryValues = { roast_pork: 50, dish_gone: 70 }; doc.stageConfig.reserveGoals = { dish_gone: 1 };
  const { stageConfig } = settle({ file: { revision: 1, customContent: shared }, docs: { s1_1: doc }, versions: () => [{ message: "x", document: doc }] }).docs.s1_1;
  assert.deepEqual([stageConfig.goals, stageConfig.deliveryValues, stageConfig.reserveGoals], [{ roast_pork: 2, herb: 4 }, { roast_pork: 65 }, {}]);
  const [item] = planPublish({ online: { docs: { s1_1: doc }, shared: SHARED, revision: 4 }, mine: { maps: {}, shared }, scope: new Set() });
  assert.deepEqual([item.label, item.catalogOnly, item.document.layout.sharedRevision], ["s1_1", true, 5]);
});

test("field merge: both sides' different fields survive, order follows online", () => {
  const mine = clone(SHARED), online = clone(SHARED);
  mine.monsters[0].size = 40; online.monsters[0].color = "#fff"; online.monsters.reverse();
  const { shared, conflicts } = mergeShared(SHARED, mine, online);
  assert.deepEqual(conflicts, []);
  assert.deepEqual(shared.monsters.map(m => [m.id, m.size, m.color]), [["mob_1boss", 32, undefined], ["mob_1elite", 40, "#fff"]]);
});
