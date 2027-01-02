// node scripts/copy-game-audio.mjs <game repo> [--check]
// The editor plays the game's own tunes with the game's own code: src/game-audio.mjs is a copy
// of its sound-bank.js and music-score.js. Run it after either changes there.
import fs from "node:fs";
import path from "node:path";
const [game, check] = process.argv.slice(2), target = new URL("../src/game-audio.mjs", import.meta.url);
const read = name => fs.readFileSync(path.join(game, "src/client", name + ".js"), "utf8").trim();
const text = "// Copied from the game repository by scripts/copy-game-audio.mjs. Do not edit here.\nconst DATA = { config: {} };\n" + read("sound-bank") + "\n" + read("music-score") + "\nexport { SoundBank, MusicScore };\n";
if (check !== "--check") fs.writeFileSync(target, text);
else if (fs.readFileSync(target, "utf8") !== text) { console.error("src/game-audio.mjs is out of date"); process.exit(1); }
