import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  buildDeliveryMenuConfig,
  createStageMenuFromGoals,
  findDishPriceConflicts,
  formatDishPriceConflicts,
  getDishRuntimeItemId,
  mergeMenuTargetsIntoGoals,
  unifyDishPrices
} from "../src/editor-core.mjs";

// Custom dish contract (user decision 2026-12-30): 宮保雞丁 is a global
// custom dish (id dish_x, price 20, recipe 獸肉2+草藥1) and an independent
// runtime item coexisting with 烤雞 (stewed_chicken, 25). Runtime item id =
// dish id; only id-less legacy dishes map by exact built-in name.
const kungPao = (overrides = {}) => ({
  id: "dish_x", name: "宮保雞丁", price: 20, target: 2, reserve: 0,
  recipe: [{ ingredient: "獸肉", qty: 2 }, { ingredient: "草藥", qty: 1 }],
  ...overrides
});
const roastChicken = (overrides = {}) => ({
  id: "stewed_chicken", name: "烤雞", price: 25, target: 4, reserve: 1,
  recipe: [{ ingredient: "草藥", qty: 1 }, { ingredient: "果實", qty: 1 }, { ingredient: "獸肉", qty: 2 }],
  ...overrides
});

test("runtime item id is the dish id; id-less legacy dishes map by exact built-in name only", () => {
  assert.equal(getDishRuntimeItemId(kungPao()), "dish_x");
  assert.equal(getDishRuntimeItemId(kungPao({ name: "改名後的雞" })), "dish_x",
    "renaming a custom dish does not change its id");
  assert.equal(getDishRuntimeItemId({ id: "stewed_chicken", name: "燉雞" }), "stewed_chicken");
  assert.equal(getDishRuntimeItemId({ name: "烤雞" }), "stewed_chicken");
  assert.equal(getDishRuntimeItemId({ name: "烤豬" }), "roast_pork");
  assert.equal(getDishRuntimeItemId({ name: "烤牛" }), "roast_beef");
  // No substring classification and no recipe classification.
  assert.equal(getDishRuntimeItemId({ name: "宮保雞丁" }), null);
  assert.equal(getDishRuntimeItemId({ name: "烤雞腿" }), null);
  assert.equal(getDishRuntimeItemId({ name: "Roast chicken", recipe: [{ ingredient: "烤雞", qty: 1 }] }), null);
  assert.equal(getDishRuntimeItemId({ name: "神秘料理", recipe: [{ ingredient: "雞肉", qty: 1 }] }), null);
});

test("宮保雞丁 20 and 烤雞 25 coexist in one stage without a price conflict", () => {
  const dishes = [roastChicken(), kungPao({ reserve: 3 })];
  assert.deepEqual(findDishPriceConflicts([{ stageId: "s1_1", dishes }]), []);
  const config = buildDeliveryMenuConfig(dishes, "s1_1");
  assert.deepEqual(config.deliveryValues, { stewed_chicken: 25, dish_x: 20 });
  assert.deepEqual(config.menuGoals, { stewed_chicken: 4, dish_x: 2 });
  assert.deepEqual(config.reserveGoals, { stewed_chicken: 1, dish_x: 3 });
  assert.deepEqual(
    mergeMenuTargetsIntoGoals({ killElite: 1, herb: 3 }, dishes),
    { killElite: 1, herb: 3, stewed_chicken: 4, dish_x: 2 });
});

test("same dish id with different prices still conflicts and lists every entry", () => {
  const menus = [
    { stageId: "s1_1", dishes: [roastChicken(), kungPao()] },
    { stageId: "s1_2", dishes: [roastChicken({ target: 2, reserve: 0 }), kungPao({ price: 22, target: 1 })] }
  ];
  const conflicts = findDishPriceConflicts(menus);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].runtimeId, "dish_x");
  assert.deepEqual(conflicts[0].entries.map(e => [e.stageId, e.name, e.price]),
    [["s1_1", "宮保雞丁", 20], ["s1_2", "宮保雞丁", 22]]);
  const text = formatDishPriceConflicts(conflicts);
  assert.match(text, /s1_1 宮保雞丁：20/);
  assert.match(text, /s1_2 宮保雞丁：22/);
  assert.throws(
    () => buildDeliveryMenuConfig([kungPao(), kungPao({ price: 22 })], "s1_1"),
    err => /同一遊戲品項（dish_x）售價不一致/.test(err.message)
      && /宮保雞丁：20/.test(err.message) && /宮保雞丁：22/.test(err.message));
});

