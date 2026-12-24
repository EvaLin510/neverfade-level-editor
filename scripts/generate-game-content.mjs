// Regenerate data/game-content.json from the game's data/balance.json.
// Usage: node scripts/generate-game-content.mjs <path-to-balance.json> <source-commit-sha> [--check]
// Editor-only presentation fields (color/glyph/source/rankName/size) are
// preserved by id; every gameplay value comes from balance.json so the
// catalog cannot silently drift from the game. --check exits 1 on drift.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [balancePath, sourceCommit, flag] = process.argv.slice(2);
if (!balancePath || !/^[0-9a-f]{40}$/i.test(sourceCommit || "")) {
  console.error("Usage: node scripts/generate-game-content.mjs <balance.json> <40-char source commit> [--check]");
  process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalogPath = path.join(root, "data", "game-content.json");
const balance = JSON.parse(fs.readFileSync(balancePath, "utf8"));
const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));

const byId = list => new Map((list || []).map(entry => [entry.id, entry]));
const oldIngredients = byId(catalog.ingredients);
const oldDishes = byId(catalog.dishes);
const oldMonsters = byId(catalog.monsters);
const ingredientName = id => balance.items?.[id]?.name || id;

const ingredients = Object.entries(balance.items || {})
  .filter(([, item]) => item.type === "mat")
  .map(([id, item]) => ({
    id, name: item.name, type: item.type, tier: item.tier,
    stack: oldIngredients.get(id)?.stack ?? 100,
    deliveryValue: item.deliveryValue ?? 0,
    source: oldIngredients.get(id)?.source || "採集點",
    color: oldIngredients.get(id)?.color || "#888888",
    glyph: oldIngredients.get(id)?.glyph || String(item.name || id).charAt(0)
  }))
  .sort((a, b) => (oldIngredients.has(a.id) ? [...oldIngredients.keys()].indexOf(a.id) : 99) - (oldIngredients.has(b.id) ? [...oldIngredients.keys()].indexOf(b.id) : 99));

const dishes = Object.entries(balance.items || {})
  .filter(([, item]) => item.type === "food" && (item.deliveryValue ?? 0) > 0)
  .map(([id, item]) => ({
    ...(oldDishes.get(id) || {}),
    id, name: item.name, deliveryValue: item.deliveryValue ?? 0,
    ...(item.recipe ? { recipe: Array.isArray(item.recipe) ? item.recipe : Object.entries(item.recipe).map(([ingredient, qty]) => ({ ingredient, name: ingredientName(ingredient), qty })) } : {}),
    ...(item.weight != null ? { weight: item.weight } : {}),
    ...(item.processingSec != null ? { processingSec: item.processingSec } : {})
  }));

const monsters = Object.entries(balance.monsters || {}).map(([id, monster]) => ({
  id,
  name: oldMonsters.get(id)?.name || id,
  tier: monster.tier, rank: monster.rank,
  rankName: oldMonsters.get(id)?.rankName || monster.rank,
  hp: monster.hp, atk: monster.atk, def: monster.def, speed: monster.speed, exp: monster.exp,
  meatYield: monster.meatYield ?? 0,
  drops: (monster.drops || []).map(drop => ({ item: drop.item, itemName: ingredientName(drop.item), rate: drop.rate })),
  color: oldMonsters.get(id)?.color || "#bd665e",
  size: oldMonsters.get(id)?.size || 32
}));

const nodeTypes = (catalog.collection?.nodeTypes || []).map(node => {
  const item = balance.items?.[node.id];
  return node; // node type names are editor presentation, keep as authored
});

const next = {
  ...catalog,
  source: { repository: "EvaLin510/wilderness-survival-2d", file: "data/balance.json", commit: sourceCommit.toLowerCase(), importedAt: new Date().toISOString().slice(0, 10) },
  ingredients, dishes,
  collection: { ...(catalog.collection || {}), nodeTypes },
  monsters
};
const rendered = JSON.stringify(next, null, 2) + "\n";
if (flag === "--check") {
  const current = fs.readFileSync(catalogPath, "utf8");
  const stripVolatile = text => { const data = JSON.parse(text); delete data.source.importedAt; return JSON.stringify(data); };
  if (stripVolatile(current) !== stripVolatile(rendered)) {
    console.error("game-content.json drifts from balance.json; regenerate with scripts/generate-game-content.mjs");
    process.exit(1);
  }
  console.log("game-content.json matches balance.json at " + sourceCommit);
} else {
  fs.writeFileSync(catalogPath, rendered);
  console.log("Wrote data/game-content.json from balance at " + sourceCommit);
}
