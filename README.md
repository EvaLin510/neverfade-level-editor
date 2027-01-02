# Neverfade Level Editor

Standalone HTML editor for the Neverfade camp and stage layouts.

## Open

https://evalin510.github.io/neverfade-level-editor/

The editor loads the imported production defaults from `data/default-world.json`. No build step is required.

## Imported production configuration

The initial dataset is sourced from the private game repository's current `data/balance.json` and `index.html`:

- Camp: existing terrain, ladders, bonfire, tent, and stage mirror positions.
- All 20 stages: `s1_1` through `s4_5`.
- Shared stage map: platforms, ladders, resource candidate positions, enemy patrol ranges, boss range, long table, and trash can.
- Per-stage data: name, time limit, objectives, resource counts, enemy definitions, processing station positions, and delivery box position.

Use the **載入既有配置** selector to switch between the camp and any stage. Each preset keeps its own working copy while you switch, so edits to one stage do not overwrite another stage's editor draft.

## Layout

- Blue = affects only the selected stage; orange = shared by every stage.
- Left panel: data shared by every stage only (dishes, monsters, gathering points, ingredients, backgrounds, music).
- Right panel: **放置** (stays open while you place several objects), **選取** and **菜單與設定** (this stage: menu, spawning, publish check, star thresholds, then looks and size; the camp shows only the last two).
- **全域資訊欄** and **關卡資訊欄** above the canvas fold the left and right panels: **−** means open, **＋** means folded. Between 761 and 1000px wide both start folded and only one opens at a time.
- Second row: panel toggles, undo/redo, **複製**, **鎖定**, **預覽**, **圖層** (layer visibility, names, grid, guide lines), zoom (tap the percentage to fit the width) and **全螢幕**.
- Keep labels short and add no standing instructions; the two rows must each fit about 770px, a phone held sideways. Explanations go in `title`. Hold Shift to lock the drag direction; Delete removes the selected object.
- Every collapsible section starts folded each time the editor opens; what you open stays open until you reload. A failed map in the publish check still opens by itself.
- Two rows above the canvas, both inside the part that goes fullscreen. First row: the stage picker, **操作** (copy/paste a stage, new draft, load everything from online, clear), **儲存**, **載入線上**, **發布本關** and **發布全部** (each map is checked before it is sent). There is no local import or export.

## Drafts, publishing and several people at once

Several people edit and publish different stages at the same time (team setup, 2027-01-02). A browser draft used to be a full copy with no note of which online version it came from, so publishing from it put old maps and shared settings back over newer ones (2027-01-02, 05:37 and 11:46). `src/online-sync.mjs` now treats a draft as edits on top of its **base**, the online version it started from:

- On entry, before publishing and after publishing, the newest online version is merged in. What only changed online is taken, what only changed here is kept, shared settings are compared item by item and field by field.
- The same map, or the same field of a shared item, changed on both sides is never decided silently: a dialog asks **線上** or **我的**. Drafts saved before bases existed are backed up (`…-backup-no-base`) and ask about every difference once.
- **發布本關** sends this map; **發布全部** sends only maps changed here. No other stage is ever sent, so a publish cannot stop halfway between people's stages. The last map asks for the Lab build in the same request.
- What was being sent is remembered until all of it is online. Reopening after an interruption lists what is left, and **發布全部** continues with it.
- The newest version comes from GitHub's API plus raw files of that commit, because Pages serves copies up to ten minutes old. Without a sign-in GitHub allows 60 API requests an hour per network: about three per publish, one per visit. When they run out the editor says when to try again and does not publish.
- After sending, every commit since the merge is checked. If someone else wrote the same file or other shared settings in between, both versions are merged and sent again, or asked about.
- A dish that any stage still serves cannot be deleted.
- Remaining gap: this runs in the browser, so two publishes within the same second or two are repaired afterwards, not prevented, and only if the tab stays open. Closing it needs the publishing service to accept the base commit and refuse a file that has changed since; its source is not in this repository.

## One source for shared settings

