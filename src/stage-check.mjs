// Pre-publish stage check. One report feeds both the side panel and the publish
// dialog, and a stage that fails any line cannot be published.
import { enemyCountForParty } from "./editor-core.mjs?v=20270102e";

// Must match the game (docs/spec.md section 10, balance config.partyScaling).
const PARTY_RESPAWN = { 2: 1, 3: 0.6667, 4: 0.5 };
const HARVEST_SEC = 5;
// Share of the theoretical supply a team may be asked to use. Stage 1 with three
// players, the tested baseline (2027-01-01), sits at 63% for both berries
// (reserve dishes included) and meat (normal dishes only).
const SUPPLY_LOAD = 0.65;

// Player physics in the game: 60px jump, 170px/s run, gravity 1800, 26x36 body.
const GRAVITY = 1800, RUN = 170, JUMP = 60, BODY_H = 36, JUMP_V = Math.sqrt(2 * GRAVITY * JUMP);
const JUMP_TOLERANCE = 1, EDGE_OVERHANG = 40; // the body may leave and land half off the edge

const count = value => Math.max(0, Number(value) || 0);

// Spots the game really spawns: typed spots always, random ones up to the quota.
export function spawnedNodeCounts(nodeSpots = [], quotas = {}) {
  const made = {};
  let random = 0;
  for (const { resourceTypeId: type } of nodeSpots) {
    if (type === "__disabled__") continue;
    if (!type || type === "__random__") random++; else made[type] = (made[type] || 0) + 1;
  }
  for (const [type, quota] of Object.entries(quotas)) {
    const extra = Math.min(random, Math.max(0, count(quota) - (made[type] || 0)));
    random -= extra;
    if (made[type] || extra) made[type] = (made[type] || 0) + extra;
  }
  return made;
}

function demand(orders, catalog, party) {
  const need = {};
  for (const [id, amount] of Object.entries(orders || {})) {
    if (id.startsWith("kill") || !count(amount)) continue;
    const servings = Math.ceil(count(amount) * party / 2);
    const recipe = (catalog.dishes || []).find(dish => dish.id === id)?.recipe || [{ ingredient: id, qty: 1 }];
    for (const row of recipe) {
      const key = (catalog.ingredients || []).find(item => item.id === row.ingredient || item.name === row.ingredient)?.id || row.ingredient;
      need[key] = (need[key] || 0) + count(row.qty) * servings;
    }
  }
  return need;
}

function checkSupply(document) {
  const config = document.stageConfig || {}, catalog = config.customContent || {}, spots = document.layout?.nodeSpots || [];
  const nodeTypes = catalog.nodeTypes || [], monsters = catalog.monsters || [];
  const made = spawnedNodeCounts(spots, config.nodes), seconds = count(config.timeSec) || 480;
  const waves = 1 + Math.floor((seconds - 0.001) / (count(config.enemyWaveIntervalSec) || 90));
  const rows = new Map();
  // Solo play has the duo menu or less, so two players and up cover it.
  for (const party of [2, 3, 4]) {
    const normal = demand(config.goals, catalog, party), reserve = demand(config.reserveGoals, catalog, party);
    for (const id of new Set([...Object.keys(normal), ...Object.keys(reserve)])) {
      const name = (catalog.ingredients || []).find(item => item.id === id)?.name || id;
      const type = nodeTypes.find(node => (node.outputs || []).some(output => output.ingredient === id));
      let row;
      if (type) {
        const respawn = Math.max(1, Math.round((count(config.nodeRespawnSec) || 55) * PARTY_RESPAWN[party]));
        const harvests = Math.min(count(type.harvestsPerNode) || Infinity, Math.floor((seconds + respawn) / (HARVEST_SEC + respawn)));
        const each = harvests * count(type.outputs.find(output => output.ingredient === id).qty);
        const total = (normal[id] || 0) + (reserve[id] || 0);
        row = { id, name, unit: "個採集點", party, have: made[type.id] || 0, need: Math.max(1, Math.ceil(total / (SUPPLY_LOAD * each) - 1e-9)) };
      } else {
        const per = (config.enemies || []).reduce((sum, entry) => {
          const monster = monsters.find(item => item.id === entry.id), each = (monster?.drops || []).filter(drop => drop.item === id).reduce((total, drop) => total + count(drop.rate) * (count(drop.quantity) || 1), 0);
          return sum + enemyCountForParty(entry.count, party, monster?.rank) * each;
        }, 0);
        if (!per && !normal[id]) continue; // reserve dishes are a bonus
        row = { id, name, unit: "份掉落", party, have: Math.floor(per * waves), need: Math.ceil((normal[id] || 0) / SUPPLY_LOAD - 1e-9) };
      }
      const worst = rows.get(id);
      if (!worst || row.need - row.have > worst.need - worst.have) rows.set(id, row);
    }
  }
  const spare = spots.filter(spot => spot.resourceTypeId === "__disabled__").length;
  return [...rows.values()].map(row => {
    const short = row.need - row.have;
    const fix = short <= 0 ? "" : row.unit === "個採集點"
      ? "少 " + short + " 個：" + (spare ? "把停用的採集點改成「" + row.name + "」（地圖上有 " + spare + " 個停用）" : "再放 " + short + " 個「" + row.name + "」採集點")
      : "少 " + short + " 份：增加每波怪物，或減少菜單道數";
    return { ok: short <= 0, label: row.name, have: row.have, need: row.need, unit: row.unit, party: row.party, text: fix };
  });
}

