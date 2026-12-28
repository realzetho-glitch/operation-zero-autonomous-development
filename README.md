# OPERATION ZERO

A stylized, fully playable 3D wave-defense shooter built with **Three.js**, **Vite** and vanilla ES modules. Hold Zero Station against five escalating waves of hostiles, from raiders to the boss **Warden Zero**, in first or third person on desktop and Android tablets.

Everything you see and hear is generated at runtime: characters, weapons, the island outpost, effects, textures, music and sound effects. No external 3D models or audio files are shipped.

![Menu](docs/menu.png)
![Gameplay](docs/gameplay-fps.png)

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production bundle in dist/
npm run preview    # serve the production build on :4173
```

Open the URL, pick a difficulty, press **DEPLOY NOW** and play. On a tablet, rotate to landscape; the touch layer activates automatically (or force it with `?touch=1`, or change it under Settings → Touch controls).

Optional URL parameters: `?quality=low|medium|high`, `?difficulty=recruit|soldier|elite`, `?touch=1|0`.

## Controls

### PC

| Input | Action |
| --- | --- |
| `W A S D` / arrows | Move |
| Mouse | Aim (click the game to capture the pointer) |
| Left mouse | Fire (hold for automatic weapons) |
| Right mouse | Aim down sights |
| `Shift` | Sprint |
| `Space` | Jump |
| `R` | Reload |
| `1` `2` `3` / `Q` (next) / `E` (previous) / mouse wheel | Switch weapon |
| `V` | Toggle first-person ⇄ third-person camera instantly |
| `Esc` / `P` | Pause |

### Tablet (touch)

| Input | Action |
| --- | --- |
| Left thumb (floating joystick) | Move — analog speed; push fully forward to auto-sprint |
| Right-side drag | Look around |
| **FIRE** | Hold to shoot |
| **ADS** | Toggle aim down sights |
| **⟳ / ▲ / »** buttons | Reload · Jump · Sprint |
| **CAM** | Switch FPS / TPS |
| **SWAP** | Cycle weapons (AR → SG → SMG) |
| **II** button | Pause (top center) |

## Features

### Gameplay
- **Five-wave survival campaign** at Zero Station: *First Contact → Breach Point → Zero Hour → The Warden* (boss), with wave banners, clear bonuses, a resupply pickup between waves, a victory / defeat flow and an after-action report with rating (S+ … D), accuracy, headshots, streaks and personal best.
- **Three difficulty levels** (Recruit, Soldier, Elite) scaling enemy damage, health and fire rate. Difficulty can be changed from the menu cards or Settings.
- **Four enemy archetypes** with distinct procedural rigs, stats and AI behaviour:
  - **Raider** (`grunt`) – fast rusher, 3-round bursts, strafes and closes to medium range.
  - **Marksman** (`trooper`) – long-range purple tracers, keeps distance and strafes.
  - **Juggernaut** (`heavy`) – slow, heavily armoured, lobs explosive plasma bolts, always drops a pickup.
  - **Warden Zero** (`boss`) – final-wave boss with a dedicated health bar, plasma barrage, shockwave nova (jump to avoid) and phase transitions.
- **Three weapons**, each with its own procedural viewmodel, stats, handling and sound:
  - **Vanguard AR** (`rifle`) – 30-round automatic assault rifle, balanced.
  - **Breacher 12** (`shotgun`) – 6-shell pump shotgun, 9 pellets, heavy close-range damage.
  - **Viper SMG** (`smg`) – 36-round high fire-rate machine pistol.
  - Magazine + reserve ammo, reloads (manual and auto on empty), falloff, bloom, recoil (pitch/yaw + visual kick), spread while moving / airborne, headshot multiplier, hitmarkers and floating damage numbers.
- **Dual camera** – first-person with a separate viewmodel overlay scene (weapon + gloved arms, FOV zoom and optic-aligned ADS) and third-person with the full animated player rig, over-the-shoulder orbit, zoom-to-ADS and wall avoidance. `V` switches instantly at any time.
- **Player systems** – 100 health + 50 regenerating shield (delayed recharge), spawn protection, sprint, jump, gravity, terrain following, collision against buildings, props, barriers and bollards, camera bob, landing dip, screen shake, low-health / damage vignette.
- **Destructible fuel barrels** – 40 HP, chain-detonate nearby barrels, area damage to enemies and the player, score credit and unique kill-feed entry.
- **Pickups** – health (+30), shield (+25) and ammo (refills reserves) dropped by enemies and awarded after each wave; they expire after 28 s and are only consumed when useful.
- **Score & streak system** – per-kill base score scaled by streak multiplier, headshot and multi-kill bonuses, streak timeout, combo HUD and best-streak tracking.
- **Enemy fire** – hitscan tracers, plasma projectiles with splash damage, shockwave nova mechanics, fair spawn points outside the play area.

### Look & feel
- **Art direction** – bright, chunky, stylized "toy-soldier" look: over-saturated teal/orange palette, rounded low-poly geometry, floating islands, drifting clouds, a patrolling dropship, water, foliage, an animated Zero Core, radar dish and searchlight.
- **Detailed procedural characters** – multi-part rigs with idle breathing, walk/run cycles, jump/fall poses, flinch, hit flash, aim, recoil, pump/reload actions and death animation. Each archetype has its own palette, armour pieces, silhouette (Juggernaut bulk, Warden Zero's horns/psy-blades) and glow accents.
- **HUD** – wave card, score/kills, compass, minimap with enemy blips, kill feed, boss health bar, crosshair with dynamic spread + hitmarker + reload ring, shield/health bars, weapon card and slot list, streak box, interaction hints, FPS counter.
- **Screens** – animated main menu with live 3D backdrop, loadout preview, difficulty cards, settings modal, field manual, pause overlay, victory/defeat report, loading curtain, rotate-device prompt, fullscreen support.
- **Responsive** – desktop (1280×720, 1024×640 …), tablet landscape touch layout, safe-area insets, small-height media queries.
- **Settings** – sensitivity, ADS sensitivity, FOV, invert Y, camera shake, master/SFX/music volume, quality (low / medium / high), FPS counter, touch mode, difficulty, fullscreen, reset defaults. Persisted in `localStorage` (`operation-zero:settings:v1`), best score in `operation-zero:best:v1`.
- **Procedural audio** – WebAudio engine with synthesized weapon shots, pump/reload/switch sounds, hitmarkers, kill confirms, enemy fire, explosions (with positional panning), UI clicks, wave stingers and layered adaptive music that shifts between menu / ambient / combat / boss modes.

### Performance
- Static scenery is merged at load time into a small number of batched meshes per material (`World._bakeStatic`), animated nodes (core, radar, searchlight, pad lights, flags, barrels) stay separate.
- Quality presets toggle shadow resolution, shadow enablement, pixel ratio, fill light and FPS readout. `?quality=low` targets tablets.
- Pooled effects: sparks (single `Points` buffer), tracer cylinders, dust puffs, shockwave rings, debris chunks and bullet decals are pre-allocated and recycled.
- Fixed-cap geometry counts, shared materials and textures, no per-frame allocations in hot paths.

## Tech stack

| Layer | Choice |
| --- | --- |
| Rendering | [Three.js](https://threejs.org/) 0.188 (WebGL 2) |
| Build / dev server | Vite 8 |
| Language | Modern JavaScript (ES modules), no framework |
| Fonts | Barlow Condensed, Lilita One, Rajdhani (bundled via `@fontsource`) |
| Audio | Web Audio API (fully synthesized) |
| Tests | `playwright-core` + Chromium (headless, SwiftShader) |

## Project structure

```
index.html                 markup for menu, HUD, touch layer, modals, results
public/                    favicon, web app manifest
src/
  main.js                  boot, loading screen, exposes window.__game
  styles/
    base.css               tokens, resets, cut-corner utilities, buttons
    menu.css               menu, settings, manual, results, loading
    hud.css                in-game HUD, touch layer, responsive rules
  game/
    config.js              weapons, enemies, waves, difficulty, palettes, defaults
    game.js                Game class: loop, input dispatch, movement, camera, waves, run flow
    combat.js              combat mixin: weapons, firing, ADS, reload, barrels, pickups, scoring
    enemies.js             EnemyManager: waves, spawning, AI, projectiles, damage
    weapons.js             procedural weapon, viewmodel + arm builder
    character.js           procedural character rig + animation
    world.js               World: lighting, colliders, raycast, barrels, static bake
    world/terrain.js       terrain, water, sky, clouds, floating islands, dropship
    world/buildings.js     landing pad, Zero Core, HQ, barracks, warehouse, tower…
    world/props.js         crates, sandbags, barriers, barrels, lamps, flags, signs…
    world/nature.js        trees, bushes, rocks, grass
    effects.js             pooled particles, tracers, decals, explosions, screen shake
    audio.js               procedural WebAudio music + SFX
    input.js               keyboard, mouse, pointer lock, touch controls
    hud.js                 HUD updates, menus, modals, results, minimap, settings UI
