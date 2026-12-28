# OPERATION ZERO — Testing Report

This document describes how the game was tested, what the automated suites cover, the results of the latest run, the bugs found and fixed during the test/fix loop, and the known limitations that remain.

## Environment

| Item | Value |
| --- | --- |
| Date | 2026-12-28 / 29 (UTC / WIB) |
| OS | Linux (container) |
| Browser | `/usr/bin/chromium` (headless), WebGL 2 via ANGLE + SwiftShader (software rasterizer) |
| Runner | `playwright-core` 1.66.1 (Node ESM scripts) |
| App server | Vite dev server `http://127.0.0.1:5173/` (also verified with `vite preview` on the production build) |
| Build | `npm run build` → `dist/` (JS ≈ 816 kB / 221 kB gzip, CSS ≈ 83 kB / 28 kB gzip) |

Software rendering cannot run the game in real time, so the test harness uses a small hook on the `Game` instance:

- `game._skipRender = true` suspends both rendering **and** the automatic `requestAnimationFrame` tick (`Game._raf` returns early and only re-schedules), so simulation time advances only when the test says so.
- `window.__step(seconds)` advances the simulation deterministically in fixed `1/60 s` steps (`game.time += dt; game._tick(dt, now)`).
- Rendering for screenshots is done once per shot with `window.__draw()`.
- Real DOM input events (`page.click`, `page.tap`, `page.keyboard.down/press`, `page.mouse.down/up`, pointer events) are used to drive the real input layer; only long touch drags are sent as synthetic `PointerEvent`s at on-screen coordinates.

## How to run

```bash
npm run dev &                 # or: npm run build && npm run preview  (then use http://127.0.0.1:4173/)
npm test                      # gameplay end-to-end suite        → tests/artifacts/smoke-results.json
npm run test:touch            # tablet touch-controls suite      → tests/artifacts/touch-results.json
npm run test:visual           # screenshot capture (optional)    → tests/artifacts/*.png
# pass a custom URL:
node tests/smoke.mjs http://127.0.0.1:4173/
```

All suites exit with a non-zero code when any check fails and print a per-section checklist.

## 0. Flow audit — `tests/flow.mjs` (14 checks)

Single-page audit of the boot sequence with a real Chromium page:

| Check | What is verified |
| --- | --- |
| Menu visible | Main menu screen shown, loading curtain dismissed, boot state `menu` |
| HUD hidden on menu | In-game HUD not present while in the menu |
| WebGL 2 context | Renderer initializes (Three.js WebGL2) |
| Viewmodel scenes initialized | rifle/shotgun/smg viewmodels present |
| Deploy starts a run | `#btn-deploy` click transitions to `state=playing`, menu hidden, HUD shown, rifle viewmodel visible, player rig hidden (FPS mode) |
| V switches to third person | Camera mode becomes `tps`, rig visible, viewmodel hidden |
| V switches back | Camera mode becomes `fps`, viewmodel visible |
| No console errors | Zero console errors / page errors |

**Latest result: 14 / 14 checks passed.**

## 1. Gameplay end-to-end suite — `tests/smoke.mjs` (128 checks)

One Chromium page at 1280×720, `?quality=low&difficulty=soldier`, deterministic `Math.random`, real keyboard/mouse/button events interleaved with manual stepping.

