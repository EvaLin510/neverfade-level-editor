// Several people edit and publish at the same time, so a browser draft is never
// "the newest version": it is a set of edits on top of one online version, its base.
// Everything here compares three versions (base, mine, online) and keeps
//   - what only I changed,
//   - what only changed online,
//   - and asks when both changed the same thing.
import { mapContentChanged, sameDocument, stableStringify, withGlobalCatalog } from "./editor-core.mjs?v=20270102m";

const SHARED_LISTS = { ingredients: "原料", nodeTypes: "採集點", monsters: "怪物", dishes: "菜色", backgrounds: "背景" };
const FIELD_NAMES = { name: "名稱", drops: "掉落", size: "大小", color: "顏色", deliveryValue: "售價", recipe: "配方", weight: "重量", smoke: "冒煙", outputs: "產出", hp: "生命", atk: "攻擊", def: "防禦", speed: "速度", exp: "經驗", music: "音樂", controls: "操作鈕" };
const MAX_ROUNDS = 3;

const same = (a, b) => stableStringify(a ?? null) === stableStringify(b ?? null);
const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const itemKey = item => String(item?.id || item?.name || "");
const byKey = list => new Map((list || []).map(item => [itemKey(item), item]));

// ---- Shared settings, item by item and field by field ----

export function mergeShared(base, mine, online, choices = {}) {
  const conflicts = [], shared = {};
  for (const [list, listName] of Object.entries(SHARED_LISTS)) {
    if (list === "backgrounds" && !mine?.[list] && !online?.[list]) continue; // published before backgrounds had settings
    const b = byKey(base?.[list]), m = byKey(mine?.[list]), o = byKey(online?.[list]);
    shared[list] = [];
    for (const key of new Set([...o.keys(), ...m.keys()])) {
      const [was, my, on] = [b.get(key), m.get(key), o.get(key)];
      const ask = fields => {
        // An old draft can hold many items online never had: one question per kind, not per item.
        if (!base && !(my && on)) {
          const id = list + (my ? ":only-mine" : ":only-online"), name = (my || on).name || key;
          const asked = conflicts.find(c => c.id === id);
          if (asked) asked.names.push(name);
          else conflicts.push({ id, names: [name], detail: my ? "只有草稿有" : "只有線上有", get label() { return listName + "「" + this.names[0] + "」" + (this.names.length > 1 ? "等 " + this.names.length + " 個" : ""); } });
          return choices[id] === "mine";
        }
        const id = list + ":" + key;
        conflicts.push({ id, label: listName + "「" + ((my || on).name || key) + "」", detail: !my ? "你刪了" : !on ? "線上刪了" : [...new Set(fields.map(f => FIELD_NAMES[f] || "其他"))].join("、") });
        return choices[id] === "mine";
      };
      let result;
      if (same(my, on)) result = on;
      else if (base && same(my, was)) result = on;
      else if (base && same(on, was)) result = my;
      else if (my && on) {
        const fields = [...new Set([...Object.keys(on), ...Object.keys(my)])].filter(f => !same(my[f], on[f]));
        const mineOnly = base ? fields.filter(f => same(on[f], was?.[f])) : [];
        const both = fields.filter(f => !mineOnly.includes(f) && !(base && same(my[f], was?.[f])));
        const keepMine = both.length ? ask(both) : false;
        result = { ...on };
        for (const f of [...mineOnly, ...(keepMine ? both : [])]) {
          if (my[f] === undefined) delete result[f]; else result[f] = my[f];
        }
      } else result = ask([]) ? my : on;
      if (result) shared[list].push(copy(result));
    }
  }
  return { shared, conflicts };
}

// Names of the shared items that differ, for the publish dialog.
export function sharedChanges(before, after) {
  return Object.keys(SHARED_LISTS).flatMap(list => {
    const a = byKey(before?.[list]), b = byKey(after?.[list]);
    return [...new Set([...a.keys(), ...b.keys()])].filter(key => !same(a.get(key), b.get(key))).map(key => (b.get(key) || a.get(key)).name || key);
  });
}

const dishIdsOf = document => Object.entries({ ...(document?.stageConfig?.goals || {}) }).concat(Object.entries(document?.stageConfig?.reserveGoals || {})).filter(([, count]) => Number(count) > 0).map(([id]) => id);