Shared settings used to live as a copy in all 20 stage files. On 2027-01-02 at 13:52 and 13:58 a tab still running the old editor wrote old copies over them, and one of those publishes stopped after 14 stages. Since then:

- `published/shared.json` (`revision`, `customContent`) is the only source the editor and the game importer trust. The copies in the stage files are kept equal to it for the production importer, which still reads them.
- The publishing service can only write map files, so a change travels inside one stage file, stamped `layout.sharedRevision` = revision + 1. A newer stamp counts at once; the **Settle shared settings** workflow (`scripts/settle-published.mjs`, GitHub Actions, free for a public repository) then moves it into `shared.json` and every stage file.
- A publish without a stamp comes from a tab opened before this version. Its shared settings are ignored and repaired. Its map is kept when it is new, and put back when it is one that had already been replaced.
- `data/editor-version.json` holds the oldest version that may publish. Raise `minimum` when the publishing rules change: older tabs then reload themselves, keeping the draft. Tabs from before `20270102e` do not know this check. It is `20270102l` since backgrounds carry the key look: older tabs would still save that per map.
- Drafts moved to the `neverfade-level-editor-v4` key, so an old tab cannot overwrite a new draft. If an old tab edited afterwards, the editor asks which draft to use.
- To change shared settings by hand, edit `shared.json` and raise its `revision`; the workflow updates the stages.

## Processing stations

Select a station and tick **只在四人時出現** in **選取** to show it only in four-player games. It is saved as `minPartySize: 4`; every stage needs at least one station without it.

## Monster counts

- **菜單與設定 → 怪物** shows and accepts the real number per wave for **two players**. The published file keeps the game's solo baseline; `enemyCountForParty` and `storedEnemyCountFromDuo` in `src/editor-core.mjs` convert between them. Do not put two-player numbers into published files directly.
- **Bosses scale by strength, never by number** (user decision, 2027-01-01). Every party size meets the authored number of bosses; the game raises their HP and attack. Normal and elite monsters still scale by number. The game repository's `docs/spec.md`, section 10, holds the multipliers.

## Publish check

`src/stage-check.mjs` makes one report, shown in **菜單與設定 → 發布檢查** and in the publish dialog. A stage that fails any line cannot be published; publishing everything sends nothing while one changed map fails (user decision, 2027-01-01). Maps that only receive shared definitions are not held back.

- **Resources**: what each ingredient needs for two to four players against what the map supplies. The limit (65% of the theoretical supply) comes from stage 1 with two and three players, the play-tested baseline kept in `tests/fixtures/stage-1-baseline.json`. Gathering (`份採集`) and monster drops (`份掉落`) are both counted in portions, and every source of an ingredient adds up; a gathering point gives (stage time + respawn) ÷ (5s + respawn) harvests. Each ingredient is one line: `標準` (normal menu), `加上備用` (normal and reserve menus together) and `現有`, for the party size that is worst off. Gathering must cover `加上備用`; drops must cover `標準`, and being short for the reserve dishes is a reminder only. An ingredient with no source is refused when the menu uses it, and only a reminder when reserve dishes alone do.
- **Four-player station**: at least one with **只在四人時出現**.
- **Platforms**: every one must be reachable from the player spawn by the game's 60px jump, its ladders or a moving platform.

Respawn multipliers and jump physics are copies of the game's; change them together with `config.partyScaling` in the game repository.

## Backgrounds

**菜單與設定 → 背景** chooses the picture behind the camp or the selected stage, and nothing else. It is saved as `layout.background` in the published map; an empty choice means the game default (forest in camp, plain night sky in a stage). Terrain and objects are unaffected.

Music and the look of the touch keys belong to the background, for every stage that uses it (user decision, 2027-01-02). **全部關卡共用 → 背景** sets both: **音樂**, with a button to listen first, and **操作鈕**, **暗背景版** (default) or **亮背景版** (labels and arrows outlined). They are kept as the shared list `customContent.backgrounds` `[{ id, name, music, controls }]` and are merged and published like dishes and monsters. Only backgrounds set differently from the default (`hearth`, dark) have an entry; `default` is the night sky of a stage without a picture. Maps published before this carried `layout.controls`; it is ignored and removed when settling.