test("one-click unify syncs only the same dish id, never the other dish", () => {
  const globalDishes = [
    { id: "stewed_chicken", name: "烤雞", deliveryValue: 25 },
    { id: "dish_x", name: "宮保雞丁", deliveryValue: 20 }
  ];
  const menus = [
    { stageId: "s1_1", dishes: [roastChicken(), kungPao()] },
    { stageId: "s1_2", dishes: [roastChicken({ target: 2 }), kungPao({ price: 22, target: 1 })] }
  ];
  const changed = unifyDishPrices(globalDishes, menus, "dish_x");
  assert.deepEqual(changed.map(c => [c.where, c.name, c.from, c.to]),
    [["s1_2", "宮保雞丁", 22, 20]]);
  assert.equal(globalDishes[0].deliveryValue, 25, "烤雞 global price untouched");
  assert.equal(menus[0].dishes[0].price, 25, "烤雞 stage price untouched");
  assert.equal(menus[1].dishes[1].price, 20);
  assert.equal(findDishPriceConflicts(menus).length, 0);
  assert.deepEqual(buildDeliveryMenuConfig(menus[0].dishes, "s1_1").deliveryValues,
    { stewed_chicken: 25, dish_x: 20 });
});

test("createStageMenuFromGoals covers custom template dishes by id", () => {
  const templates = [roastChicken({ target: 0, reserve: 0 }), kungPao({ target: 0, reserve: 0 })];
  const menu = createStageMenuFromGoals(
    { stewed_chicken: 4, dish_x: 2, killElite: 1 }, templates, { dish_x: 3 });
  assert.deepEqual(menu.map(d => [getDishRuntimeItemId(d), d.name, d.price, d.target, d.reserve]),
    [["stewed_chicken", "烤雞", 25, 4, 0], ["dish_x", "宮保雞丁", 20, 2, 3]]);
  // Reserve-only custom dish is restored too.
  const reserveOnly = createStageMenuFromGoals({}, templates, { dish_x: 2 });
  assert.deepEqual(reserveOnly.map(d => [d.id, d.target, d.reserve]), [["dish_x", 0, 2]]);
});

test("mergeMenuTargetsIntoGoals clears stale dish goals and keeps non-dish goals", () => {
  const result = mergeMenuTargetsIntoGoals(
    { dish_x: 9, dish_removed: 7, stewed_chicken: 9, roast_pork: 5, killElite: 1, herb: 3 },
    [roastChicken(), kungPao({ target: 0, reserve: 2 })]);
  assert.deepEqual(result, { killElite: 1, herb: 3, stewed_chicken: 4 },
    "old custom/built-in dish goals do not accumulate or linger at zero");
});

test("index publishes custom dishes through the same path as built-in dishes", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /runtimeDishes|customDishes/,
    "no runtime/custom split in the publish path");
  assert.match(html, /buildDeliveryMenuConfig\(dishes,stageId\)/);
  assert.doesNotMatch(html, /不會自動變成可接單成品/);
  // migratePresetCatalog retains target/reserve matched by dish id.
  assert.match(html, /const id=resolveDishRuntimeItemId\(old\)/);
  assert.match(html, /next\.find\(d=>resolveDishRuntimeItemId\(d\)===id\)/);
  // A global dish missing from the stage menu is appended at 0/0 so its
  // counts can be selected in every stage.
  assert.match(html, /if\(id&&!dishes\.some\(x=>resolveDishRuntimeItemId\(x\)===id\)\)dishes\.push\(/);
  // New global dishes get a dish_ id once; renaming never rewrites it.
  assert.match(html, /\$\('addDish'\)\.onclick=\(\)=>\{let id='dish_'/);
  assert.match(html, /findDishPriceConflicts/);
  assert.match(html, /unifyDishPrices\(globalDishCatalog\(\),menus,canonical\.id/);
  assert.match(html, /一鍵統一/);
});