tests/
  flow.mjs                 boot flow audit (menu → deploy → FPS/TPS toggle)
  smoke.mjs                headless end-to-end gameplay test (128 checks)
  touch.mjs                tablet / touch-control test (33 checks)
  visual.mjs               deterministic screenshot capture for desktop/tablet
  artifacts/               capture output + smoke-results.json / touch-results.json
docs/
  *.png                    a few key committed screenshots (menu, gameplay, ADS, victory)
```

## Testing

See [TESTING.md](TESTING.md) for the full report. In short (dev server must be running on `127.0.0.1:5173`):

```bash
npm run dev &           # or npm run preview (then pass the URL)
npm test                # 128 gameplay checks, exits non-zero on failure
npm run test:touch      # 33 tablet / touch-control checks
npm run test:visual     # optional: recapture screenshots in tests/artifacts
```

The test harness drives the real game in headless Chromium with real DOM input events. Because software GL cannot run at 60 fps, a test hook (`game._skipRender = true`) pauses the automatic rAF loop and the harness advances the simulation deterministically (`_tick(1/60)`), rendering only for screenshots.

## Known limitations

- Software rendering (SwiftShader) is slow; real frame rate depends on the GPU. On low-end tablets use Settings → Graphics quality → **Low**.
- Pointer lock is unavailable in some embedded webviews / iframes; the game still accepts mouse movement and click-to-fire without lock, and touch controls remain available.
- The touch layout is designed for landscape; a rotate-device overlay asks portrait users to turn the tablet.
- Audio requires a user gesture (deploy/click) before the WebAudio context starts, as enforced by browsers.
- No online multiplayer, save-game progression or remappable keys (controls are fixed as listed above).
- Enemy pathing uses steering + collision sliding rather than a full navmesh; enemies may briefly hug cover corners.

## Credits & licenses

- Three.js — MIT.
- Barlow Condensed, Lilita One, Rajdhani — SIL Open Font License 1.1, bundled via `@fontsource`.
- All models, textures, effects, music and sound effects are generated in code by this project.