const jumpReach = rise => RUN * (JUMP_V + Math.sqrt(Math.max(0, JUMP_V ** 2 - 2 * GRAVITY * rise))) / GRAVITY + EDGE_OVERHANG;
const gap = (a, b) => Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
const canJump = (from, to) => from.y - to.y <= JUMP + JUMP_TOLERANCE && gap(from, to) <= jumpReach(from.y - to.y);
// Hands reach a ladder while any part of the body overlaps it, also mid-jump.
const canGrab = (from, ladder) => {
  const rise = Math.max(0, from.y - BODY_H - ladder.bottom);
  return rise < JUMP && gap(from, ladder) <= jumpReach(rise);
};

// Platforms nobody can get onto by running, jumping and climbing from the spawn.
export function unreachablePlatforms(layout = {}) {
  const fixed = (layout.platforms || []).map(p => ({ id: p.id, label: "平台", at: p, spots: [{ x1: p.x, x2: p.x + p.w, y: p.y }] }));
  const moving = (layout.movingPlatforms || []).map(p => ({ id: p.id, label: "移動地面", at: p, spots: [0, 0.25, 0.5, 0.75, 1].map(part => {
    const x = p.x + ((p.endX ?? p.x) - p.x) * part;
    return { x1: x, x2: x + p.w, y: p.y + ((p.endY ?? p.y) - p.y) * part };
  }) }));
  const ladders = (layout.ladders || []).map(l => ({ id: l.id, x1: l.x, x2: l.x + l.w, y: l.y, bottom: l.y + l.h }));
  const surfaces = [...fixed, ...moving], ground = fixed.find(p => p.id === "ground") || fixed[0];
  if (!ground) return [];
  const spawn = layout.playerSpawn;
  const start = spawn && fixed.find(p => Math.abs(p.at.y - spawn.y) <= 2 && spawn.x >= p.at.x && spawn.x <= p.at.x + p.at.w) || ground;
  const reached = new Set([start]), climbed = new Set();
  for (let size = -1; size !== reached.size + climbed.size;) {
    size = reached.size + climbed.size;
    const from = [...[...reached].flatMap(s => s.spots), ...[...climbed].map(l => ({ x1: (l.x1 + l.x2) / 2, x2: (l.x1 + l.x2) / 2, y: l.y }))];
    for (const ladder of ladders) if (!climbed.has(ladder) && from.some(spot => canGrab(spot, ladder))) climbed.add(ladder);
    for (const surface of surfaces) if (!reached.has(surface) && from.some(spot => surface.spots.some(to => canJump(spot, to)))) reached.add(surface);
  }
  return surfaces.filter(surface => !reached.has(surface)).map(surface => {
    const own = ladders.filter(ladder => !climbed.has(ladder) && surface.spots.some(spot => Math.abs(spot.y - ladder.y) <= 4 && gap(spot, ladder) === 0));
    const where = surface.label + "（X=" + Math.round(surface.at.x) + "，Y=" + Math.round(surface.at.y) + "）";
    return where + (own.length ? "跳不上去；有掛梯子，但梯子底部太高，碰不到" : "跳不上去，也沒有掛梯子");
  });
}

// { ok, supply: [{ok,label,have,need,unit,party,text}], lines: [{ok,label,text}] }
export function checkStage(document = {}) {
  const config = document.stageConfig || {}, supply = checkSupply(document), blocked = unreachablePlatforms(document.layout);
  const four = (document.processingStations || []).filter(station => Number(station.minPartySize) === 4).length;
  const ordered = [...Object.values(config.goals || {}), ...Object.values(config.reserveGoals || {})].some(count);
  const lines = [
    { ok: four > 0, label: "四人加工台", text: four ? "已放 " + four + " 座" : "沒有放：再放一座加工台，勾選「只在四人時出現」" },
    { ok: !blocked.length, label: "平台", text: blocked.length ? blocked.join("\n") : "全部到得了" },
    ...(ordered ? [] : [{ ok: false, label: "菜單", text: "沒有任何目標" }])
  ];
  return { ok: [...supply, ...lines].every(line => line.ok), supply, lines };
}
