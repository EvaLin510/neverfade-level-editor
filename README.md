# Neverfade Level Editor

Standalone single-file HTML level-planning tool.

## Run

Open `index.html` in a modern desktop browser (Chrome or Brave). No build step or server is required.

## v0.2 features

- Drag-and-drop level objects and equipment placement
- Map dimensions and precise object position/size editing
- Equipment count summary
- Custom ingredient library
- Custom dishes with price, target quantity, reserve quantity, and per-dish ingredient recipe
- Automatic ingredient demand totals based on target + reserve servings
- Moving-ground objects with start/end coordinates, speed, endpoint dwell time, and ping-pong / loop / one-way preview modes
- JSON import/export and browser-local draft saving

## Moving ground integration note

A moving platform is exported as a ground/support-surface object with a path definition. The editor preview animates the platform itself. Character carry-along behavior, collision resolution, jump behavior, and multiplayer synchronization are **not implemented by this standalone editor**; they must be integrated into Neverfade's shared movement and physics systems and validated in-game.

## Data compatibility

The exported JSON is the editor's v2 planning schema. It is not yet guaranteed to match the live game's production level schema; an explicit adapter/migration is required before using it to drive production stages.


## v0.3 production config adapter

The editor now has a separate **Export production config fragment** action. It converts only the currently verified production fields:

- Fixed platforms -> `config.stageLayout.platforms`
- Resource markers -> `config.stageLayout.nodeSpots`
- Processing stations -> `stages[stageId].processingStations`
- Long tables / trash cans -> `config.stageLayout.props`

The adapter intentionally blocks production-fragment export whenever a moving platform exists. Current runtime support surfaces are static geometry; the multiplayer and single-player runtime do not yet implement moving-ground carry-along, collision, or synchronization.

The exported patch includes `warnings`, `ignoredObjects`, and `mergeStrategy: deep-merge-only-listed-keys`. When applying it, merge only the listed keys; preserve existing `config.stageLayout.enemyRanges`, `bossRange`, and other fields. The selected `stageId` must already exist in `stages`; this patch does not create goals, recipes, enemy definitions/counts, or resource quantities. Ladder, delivery, monster spawn, player spawn, and bonfire markers are not silently mapped because their production configuration is handled elsewhere or requires additional runtime/schema work.

**Important scope limitation:** the current production runtime reads `config.stageLayout` as a shared global layout for solo and multiplayer. Applying the exported platform / resource / prop arrays changes that shared layout, not only the selected `stageId`. Review the patch before merging it into `data/balance.json`. Resource marker positions are candidates; actual node counts remain controlled by `stages[stageId].nodes`.


## GitHub Pages

Public site: https://evalin510.github.io/neverfade-level-editor/

The site is deployed from the `main` branch by GitHub Actions whenever files are pushed. The editor is a standalone HTML file and does not include the private Neverfade game repository.
