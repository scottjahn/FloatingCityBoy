# FloatingCityBoy — notes for Claude

## Always bump the service-worker version
The game is an offline-capable PWA. Players keep whatever `sw.js` cached until its `VERSION` changes.

- **Every time you change any game file** (`index.html`, `manifest.webmanifest`, anything in `js/` or `icons/`), bump `const VERSION` in `sw.js`. Use the next number: `'v1'` → `'v2'`.
- **When you add a new file** the game loads, also add it to `FILES` in `sw.js`, so it works offline.
- CI (`.github/workflows/pages.yml`) also stamps `VERSION` with the commit SHA on deploy. Bump it by hand anyway, so local `?sw` testing behaves the same way.
- When a new service worker takes over, `index.html` reloads the page once (it waits until the player leaves a sea trial).

## Layout
- Plain classic scripts that share one global scope. `index.html` loads them in this order: core, blocks, storage, fx, builder, physics, disasters, sim, ui, main.
  - Top-level code may only use names from earlier files.
  - Code inside functions can call anything.
  - Every top-level `const` is global, so names must be unique across files.
- Three.js r160 is vendored in `js/vendor/`. There is no build step.
- When adding a new script, update all three of these:
  - the list in `index.html`
  - `FILES` in `sw.js`
  - the README

## How it works
- `core.js`: renderer, sky, weather (`ENV`), and the ocean. `waveH(x, z)` in JS and `wh()` in the water shader must stay identical, so boats ride the waves you see. `waterCurrent()` gives the water's push (rogue waves, whirlpool).
- `blocks.js`: `MATS` (density relative to water, `vol` = share of the cell that displaces water, `hp`, `cost`, flags such as `floods`, `pump`, `rod`, `turret`, `absorb`, `burns`, `wind`), `BoatMesh` (one InstancedMesh per material), `boatStats()` (waterline, metacentric-height stability check) and the starter designs.
- `physics.js`: `Body`, a single rigid body made of blocks; buoyancy, drag and wind are applied per block.
- `sim.js`: the sea trial loop (fixed 1/120 s substeps), damage, fire, flooding, pumps, turrets, the disaster schedule and the sinking check.
- `disasters.js`: `DISASTERS` (in order; the list repeats with a higher level) and the entities they spawn.
- Saved boats live in `localStorage` (`floatingcityboy.boats.v1`); the boat being edited autosaves to `floatingcityboy.draft.v1`.

## Testing locally
- On localhost, script URLs get a `?t=` cache-buster, and the service worker is skipped unless the URL has `?sw`.
- `?q=low` / `?q=high` forces a graphics tier.
- The sim can be run headless from the console: `launch(); while (!Sim.over) Sim.update(1/30);` then read `Sim.t`, `Sim.idx`, `Sim.lost`.
