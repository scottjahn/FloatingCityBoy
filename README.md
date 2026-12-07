# FloatingCityBoy

A 3D boat-building survival game built with Three.js, a sibling of [CityBoy](https://github.com/scottjahn/CityBoy). Build a boat out of blocks in a dry dock, then launch it into a gauntlet of ever-worse disasters and see how long it stays afloat. You can install it as an app on a phone or desktop, and it plays offline (PWA).

**Play:** https://scottjahn.github.io/FloatingCityBoy/

## The dry dock
Tap the floor or the face of a block to add the selected material. **Mirror** builds both sides at once. **Paint** swaps the material of a block, **Erase** removes it (right-click also removes on desktop).

The stats panel tells you before launch whether the boat floats:
- the **blue plane** shows where the water will sit, and turns red if the boat would sink;
- the **red dot** is the centre of weight;
- **Stability** compares the centre of weight with the hull's shape (Stable, Wobbly or Will capsize).

| Material | Notes |
|---|---|
| Wood, Balsa, Foam | Light and buoyant; they burn and break easily |
| Air tank | Very buoyant and tough, but floods once holed |
| Steel, Concrete | Armour; heavy |
| Lead ballast | Very heavy; put it low to stop rolling over |
| Rubber | Soaks up part of every hit on its neighbours |
| Sail | Catches the wind |
| Bilge pump | Drains flooded tanks within 3 blocks |
| Lightning rod | Draws strikes within 9 blocks and grounds them |
| Flak turret | Shoots down meteors and torpedoes, and fights off tentacles |

A budget of $12,000 (up to 1600 blocks in a 17 × 12 × 31 build area) is on by default (turn it off under ⋯). Starter designs: Raft, Tugboat, Iron Turtle, and Icebreaker (built to shrug off icebergs: small and light so the berg shoves it aside, with a steel skirt and rubber walls around air tanks).

**Save / Load** keeps any number of boats on the device (in local storage), with each boat's best time. **⋯ → Share boat code** gives a short text code that **Load → Import** turns back into the boat on another device.

## The sea trial
Disasters come one after another with a short calm between them: choppy seas, squall, rogue waves, lightning storm, meteor shower, iceberg, kraken, torpedoes, whirlpool and tsunami. After the tsunami the list repeats, harder each round. Blocks that lose their connection to the hull fall off, holed air tanks fill with water, and a capsized boat floods. The boat has sunk once nothing is left above the water for a few seconds; your time afloat is the score.

**Controls:** drag to turn the camera, pinch or wheel to zoom, two-finger drag or right-drag to pan. ⏸ / `Space` pauses, `1×` / `F` changes speed, ✕ / `Esc` returns to the dry dock.

**Desktop keys in the dry dock:** `1`–`=` materials, `B` build, `P` paint, `E` erase, `M` mirror, `Ctrl+Z` / `Ctrl+Y` undo and redo, `Enter` launch.

## Run locally
```
python -m http.server 8139
```
then open http://localhost:8139. Add `?sw` to test the service worker, `?q=low` to force low graphics.

GitHub Pages deploys the site from `.github/workflows/pages.yml` on every push to `main`. Bump `VERSION` in `sw.js` whenever the game changes, and add any new file to its `FILES` list (see `CLAUDE.md`). CI also stamps `VERSION` with the commit SHA. To regenerate the icons, run `python tools/make_icons.py`.