**全部關卡共用 → 背景音樂** lists every tune. The 16 made for the game must not be removed. The editor plays them with the game's own code: `src/game-audio.mjs` is a generated copy of `sound-bank.js` and `music-score.js`. After either changes in the game repository run `node scripts/copy-game-audio.mjs <game repo>`; add `--check` to only compare.

**No human sound of any kind, in uploaded music too** (user decision, 2027-01-02): no singing, humming, choir, clapping or whistling. Nothing can check this automatically, so the upload dialog says it.

### Uploading

- Pictures: PNG, JPG or WebP, at least 1.6 times as wide as high (960×410 fits best). Small pixel art (up to 480px wide and 60 KB) is kept as it is; anything else is scaled and packed to at most 300 KB. Music: MP3 or M4A, at most 3 MB and 3 minutes, looped and turned to the loudness of the game's tunes.
- The limits stand in `src/media.mjs` and in the game's `scripts/media-files.mjs`; change both together.
- The publishing service can only write map files. A file therefore travels in pieces as `layout.upload` inside `s4_5`, one publish per piece, and the **Settle shared settings** workflow puts it together in `published/backgrounds/` or `published/music/`, adds it to that folder's `index.json` and takes the piece out of the map (`scripts/settle-uploads.mjs`). It takes about a minute. Files are judged by their bytes, not their name.
- Only uploaded files (`up_…`) can be deleted, and only when no stage or background uses them.
- This repository is public, so every uploaded file is too, and stays in its history after it is deleted.

To add pixel art by hand, put a PNG of about 160×68 to 320×136 and under 12 KB in `published/backgrounds/` and list it in `index.json` (`id` = file name, `name` = label). The game build imports the whole folder.

## Map object layers

Use the layer controls above the canvas to independently show or hide five object groups:

- **採集點**: resource gathering points.
- **怪物**: monster spawn markers and monster patrol / activity ranges. A range's 種類 menu lists only 隨機, 關閉 and the monsters switched on in this stage (user decision, 2027-01-02). Switching a monster off returns its ranges to 隨機 and loading an older map does the same (`settleMonsterRanges`); a monster that is off is never listed, not even marked as off.
- **土地**: fixed platforms, moving platforms, and ladders.
- **設施**: processing stations, delivery points, long tables, trash cans, bonfires, tents, and mirrors / stage entrances.
- **玩家出生點**: player spawn markers.

All layers are visible by default. **全顯示** and **全隱藏** quickly toggle every group. Hiding a layer affects canvas visibility only: objects remain in the map data, inspector state, save files, exports, and publishing payloads. Turn a layer back on to edit its objects.

## Editing

- Use **↶ 復原** or `Ctrl+Z` to undo the last editing operation; use **↷ 重做** or `Ctrl+Y` to restore an undone operation. History groups a full drag into one step and keeps up to 100 steps.
- Drag objects on the canvas or edit exact X/Y/width/height in the inspector.
- Hold `Shift` while dragging to constrain movement to horizontal or vertical; the dominant drag direction selects the axis. Release `Shift` to resume free movement.
- Enable **鎖定縮放比** to preserve the selected object's current width-to-height ratio when resizing either dimension. The setting is saved with the object.
- Ladder width is locked at 28 (user decision 2027-01-02): the inspector width field is disabled, new ladders are created 28 wide, loading a published map normalizes to 28 and publishing exports 28.
- Dragging a processing station, long table or delivery box shows translucent grey forbidden zones and a drop inside one is rejected (user decision 2027-01-02). Processing stations and long tables may not sit under the phone-landscape left/right control pads (lower corners, x<185 or x>1015 with y>200 in the 1200-wide view); a processing station also may not stand on a surface higher than 4x jump height (surface y<120), or its materials leave the top of the view. The delivery box only avoids the interact button itself (x 1082-1179, y 284-381), not the whole right pad. A processing station also keeps one player width (26) clear on both sides (user decision 2027-01-02): for a processing station the control pads grow by 26, the map edges keep 26, and every other facility (processing, long table, delivery, trash) is greyed out expanded by 26; dragging another facility greys out each processing station expanded the same way. Placing a new facility or typing X/Y into a zone is rejected the same way; publishing is not blocked.
- Use **一鍵貼地** to align the selected object's bottom edge with the nearest platform top beneath it that overlaps horizontally. It works with fixed and moving platforms; platform objects themselves are excluded.
- Edit stage time, objective counts, and resource counts in the configuration panel.
- Enemy definitions and processing stations can be edited as JSON.
- Add custom ingredients and dishes, with price, target quantity, reserve quantity, and per-dish recipes.
- Add fixed or moving platforms. Moving platforms support start/end coordinates, speed, dwell time, and ping-pong / loop / one-way preview.

