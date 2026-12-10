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

## Editing

- Use **↶ 復原** or `Ctrl+Z` to undo the last editing operation; use **↷ 重做** or `Ctrl+Y` to restore an undone operation. History groups a full drag into one step and keeps up to 100 steps.
- Drag objects on the canvas or edit exact X/Y/width/height in the inspector.
- Hold `Shift` while dragging to constrain movement to horizontal or vertical; the dominant drag direction selects the axis. Release `Shift` to resume free movement.\n- Enable **鎖定縮放比** to preserve the selected object's current width-to-height ratio when resizing either dimension. The setting is saved with the object.\n- Use **一鍵貼地** to align the selected object's bottom edge with the nearest platform top beneath it that overlaps horizontally. It works with fixed and moving platforms; platform objects themselves are excluded.
- Edit stage time, objective counts, and resource counts in the configuration panel.
- Enemy definitions and processing stations can be edited as JSON.
- Add custom ingredients and dishes, with price, target quantity, reserve quantity, and per-dish recipes.
- Add fixed or moving platforms. Moving platforms support start/end coordinates, speed, dwell time, and ping-pong / loop / one-way preview.
- Export JSON to preserve the full editor workspace, including every preset's edits.

## Production export limitations

The **匯出正式設定片段** action supports both camp and stage production patches:

- Camp exports `config.campLayout`: world width/height/grid, fixed platforms, ladders, bonfire, tent, mirror, and player spawn. The game runtime uses this layout only in the lobby; it does not modify `config.stageLayout`.
- A stage exports its editable goals, resources, enemies, time, processing stations, plus the shared stage layout patch.

Important runtime constraints:

- The current game reads `config.stageLayout` as a shared global layout for solo and multiplayer. Applying platform, resource, enemy-range, prop, or delivery-box changes affects every stage using that shared layout.
- Per-stage editor layouts are kept separately in editor JSON. The production runtime does not yet support isolated per-stage geometry.
- Stage ladder positions are still derived from the runtime's `PLATFORM_LADDER_LINKS`; camp ladders are exported through `config.campLayout.ladders` and are read directly by the lobby runtime.
- Moving-ground character carry-along, collision, jump behavior, and multiplayer synchronization are not implemented in the production runtime. The editor can preview the platform path, but production export is blocked while moving platforms are present.
- Camp production export is supported through `config.campLayout`; the game reads camp geometry and object positions while in the lobby.

Review the exported warnings and merge only the intended keys into `data/balance.json`.

## GitHub Pages

Public editor repository: https://github.com/EvaLin510/neverfade-level-editor

The site deploys from `main` through GitHub Actions. The private Neverfade game repository remains separate and is not published by this editor repository.


## Published map data

The public `published/` directory contains only production map configuration consumed by the private game's build:
- `published/manifest.json` is the allow-listed map manifest.
- `published/camp.json` is the published camp layout.

The private game's CI checks out this public repository read-only, validates the manifest and camp schema, and imports the camp layout into both `data/balance.json` and embedded `DEFAULT_DATA` before tests/build. The CI artifact includes `published-map-version.json`, which records the exact public repository commit used.

The editor's current formal-export action still downloads a config patch. It does not authenticate or commit changes to GitHub yet. To publish an edited camp layout today, the validated `published/camp.json` must be updated in this repository. Do not put a GitHub token in the public editor source or browser localStorage.

Stage maps are intentionally not in the manifest yet. The production runtime still uses one shared `config.stageLayout`; per-stage map publishing will be enabled only after single-player and multiplayer both resolve isolated layouts by stage ID.
