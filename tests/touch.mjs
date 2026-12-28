#!/usr/bin/env node
// ===========================================================================
// OPERATION ZERO — tablet / touch controls test
// Boots the game in a 1280×800 touch context (hasTouch + ?touch=1) and
// exercises the on-screen controls with real taps + pointer events:
// floating joystick, drag-look, fire, ADS toggle, reload, jump, sprint,
// camera switch, weapon SWAP, pause. Rendering is suspended for simulation.
// Usage: node tests/touch.mjs [baseURL]
// ===========================================================================
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.argv[2] || process.env.URL || 'http://127.0.0.1:5173/';
const OUT = 'tests/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
let currentSection = '';
function section(name) { currentSection = name; console.log(`\n── ${name}`); }
function check(name, cond, detail = '') {
  const ok = !!cond;
  results.push({ section: currentSection, name, ok, detail });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `  — ${detail}` : ''}`);
  return ok;
}
const near = (a, b, eps) => Math.abs(a - b) <= eps;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  headless: true,
  args: [
    '--no-sandbox', '--disable-dev-shm-usage',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-webgl', '--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio',
  ],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));

const ev = (fn, arg) => page.evaluate(fn, arg);
const step = (sec) => page.evaluate((s) => window.__step(s), sec);

try {
  section('Tablet boot & touch detection');
  await page.goto(BASE + '?quality=low&touch=1&difficulty=soldier', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__game, null, { timeout: 30000 });
  await ev(() => {
    const g = window.__game;
    g.hud.hideLoading(); document.body.classList.add('ready');
    g._skipRender = true;
    window.__step = (sec) => { const n = Math.max(1, Math.round(sec * 60)); for (let i = 0; i < n; i++) { g.time += 1 / 60; g._tick(1 / 60, performance.now() / 1000); } };
    // real pointer events dispatched at screen coordinates (touch pointers)
    window.__ptr = (type, id, x, y) => {
      const el = document.elementFromPoint(x, y) || document.body;
      const e = new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1 });
      el.dispatchEvent(e);
      return el.closest('[id]')?.id || el.className || el.tagName;
    };
    window.__center = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    g.input.usedTouch = true; document.body.classList.add('touch-used');
  });
  const boot = await ev(() => ({
    state: window.__game.state, bodyTouch: document.body.classList.contains('touch'),
    layerDisplay: getComputedStyle(document.getElementById('touch-layer')).display,
    coarse: window.__game.input.touchDetected, touchMode: window.__game.settings.touchMode,
    deployVisible: !!document.querySelector('#btn-deploy') && document.querySelector('#btn-deploy').getBoundingClientRect().width > 100,
  }));
  check('Touch UI active on touch device', boot.bodyTouch && boot.layerDisplay === 'block' && boot.touchMode === 'on', JSON.stringify(boot));
  check('Coarse pointer detected', boot.coarse === true);
  check('Deploy button visible on tablet menu', boot.deployVisible);

  await page.tap('#btn-deploy');
  await step(0.25);
  const s0 = await ev(() => { const g = window.__game; return { state: g.state, mode: g.cameraMode, hud: !document.getElementById('hud').classList.contains('hidden'), touchHidden: document.getElementById('touch-layer').classList.contains('hidden') }; });
  check('Tap DEPLOY starts the run', s0.state === 'playing' && s0.hud, s0.state);
  await ev(() => {
    const g = window.__game; g._godMode = true;
    g.enemies.reset(); g.enemies.waveActive = false; g.nextWaveTimer = 0;
    g.player.pos.set(0, 0, 14.05); g.player.vel.set(0, 0, 0); g.player.yaw = 0; g.player.pitch = 0;
    document.getElementById('banner')?.classList.remove('show');
    window.__step(0.2);
  });

  // -------------------------------------------------------------------------
  section('Floating joystick');
  const joy0 = await ev(() => {
    const g = window.__game; const c = window.__center('#joy-zone');
    window.__jx = c.l + Math.min(c.w * 0.35, 170); window.__jy = c.b - 150;
    const target = window.__ptr('pointerdown', 1, window.__jx, window.__jy);
    const base = document.getElementById('joy-base');
    window.__ptr('pointermove', 1, window.__jx + 58, window.__jy);
    window.__step(0.5);
    return { target, active: base.classList.contains('active'), mx: g.input.move.x, my: g.input.move.y, x: g.player.pos.x, z: g.player.pos.z };
  });
  check('Thumb inside left zone grabs the floating joystick', joy0.target === 'joy-zone' && joy0.active, `target=${joy0.target} active=${joy0.active}`);
  check('Dragging right moves the player right (+X)', joy0.x > 0.8 && joy0.mx > 0.8 && Math.abs(joy0.my) < 0.1, `x=${joy0.x.toFixed(2)} move=(${joy0.mx.toFixed(2)},${joy0.my.toFixed(2)})`);
  await ev(() => { window.__ptr('pointerup', 1, window.__jx + 58, window.__jy); window.__step(0.25); });
  const joy1 = await ev(() => { const g = window.__game; return { mx: g.input.move.x, my: g.input.move.y, active: document.getElementById('joy-base').classList.contains('active'), x: g.player.pos.x, joyId: g.input.touch.joyId }; });
  check('Releasing the thumb stops movement & hides the stick', joy1.mx === 0 && joy1.my === 0 && !joy1.active && joy1.joyId === null, JSON.stringify(joy1));
  // forward + sprint
  await ev(() => {
    const g = window.__game; g.player.pos.set(0, 0, 14.05); g.player.vel.set(0, 0, 0); g.player.yaw = 0;
    const c = window.__center('#joy-zone');
    window.__ptr('pointerdown', 2, c.l + 160, c.b - 160);
    window.__ptr('pointermove', 2, c.l + 160, c.b - 160 - 60);
  });
  await step(0.4);
  const fwd = await ev(() => ({ z: window.__game.player.pos.z, my: window.__game.input.move.y }));
  check('Dragging up moves forward (-Z)', fwd.z < 12.8 && fwd.my > 0.8, `z=${fwd.z.toFixed(2)} my=${fwd.my.toFixed(2)}`);

  // -------------------------------------------------------------------------
  section('Look drag');
  const look = await ev(() => {
    const g = window.__game; const c = window.__center('#touch-look');
    const x = c.r - 180, y = c.t + 260;
    const target = window.__ptr('pointerdown', 3, x, y);
    const yaw0 = g.player.yaw, pitch0 = g.player.pitch;
    window.__ptr('pointermove', 3, x + 90, y + 30);
    window.__ptr('pointermove', 3, x + 140, y + 45);
    window.__step(0.1);
    window.__ptr('pointerup', 3, x + 140, y + 45);
    return { target, yaw0, pitch0, yaw: g.player.yaw, pitch: g.player.pitch, lookId: g.input.touch.lookId };
  });
  check('Right-side drag rotates the view', look.target === 'touch-look' && Math.abs(look.yaw - look.yaw0) > 0.3 && Math.abs(look.pitch - look.pitch0) > 0.08, `Δyaw=${(look.yaw - look.yaw0).toFixed(2)} Δpitch=${(look.pitch - look.pitch0).toFixed(2)}`);
  check('Look drag releases cleanly', look.lookId === null);
  await ev(() => { window.__ptr('pointerup', 2, 220, 560); window.__step(0.2); const p = window.__game.player; p.yaw = 0; p.pitch = 0; window.__step(0.05); });

  // -------------------------------------------------------------------------
  section('Touch action buttons (FIRE / ADS / RELOAD / JUMP)');
  const fire = await ev(() => {
    const g = window.__game; const c = window.__center('#btn-fire');
    const target = window.__ptr('pointerdown', 4, c.x, c.y);
    const pressed = document.getElementById('btn-fire').classList.contains('pressed');
    window.__step(0.35);
    const mid = { shots: g.stats.shots, mag: g.weapons.rifle.mag, firing: g.input.firing, pressed, target };
    window.__ptr('pointerup', 4, c.x, c.y);
    window.__step(0.15);
    return { ...mid, firingAfter: g.input.firing, pressedAfter: document.getElementById('btn-fire').classList.contains('pressed'), usedTouch: g.input.usedTouch };
  });
  check('Holding FIRE shoots the rifle', fire.target === 'btn-fire' && fire.firing && fire.shots >= 3 && fire.mag === 30 - fire.shots, `${fire.shots} shots, mag ${fire.mag}`);
  check('FIRE button shows pressed state & uses touch mode', fire.pressed && !fire.pressedAfter && fire.firingAfter === false && fire.usedTouch);
  await ev(() => { const g = window.__game; g.weapons.rifle.mag = 30; g.stats.shots = 0; g.stats.hits = 0; g.recoil.pitch = 0; g.recoil.yaw = 0; });

  await page.tap('#btn-ads');
  await step(0.8);
  const ads1 = await ev(() => { const g = window.__game; return { on: g.input.touchAds, blend: g.adsBlend, fov: g.camera.fov, cls: document.getElementById('btn-ads').className }; });
  check('Tapping ADS toggles aim-down-sights on', ads1.on && ads1.blend > 0.9 && near(ads1.fov, 52, 0.4) && /active/.test(ads1.cls), `blend ${ads1.blend.toFixed(2)} fov ${ads1.fov.toFixed(1)}`);
  await page.tap('#btn-ads');
  await step(0.8);
  const ads2 = await ev(() => { const g = window.__game; return { on: g.input.touchAds, blend: g.adsBlend, fov: g.camera.fov, cls: document.getElementById('btn-ads').className }; });
  check('Tapping ADS again returns to hip fire', !ads2.on && ads2.blend < 0.05 && near(ads2.fov, 78, 0.6) && !/active/.test(ads2.cls), `blend ${ads2.blend.toFixed(2)} fov ${ads2.fov.toFixed(1)}`);

  await ev(() => { window.__game.weapons.rifle.mag = 6; });
  await page.tap('#btn-reload');
  await step(0.3);
  const rel = await ev(() => { const g = window.__game; return { reloadT: g.reloadT, total: g.reloadTotal, mag: g.weapons.rifle.mag }; });
  check('Tapping reload starts a reload', rel.reloadT > 0 && rel.total > 1.5 && rel.mag === 6, `${rel.reloadT.toFixed(2)}/${rel.total}`);
  await step(1.8);
  check('Reload completes and refills magazine', await ev(() => { const g = window.__game; return g.reloadT === 0 && g.weapons.rifle.mag === 30; }));

  await ev(() => { const g = window.__game; g.player.pos.set(0, 0, 14.05); g.player.vel.set(0, 0, 0); g.player.onGround = true; });
  await step(0.1);
  await page.tap('#btn-jump');
  await step(0.22);
  const jump = await ev(() => { const g = window.__game; return { y: g.player.pos.y, g: g.player.onGround, vy: g.player.vel.y }; });
  await step(1.0);
  const land = await ev(() => ({ y: window.__game.player.pos.y, g: window.__game.player.onGround }));
  check('Tapping jump leaves the ground', jump.y > 0.7 && !jump.g, `y=${jump.y.toFixed(2)} vy=${jump.vy.toFixed(2)}`);
  check('Player lands again', land.g && near(land.y, 0, 0.05), `y=${land.y.toFixed(3)}`);

  // -------------------------------------------------------------------------
  section('Sprint, camera, weapon swap & pause');
  await ev(() => {
    const g = window.__game; g.player.pos.set(0, 0, 18); g.player.vel.set(0, 0, 0); g.player.yaw = 0;
    const c = window.__center('#joy-zone');
    window.__ptr('pointerdown', 6, c.l + 160, c.b - 160);
    window.__ptr('pointermove', 6, c.l + 160, c.b - 160 - 45); // partial tilt (my≈0.8): analog walk
    window.__step(0.9);
  });
  const walkS = await ev(() => ({ speed: window.__game.player.speed, sprinting: window.__game.player.sprinting, my: window.__game.input.move.y }));
  check('Partial joystick tilt walks at analog speed without sprinting', !walkS.sprinting && walkS.speed > 3.0 && walkS.speed < 4.6, `speed ${walkS.speed.toFixed(2)} my ${walkS.my.toFixed(2)}`);
  await page.tap('#btn-sprint');
  await step(0.6);
  const sprint = await ev(() => { const g = window.__game; return { sprinting: g.player.sprinting, speed: g.player.speed, cls: document.getElementById('btn-sprint').className, touchSprint: g.input.touchSprint }; });
  check('SPRINT toggle boosts movement speed', sprint.sprinting && sprint.touchSprint && sprint.speed > 5.2 && sprint.speed > walkS.speed + 1.4 && /active/.test(sprint.cls), `walk ${walkS.speed.toFixed(2)} → sprint ${sprint.speed.toFixed(2)}`);
  await page.tap('#btn-sprint');
  await step(0.4);
  check('SPRINT toggle turns off', await ev(() => !window.__game.input.touchSprint && !window.__game.player.sprinting));
  // full stick deflection auto-sprints
  await ev(() => { window.__ptr('pointermove', 6, 200, 430); window.__step(0.5); });
  const auto = await ev(() => ({ sprinting: window.__game.player.sprinting, my: window.__game.input.move.y })); // +70px from start (clamped to 1)
  check('Full stick deflection auto-sprints', auto.sprinting === true, `my ${auto.my.toFixed(2)}`);
  await ev(() => { window.__ptr('pointerup', 6, 200, 430); window.__step(0.3); });

  await page.tap('#btn-camera');
  await step(0.15);
  const camT = await ev(() => { const g = window.__game; return { mode: g.cameraMode, rig: g.playerRig.root.visible, vm: g.viewmodels[g.weaponId].root.visible }; });
  check('CAM switches to third person on tablet', camT.mode === 'tps' && camT.rig && !camT.vm);
  await step(0.3);
  await page.tap('#btn-camera');
  await step(0.15);
  const camF = await ev(() => { const g = window.__game; return { mode: g.cameraMode, rig: g.playerRig.root.visible, vm: g.viewmodels[g.weaponId].root.visible }; });
  check('CAM switches back to first person', camF.mode === 'fps' && !camF.rig && camF.vm);

  await page.tap('#btn-swap');
  await step(0.45);
  const sw1 = await ev(() => ({ id: window.__game.weaponId, vis: Object.fromEntries(Object.entries(window.__game.viewmodels).map(([k, v]) => [k, v.root.visible])), label: document.getElementById('hud-weapon-name')?.textContent || '' }));
  check('SWAP cycles to the shotgun', sw1.id === 'shotgun' && sw1.vis.shotgun && !sw1.vis.rifle && !sw1.vis.smg, `${sw1.id} "${sw1.label}"`);
  await page.tap('#btn-swap'); await step(0.45);
  check('SWAP cycles to the SMG', (await ev(() => window.__game.weaponId)) === 'smg');
  await page.tap('#btn-swap'); await step(0.45);
  check('SWAP cycles back to the rifle', (await ev(() => window.__game.weaponId)) === 'rifle');

  await page.tap('#btn-touch-pause');
  await step(0.1);
  const pz = await ev(() => ({ state: window.__game.state, screen: !document.getElementById('screen-pause').classList.contains('hidden'), enabled: window.__game.input.enabled }));
  check('II button pauses the game', pz.state === 'paused' && pz.screen && !pz.enabled, JSON.stringify(pz));
  await page.tap('#btn-resume');
  await step(0.1);
  check('RESUME returns to play', await ev(() => window.__game.state === 'playing'));

  // touch buttons don't overlap key HUD blocks at 1280×800
  const overlap = await ev(() => {
    const box = (sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r && r.width > 0 ? r : null; };
    const hit = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const pairs = [
      ['#btn-touch-pause', '#hud-top-left'], ['#btn-touch-pause', '#btn-camera'], ['#btn-touch-pause', '#btn-swap'],
      ['#btn-camera', '#minimap'], ['#btn-swap', '#minimap'], ['#btn-swap', '#hud-top-left'],
      ['#btn-fire', '#hud-weapon'], ['#btn-reload', '#hud-weapon'], ['#btn-ads', '#hud-weapon'], ['#btn-jump', '#hud-weapon'], ['#btn-sprint', '#hud-weapon'],
      ['#hud-top-left', '#minimap'], ['#btn-fire', '#btn-camera'], ['#btn-ads', '#hud-vitals'],
    ];
    const bad = pairs.filter(([a, b]) => hit(box(a), box(b))).map((p) => p.join(' x '));
    return { bad, sizes: Object.fromEntries(['#btn-fire', '#btn-ads', '#btn-reload', '#btn-jump', '#btn-sprint', '#btn-camera', '#btn-swap', '#btn-touch-pause'].map((s) => [s, Math.round(box(s)?.width || 0)])) };
  });
  check('Touch controls do not overlap HUD blocks', overlap.bad.length === 0, overlap.bad.join('; ') || JSON.stringify(overlap.sizes));
  check('Touch buttons meet minimum tap size (>= 36px)', Object.values(overlap.sizes).every((v) => v >= 36), JSON.stringify(overlap.sizes));

  // orientation hint for portrait phones/tablets
  await page.setViewportSize({ width: 800, height: 1280 });
  await step(0.1);
  const portrait = await ev(() => { const el = document.getElementById('rotate-hint'); return { exists: !!el, display: el ? getComputedStyle(el).display : 'missing', playing: document.body.classList.contains('playing') }; });
  check('Portrait orientation shows rotate-device prompt', portrait.exists && portrait.display === 'flex', JSON.stringify(portrait));

  section('Console health');
  check('No console errors or uncaught exceptions (touch run)', consoleErrors.length === 0, consoleErrors.slice(0, 4).join(' | '));
} catch (err) {
  check('Touch test completed without throwing', false, err.message);
  console.error(err);
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
const passed = results.length - failed.length;
console.log(`\n${'='.repeat(64)}\nTOUCH RESULT: ${passed}/${results.length} checks passed, ${failed.length} failed`);
if (failed.length) for (const f of failed) console.log(`  FAIL [${f.section}] ${f.name}${f.detail ? ` — ${f.detail}` : ''}`);
fs.writeFileSync(`${OUT}/touch-results.json`, JSON.stringify({ base: BASE, passed, total: results.length, failed: failed.length, results }, null, 2));
process.exit(failed.length ? 1 : 0);
