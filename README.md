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


## Published map data

The public `published/` directory contains only production map configuration consumed by the private game's build:
- `published/manifest.json` is the allow-listed map manifest.
- `published/camp.json` is the published camp layout.

The private game's CI checks out this public repository read-only, validates the manifest, camp schema, and every allow-listed stage JSON, then imports them into `data/balance.json` and embedded `DEFAULT_DATA` before tests/build. Stage JSON can now be published individually for any existing stage and updates only `config.stageLayouts[stageId]` and that stage's `processingStations`. Unlisted stages continue using the legacy shared layout. The CI artifact includes `published-map-version.json`, which records the exact public repository commit and imported stage map paths.

The editor does not use a GitHub token and cannot write to any repository. Use the two export actions in **資料管理**:

1. Select **匯出發布地圖 JSON**. The editor validates the production map and downloads the exact map document. Camp maps target `published/camp.json`; stage maps target `published/stages/<stageId>.json`.
2. Select **匯出更新後的 manifest.json**. The editor reads the current public manifest, adds the selected map to its allow-list, and downloads the updated manifest.
3. Open the public repository on GitHub and upload/replace both files at the exact paths above. For a stage map, create `published/stages/` if it does not exist.
4. Wait for the GitHub Pages deployment to finish. The map is now publicly available to the private game's read-only build process.

Publishing is a two-file manual upload because the public editor intentionally has no repository write credential. The editor itself never receives a token and never calls GitHub's write API.

Both GitHub Actions CI and the private game's Cloudflare Workers Builds production build fetch the latest public commit read-only and run the validated map importer before building. Cloudflare deploys only after the production build command succeeds; the currently deployed Worker remains unchanged until that happens.

The `maps.stages` allow-list is currently empty. Single-player and multiplayer now resolve isolated layouts by stage ID, and the private importer supports validated stage JSON. Add a stage file under `published/stages/` and its exact path to the manifest only after that stage's layout has been reviewed.