| Section | Checks | What is verified |
| --- | --- | --- |
| Boot & menu | 7 | Boots in `menu`; loading curtain dismissed; menu visible / HUD hidden; WebGL 2 context; three weapons registered; loadout cards rendered; document title. |
| Menu settings, difficulty & manual | 10 | Settings modal opens/closes; quality select, sensitivity slider, master volume slider, FPS checkbox update settings and persist to `localStorage`; field manual opens; difficulty cards update settings, select and deploy button label. |
| Deploy & initial state | 9 | `#btn-deploy` starts a run; wave 1 queued; HUD shown / menu hidden; full health + shield; FPS mode + rifle 30/150; rifle viewmodel visible, player rig and other weapons hidden; wave banner text and timed dismissal. |
| Movement, jump, sprint, collision | 8 | `W` moves forward at walk speed; `Shift+W` sprints faster; `D` strafes without turning; `Space` jumps and gravity lands the player; running into the command building is blocked by colliders. |
| Camera toggle (FPS ⇄ TPS) | 6 | `V` switches to TPS (mode, rig visible, viewmodel hidden, camera pulled behind player, `tps-mode` body class) and back to FPS at eye height. |
| Weapon switching | 7 | `2` equips shotgun and updates slot UI; `Q` / `E` cycle next/previous; HUD weapon-slot clicks equip weapons; requests during a switch are ignored. |
| Rifle firing, hit detection & kills | 11 | Grunt spawns then activates; holding LMB fires the automatic rifle and decrements the magazine; bullets deal damage; tracer + hitmarker fire; enemy dies; score, HUD score, kills, kill feed and kill hitmarker update; headshot deals multiplied damage with head hitmarker; headshot-kill counter increments. |
| Reload & ammo | 8 | `R` starts reload (ring + crosshair state + viewmodel animation); reload refills from reserve; firing the last round auto-reloads; auto reload completes with partial reserve; firing with an empty reserve warns with `OUT OF AMMO` and does not fire; hint hides afterwards. |
| Aim down sights | 5 | RMB engages ADS (blend, FOV 78→52, viewmodel FOV→44, viewmodel moves to optic-aligned pose, crosshair ADS class); releasing returns to hip fire. |
| Shotgun & SMG | 8 | Shotgun fires exactly one shell per trigger pull even when held; pellets damage a Juggernaut at close range; pump animates and returns; SMG fires ≥ 4 rounds in 0.4 s with correct ammo use. |
| Enemy AI, damage to player & shield regen | 9 | Grunt advances toward its preferred range (grunt prefers z ∈ [7, 14]); enemy fire damages shield/health; player survives 6 s of standard fire; shield does not regen during the delay and does regen afterwards; boss spawn triggers banner + boss bar; boss attacks damage the player; spawn grace blocks damage; shield absorbs before health. |
| Explosive barrels | 6 | World has live barrels with 40 HP; shooting a barrel detonates it; explosion damages enemies; chain reaction detonates a nearby barrel; barrel kills award score with `FUEL BARREL` kill-feed credit; point-blank blast hurts the player. |
| Pickups & drops | 8 | Health +30, shield +25, ammo refills all reserves; full-health pickup stays on the ground; uncollected pickups expire; heavy always drops a pickup; boss drops health + ammo + shield and shows `WARDEN ZERO DOWN` banner. |
| Score streak & combo HUD | 5 | Rapid kills increment streak; score scales with the streak multiplier; best streak tracked; combo HUD shows ×3; streak expires after timeout. |
| Pause, resume, restart, quit | 7 | `Escape` pauses; pause screen shown and input disabled; simulation frozen; Resume button returns to play; Restart resets score, wave, health, ammo and closes the pause screen; Abort to menu cleans up enemies, pickups and barrels. |
| Full 5-wave run → boss → victory | 7 | Drives all five waves to completion; Warden Zero spawns with his banner; victory goes through the ending sequence to the results screen; rank and results stats populated; results DOM mirrors data; best score persisted to `localStorage`. |
| Redeploy from results + defeat flow | 5 | Redeploy starts a fresh run; lethal damage kills the player (ending → defeat); defeat results screen with rank D; Main Menu returns to menu; menu best score reflects the record. |
| Console health | 2 | Zero console errors / uncaught exceptions; zero unexpected console warnings. |

**Latest result: 128 / 128 checks passed.**

## 2. Tablet touch-controls suite — `tests/touch.mjs` (33 checks)

A 1280×800 context with `hasTouch: true`, `isMobile: true`, `?quality=low&touch=1&difficulty=soldier`.

