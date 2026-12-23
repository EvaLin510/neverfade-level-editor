import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  createStageMenuFromGoals,
  analyzeIngredientAvailability,
  mergeMenuTargetsIntoGoals,
  calculateDeliveryStarThresholds,
  buildDeliveryMenuConfig,
  getDishRuntimeItemId,
  snapObjectToLand,
  normalizeObjectsToLand,
  duplicateStagePreset,
  DEFAULT_INGREDIENTS,
  DEFAULT_DISHES,
  DEFAULT_PLAYER_JUMP_HEIGHT,
  JUMP_GUIDE_STEP_MULTIPLIER,
  getJumpGuideBaseY,
  getJumpGuideLines,
  snapYToJumpGuide,
  createZipArchive
} from "../src/editor-core.mjs";

function readJson(url) {
  const raw = fs.readFileSync(url, "utf8");
  return JSON.parse(raw.replace(/(?:\\n)+\\s*$/u, "").trim());
}

test("published JSON reader accepts a trailing literal newline marker", () => {
  assert.deepEqual(JSON.parse('{"ok":true}\\n'.replace(/(?:\\n)+\\s*$/u, "").trim()), {ok:true});
});