// ---- Bring the editor onto an online version ----
// editor.base()           the online version the draft started from, or null for a draft from before bases existed
// editor.mine(online)     { shared, maps: { label: document } } -- only the maps I changed
// editor.choose(list, o)  asks; resolves { conflictId: "mine" | "online" }, or null when cancelled
// editor.adopt({ take, shared, base, changed })
// `base` becomes the draft's new base; it differs from `online` only while repairing an overlap.
export async function syncOnto(editor, online, { mustChoose = false, base: nextBase = online } = {}) {
  const base = editor.base(), mine = editor.mine(online), conflicts = [], take = {}, moved = [];
  for (const [label, document] of Object.entries(online.docs)) {
    const was = base?.docs?.[label], onlineMoved = !was || mapContentChanged(document, was);
    if (!mine.maps[label]) { if (onlineMoved) { take[label] = document; if (was) moved.push(label); } continue; }
    if (!mapContentChanged(mine.maps[label], document)) { take[label] = document; continue; }
    if (onlineMoved) conflicts.push({ id: "map:" + label, map: label, label: editor.mapName ? editor.mapName(label) : label, detail: "地圖或關卡設定" });
  }
  const first = mergeShared(base?.shared, mine.shared, online.shared);
  conflicts.push(...first.conflicts);
  let shared = first.shared;
  if (conflicts.length) {
    const choices = await editor.choose(conflicts, { oldDraft: !base, mustChoose });
    if (!choices) return null;
    for (const c of conflicts) if (c.map && choices[c.id] !== "mine") take[c.map] = online.docs[c.map];
    shared = mergeShared(base?.shared, mine.shared, online.shared, choices).shared;
  }
  // A dish someone else's stage still serves cannot disappear under it.
  const kept = new Set(shared.dishes.map(itemKey)), used = new Set(Object.entries(online.docs).flatMap(([label, document]) => dishIdsOf(mine.maps[label] && !take[label] ? mine.maps[label] : document)));
  const restored = (online.shared?.dishes || []).filter(dish => !kept.has(itemKey(dish)) && used.has(itemKey(dish)));
  shared.dishes.push(...copy(restored));
  const sharedMoved = !!base && !same(base.shared, online.shared);
  editor.adopt({ take, shared, base: nextBase, changed: Object.keys(take).length > 0 || !same(mine.shared, shared) });
  return { moved, sharedMoved, restored: restored.map(dish => dish.name) };
}

// ---- One source for the shared settings ----
// published/shared.json { revision, customContent } is the only source the game and the editor
// trust. The publishing service can only write map files, so a change travels inside one stage
// file, stamped layout.sharedRevision = revision + 1; scripts/settle-published.mjs then moves it
// into shared.json. A stage file without a stamp came from an editor tab opened before stamps
// existed: whatever shared settings it carries are ignored.

const sharedOf = document => document?.stageConfig?.customContent || null;
// Settings published before backgrounds had any say nothing about them.
const keepBackgrounds = (shared, earlier) => shared && !shared.backgrounds && earlier?.backgrounds ? { ...shared, backgrounds: earlier.backgrounds } : shared;
const stampOf = document => Number(document?.layout?.sharedRevision) || 0;
const stamp = (document, revision) => ({ ...document, layout: { ...document.layout, sharedRevision: revision } });

// docs in the order they were published, oldest first, so that the later of two equal stamps wins.
export function resolveShared(file, docs) {
  if (!file) return { shared: Object.values(docs).map(sharedOf).find(Boolean) || null, revision: 0 };
  let { revision, customContent: shared } = file, before = shared;
  const newer = Object.values(docs).filter(doc => sharedOf(doc) && stampOf(doc) > file.revision).sort((a, b) => stampOf(a) - stampOf(b));
  for (const doc of newer) {
    if (stampOf(doc) > revision) { before = shared; shared = keepBackgrounds(sharedOf(doc), before); revision = stampOf(doc); }
    else shared = mergeShared(before, shared, sharedOf(doc)).shared; // two people changed them at the same moment
  }
  return { shared, revision };
}

// An old tab can also send a map it only had lying around. versions: newest first [{ message, document }].
// Returns the version to put back when the newest one is an unstamped publish of something already replaced.
export function staleMap(versions) {
  if (!versions.length) return null;
  const at = versions.findIndex(v => mapContentChanged(v.document, versions[0].document));
  // Anything stamped, or put there by hand since, confirms the map as it is now.
  if (at < 1 || versions.slice(0, at).some(v => !publishedLabel(v.message) || stampOf(v.document))) return null;
  return versions.slice(at).some(v => !mapContentChanged(v.document, versions[0].document)) ? versions[at].document : null;
}

// ---- Read the newest online version ----
// io.head() sha · io.docs(sha) { label: document } · io.shared(sha) shared.json or null · io.file(sha, label) document
// io.log() newest first [{ sha, message }] · io.post(document, last) · io.wait(ms) · io.outdated(sha)

const publishedLabel = message => /^Publish map: (\S+)/.exec(message || "")?.[1] || null;

async function readAt(io, sha) {
  const [docs, file] = await Promise.all([io.docs(sha), io.shared(sha)]);
  return { sha, docs, ...resolveShared(file, docs) };
}

export async function readOnline(io, known = null) {
  const sha = await io.head();
  return known?.sha === sha ? known : readAt(io, sha);
}

// ---- Publish ----