| Section | Checks | What is verified |
| --- | --- | --- |
| Tablet boot & touch detection | 4 | Touch layer displayed and `body.touch` set; coarse pointer detected; deploy button visible; tapping `DEPLOY` (real touch tap) starts the run. |
| Floating joystick | 4 | Thumb inside left zone grabs the floating stick (base activates); dragging right moves the player right; releasing stops movement, resets input and hides the stick; dragging up moves forward. |
| Look drag | 2 | Dragging on the right look zone rotates yaw and pitch; release clears the look pointer. |
| Touch action buttons | 8 | Holding FIRE shoots the rifle and toggles pressed state; ADS tap toggles ADS on (FOV 52) and off (FOV 78); reload tap starts and completes a reload; jump tap leaves the ground and the player lands. |
| Sprint, camera, weapon swap & pause | 12 | Partial stick tilt walks at analog speed without sprinting; SPRINT toggle boosts speed and turns off; full stick deflection auto-sprints; CAM switches TPS ⇄ FPS (rig/viewmodel visibility); SWAP cycles shotgun → SMG → rifle with matching viewmodel; pause button pauses; Resume returns to play; no touch control overlaps HUD blocks at 1280×800; all touch buttons ≥ 36 px; portrait orientation shows the rotate hint. |
| Console health | 1 | Zero console errors / uncaught exceptions during the touch run. |

**Latest result: 33 / 33 checks passed.**

## 3. Visual capture suite — `tests/visual.mjs`

Captures 22 deterministic screenshots (single render per shot) across three layouts; fails if any console error or unexpected warning appears.

| Layout | Captures |
| --- | --- |
| Desktop 1280×720 (`?quality=low&difficulty=soldier`) | `01-menu`, `02-settings`, `03-manual`, `04-gameplay-fps` (four enemy types visible), `05-firing-fps`, `06-reload-fps`, `07-ads-fps`, `08-tps-firing`, `09-shotgun`, `10-smg-ads`, `11-boss-wave` (Warden Zero banner + boss bar), `12-pause`, `13-results-victory`, `14-results-defeat` |
| Tablet 1280×800 touch (`hasTouch`, `?quality=low&touch=1`) | `20-tablet-menu`, `21-tablet-gameplay`, `22-tablet-ads`, `23-tablet-tps` |
| Laptop 1024×640 | `30-1024-menu`, `31-1024-gameplay` |

All captures were inspected manually. Latest run: 22/22 captured, console issues: none.

## Bugs found and fixed during the loop

Gameplay / systems
- **Renderer / frame loop**: gameplay tick did not update camera, world, FX or ambient audio; `renderer.info` accumulated across passes without resetting (fixed with `autoReset = false` + manual reset); a stale TPS rig block was removed from `updatePlayer`.
- **World helpers**: `terrainHeight` / `terrainNormal` were not re-exported from `world.js` as imported elsewhere.
- **Character / weapon builders**: `rig.setWeapon` was called before being defined when a weapon model was passed; the viewmodel `add` helper only accepted a material parent.
- **Weapon switching**: `E` was bound to an unused action instead of previous-weapon; a slow weapon's fire-rate cooldown carried over to the next weapon on switch (clamped to 0.1 s and bloom reset); the empty-click cooldown went negative.
- **Tracers**: `spawnTracer` never stored `maxLife`, so tracer fade used a bogus ratio.
- **Explosions**: shockwave/debris shake referenced a non-existent `playerPos`; small plasma bursts used the full barrel-explosion flash and blinded the camera, so FX intensity/size now scale with blast radius.
- **Boss spawn** did not notify the game (`onBossSpawn`), so the boss banner/bar/music hook never fired from the wave spawner.
- **Viewmodel / arms**: right arm floated in hip fire; ADS did not align each weapon's optic with screen centre. Arms were redesigned with teal sleeves, per-weapon ADS positions, and the support/trigger arm now slides aside during ADS; reload pose and shotgun pump animation are driven from the reload/pump timers.
- **Sprint / touch**: sprint is disabled while firing; the touch stick is analog with auto-sprint at full deflection.
- **Loading curtain**: if `requestAnimationFrame` stalled (throttled / software GL), the loading screen could stay forever; added a timeout fallback.
- **HUD**: modal close left the HUD in a wrong state; desktop weapon-slot clicks now equip weapons; `.logo-dot` styling fixed.

