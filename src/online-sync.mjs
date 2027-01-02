// Several people edit and publish at the same time, so a browser draft is never
// "the newest version": it is a set of edits on top of one online version, its base.
// Everything here compares three versions (base, mine, online) and keeps
//   - what only I changed,
//   - what only changed online,
//   - and asks when both changed the same thing.
import { mapContentChanged, sameDocument, stableStringify, withGlobalCatalog } from "./editor-core.mjs?v=20270102d";

const SHARED_LISTS = { ingredients: "原料", nodeTypes: "採集點", monsters: "怪物", dishes: "菜色" };
const FIELD_NAMES = { name: "名稱", drops: "掉落", size: "大小", color: "顏色", deliveryValue: "售價", recipe: "配方", weight: "重量", smoke: "冒煙", outputs: "產出", hp: "生命", atk: "攻擊", def: "防禦", speed: "速度", exp: "經驗" };
// A publish of every stage takes about a minute; stages that disagree within this time mean one is still running.
const PUBLISH_IN_PROGRESS_MS = 90_000;
const MAX_ROUNDS = 3;

const same = (a, b) => stableStringify(a ?? null) === stableStringify(b ?? null);
const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const itemKey = item => String(item?.id || item?.name || "");
const byKey = list => new Map((list || []).map(item => [itemKey(item), item]));

// ---- Shared settings, item by item and field by field ----

export function mergeShared(base, mine, online, choices = {}) {
  const conflicts = [], shared = {};
  for (const [list, listName] of Object.entries(SHARED_LISTS)) {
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

// ---- Read the newest online version ----
// io.head() sha · io.docs(sha) { label: document } · io.file(sha, label) document
// io.log() newest first [{ sha, message, at }] · io.post(document) · io.wait(ms) · io.now()

const publishedLabel = message => /^Publish map: (\S+)/.exec(message || "")?.[1] || null;
const sharedOf = document => document?.stageConfig?.customContent || null;

async function withShared(io, sha, docs, log) {
  const versions = Object.values(docs).map(sharedOf).filter(Boolean);
  if (versions.every(v => same(v, versions[0]))) return { sha, docs, shared: versions[0] || null, busy: false };
  // Stages disagree: a publish of every stage is running or was cut short. The last published stage has the newest settings.
  const last = (log || await io.log()).find(entry => sharedOf(docs[publishedLabel(entry.message)]));
  return { sha, docs, shared: last ? sharedOf(docs[publishedLabel(last.message)]) : versions[0], busy: !!last && Math.abs(io.now() - Date.parse(last.at)) < PUBLISH_IN_PROGRESS_MS };
}

export async function readOnline(io, known = null) {
  const sha = await io.head();
  if (known?.sha === sha && !known.busy) return known;
  return withShared(io, sha, await io.docs(sha));
}

// ---- Publish ----

// What has to be sent so that online becomes what I see. Maps outside `scope`, and maps
// I did not change, go out as they are online; they only follow the shared settings.
export function planPublish({ online, mine, scope, always = null }) {
  const plan = [];
  for (const label of Object.keys(online.docs)) {
    const own = scope.has(label) && !!mine.maps[label];
    const document = withGlobalCatalog(own ? mine.maps[label] : online.docs[label], mine.shared);
    if (label !== always && sameDocument(document, online.docs[label])) continue;
    plan.push({ label, document, catalogOnly: !own && label !== always });
  }
  return plan.sort((a, b) => (a.label === always) - (b.label === always));
}

const signature = plan => stableStringify(plan.filter(x => !x.catalogOnly).map(x => x.document));

// After sending, look at every commit since the version I merged onto: when someone else wrote
// one of the same files in between, one of us overwrote the other without seeing it.
async function readBack(io, online, sent) {
  const labels = Object.keys(sent);
  let log, since;
  for (let attempt = 0; ; attempt++) {
    log = await io.log();
    const at = log.findIndex(entry => entry.sha === online.sha);
    since = at < 0 ? null : log.slice(0, at);
    if (!since || labels.every(label => since.some(entry => publishedLabel(entry.message) === label))) break;
    if (attempt === 4) return null;
    await io.wait(1500);
  }
  const sha = log[0].sha, docs = await io.docs(sha), theirs = {};
  let shared = null;
  for (const entry of since || []) {
    const label = publishedLabel(entry.message);
    const targets = label ? [label] : labels;
    for (const target of targets) {
      if (!sent[target] || theirs[target]) continue;
      if (label && since.filter(e => publishedLabel(e.message) === label).length === 1) continue; // only mine
      const document = await io.file(entry.sha, target);
      if (sameDocument(document, sent[target]) || sameDocument(document, online.docs[target])) continue;
      theirs[target] = document;
      shared ||= sharedOf(document);
    }
  }
  const crossed = labels.filter(label => (since || []).filter(e => publishedLabel(e.message) === label).length > 1);
  const lost = new Set([...Object.keys(theirs), ...crossed.filter(label => !sameDocument(docs[label], sent[label]))]);
  const after = await withShared(io, sha, docs, log);
  return { after, lost, view: { ...after, docs: { ...docs, ...theirs }, shared: shared || after.shared } };
}

// label = publish this map; null = every map I changed. Resolves null when the person cancels.
export async function publishMaps({ io, editor, label = null }) {
  const everything = () => new Set(label ? [label] : Object.keys(online.docs));
  let online = await readOnline(io), plan, merged, confirmed = null;
  for (;;) {
    if (online.busy) throw Error("有人正在發布，約一分鐘後再試。");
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
    for (const [i, item] of plan.entries()) {
      editor.progress?.(i + 1, plan.length, item.label);
      try { await io.post(item.document); sent[item.label] = item.document; results.set(item.label, { label: item.label, ok: true }); }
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
    plan = back.lost.size ? planPublish({ online: back.after, mine: editor.mine(back.after), scope: back.lost }) : [];
    online = back.after;
    verified = !plan.length;
  }
  return { results: [...results.values()], merged, verified };
}