## Production export limitations

Publishing builds a production patch for the camp or the selected stage:

- Camp exports `config.campLayout`: world width/height/grid, fixed platforms, ladders, bonfire, tent, mirror, and player spawn. It is isolated from all stage layouts.
- A stage exports its own `config.stageLayouts[stageId]`: fixed platforms, resource candidate positions, enemy patrol ranges, boss range, ladders, long table / trash props, delivery box, and player spawn.
- Stage objectives, resource counts, enemy definitions, time, and processing stations remain under `stages[stageId]`.

Runtime compatibility:

- Single-player and multiplayer now resolve the same stage layout by `stageId`.
- A stage-specific field overrides the matching field in `config.stageLayout`; unspecified fields inherit the legacy shared defaults. This preserves existing stages until their own maps are published.
- New stage maps must not be written back into the shared `config.stageLayout`.
- Moving-ground character carry-along, collision, jump behavior, and multiplayer synchronization are not implemented in the production runtime. The editor can preview the platform path, but production export is blocked while moving platforms are present.

The production patch is a config fragment. Review its warnings and merge only the intended keys into `data/balance.json`.

## GitHub Pages

Public editor repository: https://github.com/EvaLin510/neverfade-level-editor

The site deploys from `main` through GitHub Actions. The private Neverfade game repository remains separate and is not published by this editor repository.


## Global catalog vs per-stage settings

The left panel is the global catalog shared by every stage: ingredient definitions, node types (with outputs), monster types including drop rates, and dish definitions (recipe composition, price, weight, and smoke). Saving/publishing applies it to all stages: every published stage document carries the catalog as `stageConfig.customContent`, the game importer applies its drop rates and dish definitions to single-player and multiplayer, and reopening the editor restores the catalog from the published stages (a local draft still wins). The right panel is per-stage only: layout objects, spawn quotas, objectives, menu target/reserve counts, and timing for the selected stage; a stage only chooses how many of each dish appear and how many are reserve, and editing those never changes the global catalog. If published stages ever carry conflicting catalogs, the editor warns and the game importer stops instead of silently picking a stale rate; republish all to unify.

## Published map data

The public `published/` directory contains only production map configuration consumed by the private game's build:
- `published/manifest.json` is the allow-listed map manifest.
- `published/camp.json` is the published camp layout.

The private game's CI checks out this public repository read-only, validates the manifest, camp schema, and every allow-listed stage JSON, then imports them into `data/balance.json` and embedded `DEFAULT_DATA` before tests/build. Stage JSON can now be published individually for any existing stage and updates only `config.stageLayouts[stageId]` and that stage's `processingStations`. Unlisted stages continue using the legacy shared layout. The CI artifact includes `published-map-version.json`, which records the exact public repository commit and imported stage map paths.


The editor publishes maps directly through a dedicated Cloudflare Worker. Enter the publisher password above the canvas and press **發布本關**, or **發布全部** to send the camp and every stage. The Worker validates the map type and ID, writes the map JSON to the correct path, then updates `published/manifest.json`. No local download or manual upload is involved. The publisher password is held only in the current page session and is never saved to browser storage.