// What has to be sent so that online becomes what I see: the maps I changed within `scope`, and
// one stage file to carry changed shared settings when none of those maps can.
// crossed: two stamps of the same number are out there, so the agreed result needs a higher one.
export function planPublish({ online, mine, scope, always = null, crossed = false }) {
  const sharedMoved = crossed || !same(mine.shared, online.shared), revision = (online.revision || 0) + (sharedMoved ? 1 : 0);
  const labels = Object.keys(online.docs).filter(label => label === always || scope.has(label) && mine.maps[label]);
  const plan = labels.map(label => ({ label, document: mine.maps[label] || online.docs[label], catalogOnly: false }));
  if (sharedMoved && !plan.some(item => item.document.kind === "stage")) {
    const label = Object.keys(online.docs).find(key => online.docs[key].kind === "stage");
    plan.push({ label, document: online.docs[label], catalogOnly: true });
  }
  return plan.map(item => ({ ...item, document: stamp(withGlobalCatalog(item.document, mine.shared), revision) }));
}

const signature = plan => stableStringify(plan.filter(x => !x.catalogOnly).map(x => x.document));

// After sending, look at every commit since the version I merged onto: when someone else wrote one
// of the same files, or other shared settings, in between, neither of us had seen the other's change.
async function readBack(io, online, sent) {
  const labels = Object.keys(sent), sentShared = labels.map(label => sharedOf(sent[label])).find(Boolean) || null;
  let log, since;
  for (let attempt = 0; ; attempt++) {
    log = await io.log();
    const at = log.findIndex(entry => entry.sha === online.sha);
    since = at < 0 ? null : log.slice(0, at);
    if (!since || labels.every(label => since.some(entry => publishedLabel(entry.message) === label))) break;
    if (attempt === 4) return null;
    await io.wait(1500);
  }
  since ||= [];
  const after = await readAt(io, log[0].sha), theirs = {};
  const times = label => since.filter(entry => publishedLabel(entry.message) === label).length;
  let shared = null;
  for (const entry of since) {
    const label = publishedLabel(entry.message);
    if (label && sent[label] && times(label) === 1) continue; // only mine
    for (const target of label ? [label] : labels) {
      const document = await io.file(entry.sha, target), other = sharedOf(document);
      if (sent[target] && !theirs[target] && mapContentChanged(document, sent[target]) && mapContentChanged(document, online.docs[target])) theirs[target] = document;
      if (label && !shared && other && stampOf(document) && !same(other, online.shared) && !same(other, sentShared)) shared = other;
    }
  }
  const lost = new Set([...Object.keys(theirs), ...labels.filter(label => times(label) > 1 && mapContentChanged(after.docs[label], sent[label]))]);
  return { after, lost, sharedCrossed: !!shared, view: { ...after, docs: { ...after.docs, ...theirs }, shared: shared || after.shared } };
}

// label = publish this map; null = every map I changed. Resolves null when the person cancels.
export async function publishMaps({ io, editor, label = null }) {
  const everything = () => new Set(label ? [label] : Object.keys(online.docs));
  let online = await readOnline(io), plan, merged, confirmed = null;
  if (await io.outdated?.(online.sha)) throw Object.assign(Error("編輯器有新版，請重新整理後再發布，草稿會保留。"), { outdated: true });
  for (;;) {
    merged = await syncOnto(editor, online);
    if (!merged) return null;
    const mine = editor.mine(online);
    plan = planPublish({ online, mine, scope: everything(), always: label });
    if (!plan.length) return { results: [], merged };
    if (confirmed !== signature(plan) + stableStringify(mine.shared)) {
      if (!await editor.confirm(plan, { sharedNames: sharedChanges(online.shared, mine.shared), again: confirmed !== null })) return null;
      confirmed = signature(plan) + stableStringify(mine.shared);
    }
    // The dialog can stay open for minutes; look once more right before sending.
    const latest = await readOnline(io, online);
    if (latest.sha === online.sha) break;
    online = latest;
  }
  const results = new Map();
  let verified = false;
  for (let round = 0; round < MAX_ROUNDS && plan.length; round++) {
    const sent = {};
    editor.sending?.(plan.map(item => item.label));
    for (const [i, item] of plan.entries()) {
      editor.progress?.(i + 1, plan.length, item.label);
      try { await io.post(item.document, i === plan.length - 1); sent[item.label] = item.document; results.set(item.label, { label: item.label, ok: true }); }
      catch (error) { results.set(item.label, { label: item.label, ok: false, error: error.message }); }
    }
    if (!Object.keys(sent).length) break;
    editor.progress?.(0, 0, "");
    const back = await readBack(io, online, sent).catch(() => null);
    verified = !!back;
    if (!back) break;
    await syncOnto(editor, back.view, { mustChoose: true, base: back.after });
    // Only an overlap is sent again without asking. What the publisher refused, or was edited
    // while sending, stays in the draft for the next publish.
    plan = back.lost.size || back.sharedCrossed ? planPublish({ online: back.after, mine: editor.mine(back.after), scope: back.lost, crossed: back.sharedCrossed }) : [];
    online = back.after;
    verified = !plan.length;
  }
  if (![...results.values()].some(r => !r.ok)) editor.sending?.(null);
  return { results: [...results.values()], merged, verified };
}