Tablet / touch
- **No weapon switching on touch**: `.weapon-slots` is hidden in touch mode and no touch button replaced it. Added a **SWAP** button next to CAM that cycles weapons, wired in `input.js`, the field manual and README.
- **Pause button overlapped the wave card**: moved to the top centre (the compass is hidden in touch mode).
- **FIRE button overlapped the weapon card / FPS badge** at 1280×800: raised the right-hand button cluster by 20 px and added an automated overlap check.
- **Missing glyphs (tofu boxes)** in Barlow/Rajdhani: reload/sprint/pause touch icons and the modal close button now use inline SVG / `×`; manual tip bullets are drawn with CSS instead of `▸`; manual keycaps use plain words.

Tests
- Fixed a test helper bug where stepping advanced `game.time` while paused (the real loop advances time while paused, so the frozen-simulation check now compares `stats.time` and player position).
- Pointer-lock mouse moves in headless Chromium generate large synthetic look deltas; the test aims after moving the mouse and clears pending look input.
- Added `_skipRender` suspension of the real rAF loop so the manual-step harness is fully deterministic.

## Performance measurements

Measured in headless Chromium (`world.bakeStats`, `renderer.info.render` after one frame with three active enemies at Zero Station):

| Metric | Low quality | Medium / High |
| --- | --- | --- |
| Static meshes merged at load (`World._bakeStatic`) | 1562 removed → 60 batched meshes (99 material buckets) | same |
| Meshes remaining in `world-static` (animated nodes, barrels, flags, core, radar, singletons) | 275 | 275 |
| Draw calls per frame (approximate, before → after bake) | ~1.4k → **843** | ~2.3k → **1205** |
| Triangles per frame | 668k | 1.02M |
| Geometries / textures in GPU memory | 727 / 38 | 738 / 40 |
| Shadows | off (512 px map disposed) | on (1024 / 2048 px map) |

Quality presets: low = pixel ratio 1, no shadows, no fill light; medium = pixel ratio ≤ 1.5, 1024 shadow map; high = pixel ratio ≤ 2, 2048 shadow map.

## Remaining limitations / not verified

- **Real-device frame rate was not measured.** The test environment only has a software rasterizer (SwiftShader, several seconds per frame), so performance on actual Android tablets / desktop GPUs is unverified. Draw calls, triangle counts and pixel ratios were tuned for tablets, but real FPS should be checked on target hardware (use `Graphics quality → Low` if needed).
- **Audio was not listened to.** The WebAudio engine runs without errors in headless Chromium (muted), and all calls execute, but subjective mix quality was not auditioned.
- **Real touch hardware / pointer capture** was not exercised; joystick and look drags were sent as synthetic touch `PointerEvent`s at screen coordinates, and buttons were tapped with real Playwright touch taps. The touch layer also responds to mouse clicks for hybrid devices, but that path was not separately tested.
- **Pointer lock** works in headless Chromium; browsers with pointer-lock restrictions (sandboxed iframes, some webviews) rely on the non-locked mouse fallback, which was not tested in such an environment.
- **Enemy pathing** is steering + collision sliding (no navmesh), so enemies can briefly hug cover corners; not treated as a bug.
- **Wave banner / kill-feed timers** use real time while the simulation uses stepped time, which is only relevant to the headless test harness, not real play.
- **Bundle size**: the single JS chunk is ~816 kB (three.js included) and triggers Vite's 500 kB advisory warning; it is not code-split.