The GitHub fine-grained token and publisher password are stored as Cloudflare Worker Secrets; neither is embedded in the public editor. The GitHub token should be restricted to this repository with **Contents: Read and write**. The Worker accepts requests only from the published GitHub Pages origin and only writes the supported map paths. Configure these Worker Secrets before publishing:
- `GITHUB_TOKEN`: fine-grained token with Contents read/write access to this repository.
- `PUBLISH_PASSWORD`: a strong password chosen by the repository owner and entered in the editor when publishing.

Worker endpoint: `https://neverfade-map-publisher.eva5107911.workers.dev`.

Both GitHub Actions CI and the private game's Cloudflare Workers Builds Lab build (feat branch trigger only; merging the game main does not deploy) fetch the latest public commit read-only and run the validated map importer before building. Cloudflare deploys only after the build command succeeds; the currently deployed Worker remains unchanged until that happens.

The `maps.stages` allow-list currently lists all 20 stages (s1_1–s4_5), each published as an independent file; their resource spots default to `__random__` (random per stage node counts) unless a spot is explicitly assigned a resource type in the editor. Single-player and multiplayer now resolve isolated layouts by stage ID, and the private importer supports validated stage JSON. The editor keeps each stage's working menu, ingredient list, objectives, and map objects isolated when switching presets. Newly opened delivery stages initialize menu targets from that stage's existing delivery objectives; non-delivery stages do not inherit the default food menu. Add a stage file under `published/stages/` and its exact path to the manifest only after that stage's layout has been reviewed.


## Automatic land attachment rule

All placed objects except land itself (platform and movingPlatform) must sit on a valid land surface. This includes facilities, resource points, monsters and their spawn/patrol areas, player spawn points, ladders, camp props, and other non-land objects.

- New objects snap to the nearest supporting land surface beneath their horizontal center.
- Dragging or changing an object's coordinates keeps it attached to a supporting surface; lifting it above a platform automatically moves it onto that platform.
- Existing maps and imported JSON are normalized when loaded.
- If no land surface supports an object, placement is rejected. Imported unsupported objects are flagged for correction and must not be treated as valid production placement.
- Land objects remain freely placeable and are the only objects exempt from this rule.


## Current game resource and menu catalog

The editor loads `data/game-content.json`, generated from the game's `data/balance.json` by `scripts/generate-game-content.mjs` (source commit recorded inside the file; regenerate and `--check` after balance changes). The catalog includes all seven current material items, their source category, the three deliverable food recipes, processing time, carry weight, and delivery value. Food recipes use the runtime material requirements (herb, berry, and meat); legacy placeholder recipes such as a dish requiring one unit of itself are migrated when old browser drafts are opened. The stage metadata shows localized names for resource-node counts, while resource spots are authored placements: explicitly typed spots always spawn, `__random__` spots fill the stage `nodes` quota, `__disabled__` spots never spawn, and the game never invents spots beyond those authored. The stage metadata panel shows quota total vs enabled spots and warns when quota exceeds spots or typed spots exceed quota.

## Duplicate an entire stage

Select a stage and choose **複製整個關卡**. The editor creates an independent draft with a new `copy_N` ID and copies the full map, stage configuration, collection-point placements, facilities, ingredients, and menu recipes. Editing the copy does not mutate the source stage. Camp layout cannot be duplicated as a stage.


## Object duplication and jump-height guides

Select any map object and use **複製選取零件** in the canvas toolbar, the inspector's **複製** action, or `Ctrl+D`. The duplicate receives a new object ID and independent deep-copied properties; moving platforms also retain their path with both endpoints offset. Unsupported placements for non-platform objects are rejected rather than leaving them floating.

The canvas shows five horizontal jump-height reference guides at 0.5x, 1x, 1.5x, 2x, and 2.5x. The default reference height is 72 px, matching `PLAYER_JUMP_HEIGHT` in the current game runtime. Fixed and moving platforms snap to a guide when their top edge is within 10 px. The reference height is editable and the guides can be hidden; these are editor-only layout aids and do not modify game physics.
