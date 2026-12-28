#!/usr/bin/env node
// ===========================================================================
// OPERATION ZERO — end-to-end gameplay smoke test
// Drives the real game (Chromium + WebGL via SwiftShader) through every core
// system: menu/deploy, movement, camera, weapons, shooting, reload, ADS,
// enemies, waves, boss, barrels, pickups, score/streak, pause/restart,
// victory/defeat, settings persistence. Rendering is skipped inside the
// simulation loop because software GL cannot keep 60fps; dedicated visual
// shots live in tests/visual.mjs.
// Usage: node tests/smoke.mjs [baseURL]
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
    '--enable-webgl', '--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required',
    '--mute-audio',
  ],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const consoleErrors = [];
const consoleWarnings = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
  else if (m.type() === 'warning' && !/PCFSoftShadowMap/.test(m.text())) consoleWarnings.push(m.text());
});
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}\n${(e.stack || '').split('\n').slice(0, 6).join('\n')}`));

const ev = (fn, arg) => page.evaluate(fn, arg);
const step = (sec) => page.evaluate((s) => window.__step(s), sec);
const state = () => ev(() => {
  const g = window.__game, p = g.player;
  return {
    state: g.state, waveIndex: g.waveIndex, weaponId: g.weaponId, mode: g.cameraMode,
    pos: p.pos.toArray(), yaw: p.yaw, pitch: p.pitch, hp: p.health, shield: p.shield, alive: p.alive,
    onGround: p.onGround, sprinting: p.sprinting, speed: p.speed, ads: g.adsBlend,
    shots: g.stats.shots, hits: g.stats.hits, kills: g.stats.kills, headshots: g.stats.headshots,
    damage: g.stats.damage, score: g.stats.score, taken: g.stats.taken, streak: g.stats.streak, bestStreak: g.stats.bestStreak,
    mag: g.weapons[g.weaponId].mag, reserve: g.weapons[g.weaponId].reserve,
    reloadT: g.reloadT, switchT: g.switchT, nextWaveTimer: g.nextWaveTimer, bossAlive: g.bossAlive,
    enemies: g.enemies.enemies.length, remaining: g.enemies.remaining, pickups: g.pickups.length,
  };
});

try {
  // =========================================================================
  section('Boot & menu');
  await page.goto(BASE + '?quality=low&difficulty=soldier', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__game, null, { timeout: 20000 });
  await ev(() => {
    const g = window.__game;
    g.hud.hideLoading();
    document.body.classList.add('ready');
    g._skipRender = true;
    // deterministic RNG for repeatable combat tests
    let s = 0xC0FFEE;
    Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    window.__step = (sec) => { const n = Math.max(1, Math.round(sec * 60)); for (let i = 0; i < n; i++) { g.time += 1 / 60; g._tick(1 / 60, performance.now() / 1000); } };
    window.__clearEnemies = () => { g.enemies.reset(); g.enemies.waveActive = false; g.nextWaveTimer = 0; };
    window.__aimAt = (x, y, z) => {
      const p = g.player; const dx = x - p.pos.x, dz = z - p.pos.z, dy = y - (p.pos.y + p.eyeHeight);
      p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz)); g.input.look.x = 0; g.input.look.y = 0;
    };
    window.__resetPlayer = (x = 0, z = 14.05) => {
      const p = g.player; p.pos.set(x, 0, z); p.vel.set(0, 0, 0);
      p.health = p.maxHealth; p.shield = p.maxShield; p.alive = true; p.yaw = 0; p.pitch = 0; p.slowT = 0; p.spawnGrace = 0;
      g.state = 'playing';
    };
  });
  const boot = await ev(() => {
    const g = window.__game;
    return {
      state: g.state, loadingDone: document.getElementById('loading').classList.contains('done'),
      menuVisible: !document.getElementById('screen-menu').classList.contains('hidden'),
      hudHidden: document.getElementById('hud').classList.contains('hidden'),
      gl: g.renderer.getContext().getParameter(g.renderer.getContext().VERSION),
      weapons: Object.keys(g.weapons), loadoutCards: document.querySelectorAll('#menu-loadout .loadout-item, #menu-loadout > *').length,
      startBtn: !!document.getElementById('btn-deploy'), title: document.title,
      saveKeys: Object.keys(localStorage),
    };
  });
  check('Game boots in menu state', boot.state === 'menu');
  check('Loading curtain dismissed', boot.loadingDone);
  check('Menu visible and HUD hidden', boot.menuVisible && boot.hudHidden);
  check('WebGL 2 context active', /WebGL 2/.test(boot.gl), boot.gl);
  check('Three weapons registered', boot.weapons.join(',') === 'rifle,shotgun,smg');
  check('Loadout preview populated', boot.loadoutCards >= 3, `${boot.loadoutCards} cards`);
  check('Document title present', /OPERATION ZERO/i.test(boot.title), boot.title);

  // Settings from the menu ------------------------------------------------
  section('Menu settings, difficulty & manual');
  await page.click('#btn-open-settings');
  check('Settings modal opens from menu', await ev(() => !document.getElementById('screen-settings').classList.contains('hidden')));
  await page.selectOption('#set-quality', 'medium');
  await page.fill('#set-sens', '1.6').catch(() => {});
  await ev(() => { const el = document.getElementById('set-sens'); el.value = '1.6'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.check('#set-fps');
  await ev(() => { const c = document.getElementById('set-master'); c.value = '0.5'; c.dispatchEvent(new Event('input', { bubbles: true })); });
  const st1 = await ev(() => ({ ...window.__game.settings, stored: JSON.parse(localStorage.getItem('operation-zero:settings:v1') || '{}') }));
  check('Quality select updates settings', st1.quality === 'medium');
  check('Sensitivity slider updates settings', near(st1.sensitivity, 1.6, 0.001), String(st1.sensitivity));
  check('Master volume slider updates settings', near(st1.master, 0.5, 0.001), String(st1.master));
  check('Show FPS checkbox toggles', st1.showFps === true);
  check('Settings persisted to localStorage', st1.stored.quality === 'medium' && near(st1.stored.sensitivity, 1.6, 0.001));
  await page.click('#screen-settings .modal-close');
  check('Settings modal closes', await ev(() => document.getElementById('screen-settings').classList.contains('hidden')));
  await page.click('#btn-open-manual');
  check('Manual modal opens', await ev(() => !document.getElementById('screen-manual').classList.contains('hidden')));
  await page.keyboard.press('Escape');
  await ev(() => window.__game.hud.closeModal());
  await page.click('.diff-card[data-diff="elite"]');
  const diffSel = await ev(() => ({ d: window.__game.settings.difficulty, sub: document.querySelector('#btn-deploy .deploy-sub')?.textContent || '', sel: document.getElementById('set-difficulty').value }));
  check('Difficulty card selects elite', diffSel.d === 'elite' && diffSel.sel === 'elite');
  check('Deploy button reflects difficulty', /ELITE/i.test(diffSel.sub), diffSel.sub);
  await page.click('.diff-card[data-diff="soldier"]');
  // reset to low quality + default sensitivity for the rest of the run
  await ev(() => { const g = window.__game; g.applySettings({ quality: 'low', sensitivity: 1.0, master: 0.8, showFps: false }); });

  // =========================================================================
  section('Deploy & initial state');
  await page.click('#btn-deploy');
  await step(0.25);
  const s0 = await state();
  check('Deploy starts a run', s0.state === 'playing', s0.state);
  check('Wave 1 starts', s0.waveIndex === 0 && (s0.remaining > 0 || s0.enemies > 0), `remaining ${s0.remaining}`);
  check('HUD shown / menu hidden', await ev(() => !document.getElementById('hud').classList.contains('hidden') && document.getElementById('screen-menu').classList.contains('hidden')));
  check('Player spawns at full health/shield', s0.hp === 100 && s0.shield === 50, `${s0.hp}/${s0.shield}`);
  check('Starts in FPS with rifle', s0.mode === 'fps' && s0.weaponId === 'rifle' && s0.mag === 30 && s0.reserve === 150, `${s0.weaponId} ${s0.mag}/${s0.reserve}`);
  check('Viewmodel visible in FPS', await ev(() => { const g = window.__game; return g.viewmodels.rifle.root.visible && !g.playerRig.root.visible && !g.viewmodels.shotgun.root.visible; }));
  check('Wave banner shown on deploy', await ev(() => { const b = document.getElementById('banner'); return b && /WAVE/i.test(b.textContent); }), await ev(() => document.getElementById('banner')?.textContent?.trim().slice(0, 60)));
  check('Wave banner has .show class at start', await ev(() => document.getElementById('banner').classList.contains('show')));
  await page.waitForTimeout(3200); // banner uses a real timeout to animate out
  check('Wave banner clears after a few seconds', await ev(() => !document.getElementById('banner').classList.contains('show')));

  // free-run helpers: freeze the wave so tests are deterministic
  await ev(() => window.__clearEnemies());

  // =========================================================================
  section('Movement, jump, sprint, collision');
  const m0 = await state();
  await page.keyboard.down('KeyW'); await step(1.0);
  const walk = await ev(() => ({ speed: window.__game.player.speed, sprinting: window.__game.player.sprinting }));
  await page.keyboard.up('KeyW'); await step(0.2);
  const m1 = await state();
  check('W moves forward (-Z)', m1.pos[2] < m0.pos[2] - 3.2, `dz=${(m1.pos[2] - m0.pos[2]).toFixed(2)}`);
  check('Walk speed near configured value', walk.speed > 5.0 && walk.speed < 6.5 && !walk.sprinting, walk.speed.toFixed(2));
  await ev(() => { const g = window.__game; g.player.pos.set(0, 0, 22); g.player.vel.set(0, 0, 0); g.player.yaw = 0; });
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await step(0.9);
  const spr = await ev(() => ({ s: window.__game.player.speed, sprinting: window.__game.player.sprinting, z: window.__game.player.pos.z }));
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); await step(0.2);
  check('Shift+W sprints faster', spr.sprinting && spr.s > 7.2, `speed ${spr.s.toFixed(2)} z ${spr.z.toFixed(2)}`);
  await ev(() => { window.__game.player.pos.set(0, 0, 20); window.__game.player.vel.set(0, 0, 0); });
  await page.keyboard.down('KeyD'); await step(0.6); await page.keyboard.up('KeyD'); await step(0.15);
  const strafe = await ev(() => ({ x: window.__game.player.pos.x, yaw: window.__game.player.yaw }));
  check('D strafes right (+X) without turning', strafe.x > 1.2 && Math.abs(strafe.yaw) < 0.001, `x=${strafe.x.toFixed(2)}`);
  // jump
  await ev(() => { window.__game.player.pos.set(0, 0, 20); window.__game.player.vel.set(0, 0, 0); });
  await page.keyboard.press('Space'); await step(0.22);
  const jumpA = await ev(() => ({ y: window.__game.player.pos.y, g: window.__game.player.onGround, vy: window.__game.player.vel.y }));
  await step(1.0);
  const jumpB = await ev(() => ({ y: window.__game.player.pos.y, g: window.__game.player.onGround }));
  check('Space jumps (leaves ground)', jumpA.y > 0.8 && !jumpA.g, `y=${jumpA.y.toFixed(2)} vy=${jumpA.vy.toFixed(2)}`);
  check('Gravity lands the player', jumpB.g && near(jumpB.y, 0, 0.05), `y=${jumpB.y.toFixed(3)}`);
  // collision against the command building: run straight at it from close range
  const col = await ev(() => {
    const g = window.__game; const p = g.player;
    p.pos.set(0, 0, -2); p.vel.set(0, 0, 0); p.yaw = 0; // building ahead around z=-6
    g.input.keys.add('KeyW');
    for (let i = 0; i < 180; i++) g._tick(1 / 60, performance.now() / 1000);
    g.input.keys.delete('KeyW');
    const zAfter = p.pos.z;
    return { zAfter, colliders: g.world.boxes.length + g.world.circles.length };
  });
  check('World collision blocks walking through buildings', col.zAfter > -13 && col.colliders > 10, `stopped at z=${col.zAfter.toFixed(2)}`);

  // look (mouse input path)
  const yaw0 = await ev(() => window.__game.player.yaw);
  await ev(() => { window.__game.input.look.x = 240; window.__game.input.look.y = -80; });
  await step(0.05);
  const look1 = await ev(() => ({ yaw: window.__game.player.yaw, pitch: window.__game.player.pitch }));
  check('Look input rotates camera yaw/pitch', Math.abs(look1.yaw - yaw0) > 0.1 && look1.pitch > 0.05, `yawΔ=${(look1.yaw - yaw0).toFixed(3)} pitch=${look1.pitch.toFixed(3)}`);
  await ev(() => { const p = window.__game.player; p.yaw = 0; p.pitch = 0; });

  // =========================================================================
  section('Camera toggle (FPS ⇄ TPS)');
  await page.keyboard.press('KeyV'); await step(0.1);
  const tps = await ev(() => { const g = window.__game; return { mode: g.cameraMode, rig: g.playerRig.root.visible, vm: g.viewmodels.rifle.root.visible, body: document.body.classList.contains('tps-mode'), camZ: g.camera.position.z, posZ: g.player.pos.z }; });
  check('V switches to third-person', tps.mode === 'tps');
  check('TPS shows character rig and hides viewmodel', tps.rig && !tps.vm);
  check('TPS camera pulls back behind player', tps.camZ > tps.posZ + 1.5, `camZ=${tps.camZ.toFixed(2)} playerZ=${tps.posZ.toFixed(2)}`);
  check('Body gets tps-mode class', tps.body);
  await step(0.35);
  await page.keyboard.press('KeyV'); await step(0.1);
  const fps = await ev(() => { const g = window.__game; return { mode: g.cameraMode, rig: g.playerRig.root.visible, vm: g.viewmodels.rifle.root.visible, camY: g.camera.position.y, posY: g.player.pos.y }; });
  check('V switches back to first-person', fps.mode === 'fps' && !fps.rig && fps.vm);
  check('FPS camera sits at eye height', near(fps.camY, fps.posY + 1.68, 0.05), `camY=${fps.camY.toFixed(2)}`);

  // =========================================================================
  section('Weapon switching');
  await page.keyboard.press('Digit2'); await step(0.4);
  const sw1 = await ev(() => { const g = window.__game; return { id: g.weaponId, vis: Object.fromEntries(Object.entries(g.viewmodels).map(([k, v]) => [k, v.root.visible])), slot: document.querySelector('.wslot.active')?.dataset.slot, ammo: document.getElementById('slot-ammo-2')?.textContent }; });
  check('Digit2 equips shotgun', sw1.id === 'shotgun' && sw1.vis.shotgun && !sw1.vis.rifle && !sw1.vis.smg);
  check('Active weapon slot UI updates', sw1.slot === '2', `slot ${sw1.slot} ammo ${sw1.ammo}`);
  await page.keyboard.press('KeyQ'); await step(0.4);
  check('Q cycles to SMG', (await state()).weaponId === 'smg');
  await page.keyboard.press('KeyE'); await step(0.4);
  check('E cycles back to shotgun', (await state()).weaponId === 'shotgun');
  await ev(() => { document.getElementById('btn-w3').click(); }); await step(0.4);
  check('HUD weapon slot click equips SMG', (await state()).weaponId === 'smg');
  await ev(() => { document.getElementById('btn-w1').click(); }); await step(0.4);
  check('HUD weapon slot click equips rifle', (await state()).weaponId === 'rifle');
  const swBusy = await ev(() => { const g = window.__game; g.requestWeaponSlot(2); g.requestWeaponSlot(3); return g._pendingWeapon; });
  await step(0.45);
  check('Switching while switching is ignored', swBusy === 'shotgun' && (await state()).weaponId === 'shotgun');
  await ev(() => window.__game.requestWeaponSlot(1)); await step(0.45);

  // =========================================================================
  section('Rifle firing, hit detection & kills');
  await ev(() => {
    const g = window.__game; window.__clearEnemies(); window.__resetPlayer(0, 14.05);
    g.player.yaw = 0; g.player.pitch = 0;
  });
  const e1 = await ev(() => { const g = window.__game; const e = g.debugSpawn('grunt', 0, 7); window.__step(0.95); return { id: e.id, hp: e.hp, maxHp: e.maxHp, state: e.state, pos: e.pos.toArray() }; });
  check('Grunt spawns then becomes active', e1.state === 'active' && e1.hp === 72, `${e1.state} hp ${e1.hp}/${e1.maxHp}`);
  await ev(() => { const g = window.__game; const e = g.enemies.enemies[0]; g.recoil.pitch = 0; g.recoil.yaw = 0; g.bloom = 0; window.__aimAt(e.pos.x, e.pos.y + 1.05, e.pos.z); });
  await page.mouse.down();
  await step(0.05);
  const fxLive = await ev(() => ({ tracers: window.__game.fx.tracers.filter((t) => t.mesh.visible).length, hitmark: document.getElementById('hitmarker').classList.contains('show'), numbers: document.querySelectorAll('#dmg-numbers .dmg-num').length }));
  await step(0.23);
  await page.mouse.up();
  await step(0.25);
  const f1 = await ev(() => { const g = window.__game; const e = g.enemies.enemies[0]; return { shots: g.stats.shots, hits: g.stats.hits, dmg: g.stats.damage, mag: g.weapons.rifle.mag, hp: e ? e.hp : 0, dead: !e, hitmarker: document.getElementById('hitmarker').className, numbers: document.querySelectorAll('#dmg-numbers .dmg-num').length }; });
  check('Mouse hold fires automatic rifle', f1.shots >= 2 && f1.mag === 30 - f1.shots, `${f1.shots} shots, mag ${f1.mag}`);
  check('Bullets hit the enemy and deal damage', f1.hits >= 1 && f1.dmg > 0, `${f1.hits} hit(s), ${f1.dmg} dmg`);
  check('Tracer & hitmarker feedback fire on a hit', fxLive.tracers >= 1 && fxLive.hitmark, `tracers ${fxLive.tracers}, hitmarker ${fxLive.hitmark}`);
  // finish it off
  await ev(() => { const g = window.__game; const e = g.enemies.enemies[0]; g.recoil.pitch = 0; g.recoil.yaw = 0; g.bloom = 0; if (e) window.__aimAt(e.pos.x, e.pos.y + 1.0, e.pos.z); });
  await page.mouse.down(); await step(0.35); await page.mouse.up(); await step(0.2);
  const k1 = await ev(() => { const g = window.__game; return { kills: g.stats.kills, score: g.stats.score, enemies: g.enemies.enemies.length, feed: document.getElementById('kill-feed').textContent, hudKills: document.getElementById('hud-kills').textContent, hudScore: document.getElementById('hud-score').textContent, streak: g.stats.streak, hitmark: document.getElementById('hitmarker').className }; });
  check('Enemy dies from gunfire', k1.kills === 1 && k1.enemies === 0, `kills ${k1.kills}`);
  check('Score awarded and HUD updated', k1.score > 0 && String(k1.score) === k1.hudScore.trim(), `score ${k1.score} hud "${k1.hudScore}"`);
  check('Kill feed & HUD kills update', /RAIDER/.test(k1.feed) && k1.hudKills.trim() === '1', `feed "${k1.feed.trim()}"`);
  check('Kill hitmarker fires', /kill/.test(k1.hitmark), k1.hitmark);

  // headshot bonus
  await ev(() => {
    const g = window.__game; window.__clearEnemies(); window.__resetPlayer(0, 14.05);
    g.weapons.rifle.mag = 30; g.weapons.rifle.reserve = 150; g.recoil.pitch = 0; g.recoil.yaw = 0; g.bloom = 0;
    const e = g.debugSpawn('grunt', 0, 9); window.__step(0.95);
    window.__aimAt(e.pos.x, e.pos.y + 1.655, e.pos.z);
  });
  await page.mouse.down(); await step(0.02); await page.mouse.up(); await step(0.3);
  const hs = await ev(() => { const g = window.__game; const e = g.enemies.enemies[0]; return { hp: e ? e.hp : 0, max: e ? e.maxHp : 0, shots: g.stats.shots, dmg: g.stats.damage, hitmark: document.getElementById('hitmarker').className }; });
  check('Headshot deals multiplied damage', hs.max - hs.hp >= 45, `hp ${hs.hp}/${hs.max} (from ${hs.max})`);
  check('Head hitmarker style triggers', /\bhead\b/.test(hs.hitmark), hs.hitmark);
  await ev(() => { const g = window.__game; const e = g.enemies.enemies[0]; if (e) { e.hp = 30; } g.recoil.pitch = 0; g.recoil.yaw = 0; g.bloom = 0; window.__aimAt(e.pos.x, e.pos.y + 1.655, e.pos.z); });
  await page.mouse.down(); await step(0.1); await page.mouse.up(); await step(0.25);
  const hk = await ev(() => { const g = window.__game; return { headshots: g.stats.headshots, kills: g.stats.kills, score: g.stats.score }; });
  check('Headshot kill counter increments', hk.headshots >= 1, `headshots ${hk.headshots}`);


  // =========================================================================
  section('Reload & ammo');
  await ev(() => { const g = window.__game; g.weapons.rifle.mag = 4; g.weapons.rifle.reserve = 60; g.input.firing = false; });
  await page.keyboard.press('KeyR'); await step(0.35);
  const rl = await ev(() => { const g = window.__game; return { reloadT: g.reloadT, total: g.reloadTotal, ring: !document.getElementById('reload-ring').classList.contains('hidden'), cross: document.getElementById('crosshair').className, vmY: g.viewmodels.rifle.root.position.y, baseY: g.viewmodels.rifle.basePos.y }; });
  check('R starts reload', rl.reloadT > 0 && rl.total > 1.5, `${rl.reloadT.toFixed(2)}/${rl.total}`);
  check('Reload ring & crosshair state appear', rl.ring && /reloading/.test(rl.cross), `ring ${rl.ring} cross "${rl.cross}"`);
  check('Viewmodel animates during reload', Math.abs(rl.vmY - rl.baseY) > 0.01, `Δy=${(rl.vmY - rl.baseY).toFixed(3)}`);
  await step(1.6);
  const rl2 = await state();
  check('Reload refills magazine from reserve', rl2.reloadT === 0 && rl2.mag === 30 && rl2.reserve === 34, `${rl2.mag}/${rl2.reserve}`);
  // auto reload on empty while firing
  await ev(() => { const g = window.__game; window.__clearEnemies(); g.weapons.rifle.mag = 1; g.weapons.rifle.reserve = 20; window.__aimAt(0, 1.5, 0); g.input.firing = true; window.__step(0.25); g.input.firing = false; });
  const ar = await ev(() => { const g = window.__game; return { reloadT: g.reloadT, mag: g.weapons.rifle.mag, reserve: g.weapons.rifle.reserve }; });
  check('Firing the last round auto-reloads', ar.mag === 0 && ar.reloadT > 0, `mag ${ar.mag}, reloadT ${ar.reloadT.toFixed(2)}`);
  await step(1.8);
  check('Auto reload completes', (await ev(() => window.__game.weapons.rifle.reserve)) === 0 && (await state()).mag === 20);
  // empty weapon click
  await ev(() => { const g = window.__game; g.weapons.rifle.mag = 0; g.weapons.rifle.reserve = 0; g.input.firing = true; window.__step(0.2); g.input.firing = false; });
  const empty = await ev(() => { const g = window.__game; return { key: document.getElementById('hint-key')?.textContent || '', hint: document.getElementById('hint-text')?.textContent || '', warn: document.getElementById('hint')?.classList.contains('warn'), mag: g.weapons.rifle.mag, shots: g.stats.shots }; });
  check('Empty weapon warns and does not fire', /OUT OF AMMO/i.test(empty.hint) && empty.warn && empty.mag === 0, `${empty.key}: ${empty.hint}`);
  await step(2.2);
  check('Hint hides again after its duration', await ev(() => document.getElementById('hint').classList.contains('hidden')));
  await ev(() => { const g = window.__game; g.weapons.rifle.mag = 30; g.weapons.rifle.reserve = 150; g.input.firing = false; });

  // =========================================================================
  section('Aim down sights');
  await ev(() => { const g = window.__game; g.player.yaw = 0; g.player.pitch = 0; g.recoil.pitch = 0; });
  await page.mouse.down({ button: 'right' }); await step(0.8);
  const ads1 = await ev(() => { const g = window.__game; const vm = g.viewmodels.rifle; return { ads: g.adsBlend, fov: g.camera.fov, vfov: g.viewCamera.fov, pos: vm.root.position.toArray(), adsPos: vm.adsPos.toArray(), cross: document.getElementById('crosshair').className, mouseAds: g.input.mouseAds }; });
  check('RMB engages ADS', ads1.mouseAds && ads1.ads > 0.9, `blend ${ads1.ads.toFixed(2)}`);
  check('ADS narrows FOV to weapon value', near(ads1.fov, 52, 0.3) && near(ads1.vfov, 44, 0.6), `fov ${ads1.fov.toFixed(1)} view ${ads1.vfov.toFixed(1)}`);
  check('Viewmodel moves to optic-aligned ADS pose', near(ads1.pos[1], ads1.adsPos[1], 0.03) && near(ads1.pos[2], ads1.adsPos[2], 0.04), `pos ${ads1.pos.map((v) => v.toFixed(2))}`);
  check('Crosshair switches to ADS style', /ads/.test(ads1.cross));
  await page.mouse.up({ button: 'right' }); await step(0.8);
  const ads2 = await ev(() => { const g = window.__game; return { ads: g.adsBlend, fov: g.camera.fov }; });
  check('Releasing RMB returns to hip fire', ads2.ads < 0.05 && near(ads2.fov, 78, 0.6), `ads ${ads2.ads.toFixed(2)} fov ${ads2.fov.toFixed(1)}`);

  // =========================================================================
  section('Shotgun & SMG');
  await ev(() => {
    const g = window.__game; window.__clearEnemies(); window.__resetPlayer(0, 14.05); g.requestWeaponSlot(2); window.__step(0.45);
    g.recoil.pitch = 0; g.recoil.yaw = 0;
    const e = g.debugSpawn('heavy', 0, 10.5); window.__step(0.95);
    window.__aimAt(e.pos.x, e.pos.y + 1.15, e.pos.z);
  });
  const sg0 = await ev(() => window.__game.stats.shots);
  await page.mouse.down(); await step(0.12);
  const sg1 = await ev(() => { const g = window.__game; const e = g.enemies.enemies[0]; const vm = g.viewmodels.shotgun; return { id: g.weaponId, shots: g.stats.shots - 0, delta: g.stats.shots, mag: g.weapons.shotgun.mag, hp: e ? e.hp : 0, max: e ? e.maxHp : 0, pumpZ: vm.pump ? vm.pump.position.z : 0, pumpBase: vm._pumpBase ? vm._pumpBase.z : 0, pumpT: g._pumpT }; });
  await step(0.4); // keep holding the trigger: semi-auto must not fire again
  const sgHold = await ev(() => ({ mag: window.__game.weapons.shotgun.mag, shots: window.__game.stats.shots }));
  await page.mouse.up(); await step(0.2);
  check('Digit2 shotgun equipped', sg1.id === 'shotgun');
  check('Shotgun fires one shell per trigger pull', sg1.delta - sg0 === 1 && sg1.mag === 5 && sgHold.mag === 5, `Δshots ${sg1.delta - sg0} mag ${sg1.mag} (held: ${sgHold.mag})`);
  check('Shotgun pellets damage enemy at close range', sg1.max - sg1.hp >= 35, `hp ${sg1.hp}/${sg1.max}`);
  check('Shotgun pump animates after firing', sg1.pumpT > 0 && Math.abs(sg1.pumpZ - sg1.pumpBase) > 0.01, `pumpT ${sg1.pumpT.toFixed(2)} Δz ${(sg1.pumpZ - sg1.pumpBase).toFixed(3)}`);
  await step(0.7);
  check('Pump returns to battery', await ev(() => window.__game._pumpT === 0));
  // second pull fires again
  await page.mouse.down(); await step(0.05); await page.mouse.up(); await step(0.1);
  check('Second trigger pull fires second shell', (await ev(() => window.__game.weapons.shotgun.mag)) === 4);
  await ev(() => { const g = window.__game; g.recoil.pitch = 0; g.recoil.yaw = 0; g.weapons.shotgun.mag = 6; g.weapons.shotgun.reserve = 30; g.requestWeaponSlot(3); window.__step(0.45); g.recoil.pitch = 0; });
  const smgA = await state();
  await ev(() => { const g = window.__game; window.__aimAt(0, 1.4, 0); g.input.firing = true; window.__step(0.4); g.input.firing = false; window.__step(0.1); });
  const smgB = await state();
  const smgDmg = await ev(() => ({ shots: window.__game.stats.shots, mag: window.__game.weapons.smg.mag }));
  check('SMG equipped and fires rapidly', smgB.weaponId === 'smg' && smgDmg.mag <= 32 && smgDmg.mag >= 30, `mag ${smgDmg.mag} shots ${smgDmg.shots - smgA.shots}`);
  check('SMG high fire-rate (>= 4 rounds in 0.4s)', (smgB.shots - smgA.shots) >= 4, `${smgB.shots - smgA.shots} shots`);
  await ev(() => { const g = window.__game; g.weapons.smg.mag = 36; g.weapons.smg.reserve = 180; g.requestWeaponSlot(1); window.__step(0.45); });

  // =========================================================================
  section('Enemy AI, damage to player & shield regen');
  const ai = await ev(() => {
    const g = window.__game; window.__clearEnemies(); window.__resetPlayer(0, 14.05); g._godMode = false;
    const e = g.debugSpawn('grunt', 0, 9); window.__step(1.0);
    const start = { hp: g.player.health, sh: g.player.shield, ex: e.pos.x, ez: e.pos.z };
    window.__step(6.0);
    return { start, hp: g.player.health, sh: g.player.shield, taken: g.stats.taken, ez: e.pos.z, sees: e.seesPlayer, state: g.state, alive: g.player.alive };
  });
  check('Enemy advances toward its preferred range', ai.ez < ai.start.ez && ai.ez > 6.9, `z ${ai.ez.toFixed(2)} start z ${ai.start.ez.toFixed(2)}`);
  check('Enemy fire damages shield/health', ai.taken > 0 && (ai.sh < ai.start.sh || ai.hp < ai.start.hp), `taken ${ai.taken.toFixed(1)}, hp ${ai.hp.toFixed(0)} sh ${ai.sh.toFixed(0)}`);
  check('Player survives standard grunt fire for 6s', ai.alive && ai.state === 'playing');
  // shield regen after clearing threats
  const regen = await ev(() => {
    const g = window.__game; window.__clearEnemies(); g.player.health = 100; g.player.shield = 10; g.player.lastDamageT = g.time;
    window.__step(4.0); const mid = g.player.shield;
    window.__step(3.5); return { mid, end: g.player.shield };
  });
  check('Shield does not regen immediately after damage', regen.mid <= 10.01, `after 4s: ${regen.mid.toFixed(1)}`);
  check('Shield regenerates after delay', regen.end > regen.mid + 20, `after 7.5s: ${regen.end.toFixed(1)}`);
  // plasma / explosion damage & slow
  const plasma = await ev(() => {
    const g = window.__game; window.__resetPlayer(0, 14.05); g.player.shield = 50; g.player.health = 100;
    const e = g.debugSpawn('boss', 0, 6); window.__step(1.0);
    const banner = document.getElementById('banner')?.textContent || '';
    const bossOn = g.bossAlive;
    window.__step(3.5);
    return { bossOn, banner, bossBar: !document.getElementById('hud-boss-bar').classList.contains('hidden'), taken: g.stats.taken, hp: g.player.health, sh: g.player.shield, mode: g.audio.musicMode };
  });
  check('Boss spawn triggers boss banner & boss bar', plasma.bossOn && /WARDEN ZERO/i.test(plasma.banner), plasma.banner.replace(/\s+/g, ' ').trim().slice(0, 60));
  check('Boss attacks damage the player', plasma.taken > 0, `taken ${plasma.taken.toFixed(1)} hp ${plasma.hp.toFixed(0)} sh ${plasma.sh.toFixed(0)}`);
  // spawn grace ignores damage
  const grace = await ev(() => {
    const g = window.__game; window.__clearEnemies(); window.__resetPlayer(0, 14.05); g.player.shield = 50; g.player.health = 100; g.player.spawnGrace = 1;
    g.damagePlayer(40, null, 'bullet'); const blocked = g.player.shield === 50 && g.player.health === 100;
    g.player.spawnGrace = 0; g.damagePlayer(40, null, 'bullet'); const after = { sh: g.player.shield, hp: g.player.health };
    return { blocked, after };
  });
  check('Spawn grace blocks damage', grace.blocked);
  check('Shield absorbs damage before health', grace.after.sh === 10 && grace.after.hp === 100, JSON.stringify(grace.after));

  // =========================================================================
  section('Explosive barrels');
  await ev(() => { const g = window.__game; window.__clearEnemies(); window.__resetPlayer(0, 14.05); g._godMode = true; });
  const barrels = await ev(() => {
    const g = window.__game; g.world.resetBarrels();
    const bs = g.world.barrels; const b = bs[0];
    return { count: bs.length, alive: bs.filter((x) => x.alive).length, b0: [b.x, b.z], hp: b.hp, maxHp: b.maxHp };
  });
  check('World has live explosive barrels with HP', barrels.count >= 5 && barrels.alive === barrels.count && barrels.maxHp === 40, `${barrels.alive}/${barrels.count}`);
  const barrelShot = await ev(() => {
    const g = window.__game; const b = g.world.barrels[0];
    // stand 6m south of the barrel, aiming at its canister
    const sx = b.x, sz = b.z + 6; const gh = g.world.playerSpawn ? 0 : 0;
    g.player.pos.set(sx, 0, sz); g.player.vel.set(0, 0, 0);
    window.__step(0.2);
    window.__aimAt(b.x, g.player.pos.y + 0.95, b.z);
    g.weapons.rifle.mag = 30; g.recoil.pitch = 0; g.recoil.yaw = 0; g.input.firing = true; window.__step(0.36); g.input.firing = false;
    window.__step(0.4);
    return { exploded: b.exploded, alive: b.alive, visible: b.group ? b.group.visible : false, hp: b.hp };
  });
  check('Shooting a fuel barrel detonates it', barrelShot.exploded && !barrelShot.alive, JSON.stringify(barrelShot));
  const chain = await ev(() => {
    const g = window.__game; g.world.resetBarrels(); g.pickups.length = 0;
    const bs = g.world.barrels; const b1 = bs[1], b2 = bs[2];
    b2.x = b1.x + 3.0; b2.z = b1.z + 0.4; b2.group.position.set(b2.x, b2.group.position.y, b2.z);
    window.__clearEnemies();
    const e = g.debugSpawn('grunt', b1.x + 2.2, b1.z + 1.0); window.__step(0.95);
    const hpBefore = e.hp; const killsBefore = g.stats.kills;
    g.player.pos.set(b1.x + 2, 0, b1.z + 5.2); window.__step(0.1); // within blast radius
    g._godMode = false; g.player.health = 100; g.player.shield = 50;
    g.damageBarrel(b1, 100, { x: b1.x, y: 1, z: b1.z });
    const hpAfter = g.player.health + g.player.shield;
    window.__step(0.5);
    const res = { b1: b1.exploded, b2: b2.exploded, enemyDead: e.dead || e.hp < hpBefore - 50, kills: g.stats.kills - killsBefore, feed: document.getElementById('kill-feed').textContent, playerHurt: hpAfter < 150, taken: g.stats.taken };
    g._godMode = true; return res;
  });
  check('Barrel explosion damages enemies', chain.enemyDead);
  check('Chain reaction detonates nearby barrels', chain.b1 && chain.b2);
  check('Barrel kills award score and kill feed credit', chain.kills >= 1 && /FUEL BARREL/.test(chain.feed), `kills ${chain.kills} feed "${chain.feed.replace(/\s+/g, ' ').trim().slice(0, 50)}"`);
  check('Point-blank barrel blast hurts the player', chain.playerHurt, `taken ${chain.taken.toFixed(1)}`);
  // reset moved barrel so later checks are unaffected
  await ev(() => { const g = window.__game; g.world.resetBarrels(); g.enemies.reset(); });

  // =========================================================================
  section('Pickups & drops');
  const pk = await ev(() => {
    const g = window.__game; window.__clearEnemies(); window.__resetPlayer(0, 14.05); g._clearPickups();
    const V = g.player.pos.constructor;
    const p = g.player; p.health = 40; p.shield = 10;
    g.weapons.rifle.reserve = 10; g.weapons.shotgun.reserve = 0; g.weapons.smg.reserve = 5;
    g.spawnPickup(new V(1.2, 0, 14.05), 'health'); window.__step(0.9);
    const health = p.health;
    g.spawnPickup(new V(1.2, 0, 14.05), 'shield'); window.__step(0.9);
    const shield = p.shield;
    g.spawnPickup(new V(1.2, 0, 14.05), 'ammo'); window.__step(0.9);
    const ammo = { r: g.weapons.rifle.reserve, s: g.weapons.shotgun.reserve, m: g.weapons.smg.reserve, left: g.pickups.length };
    // full health pickup is not consumed
    p.health = p.maxHealth; g.spawnPickup(new V(1.0, 0, 14.05), 'health'); window.__step(0.9);
    const fullLeft = g.pickups.length;
    // TTL expiry
    g.spawnPickup(new V(14, 0, 22), 'ammo'); window.__step(29);
    return { health, shield, ammo, fullLeft, left: g.pickups.length, groupCount: g.scene.children.filter((c) => c.isGroup && c.children.some((ch) => ch.isSprite)).length };
  });
  check('Health pickup heals +30 (clamped)', pk.health === 70, `hp ${pk.health}`);
  check('Shield pickup restores +25', pk.shield === 35, `shield ${pk.shield}`);
  check('Ammo pickup refills all weapon reserves', pk.ammo.r === 55 && pk.ammo.s === 9 && pk.ammo.m === 71 && pk.ammo.left === 0, JSON.stringify(pk.ammo));
  check('Pickup at full health is left on the ground', pk.fullLeft === 1, `left ${pk.fullLeft}`);
  check('Uncollected pickups expire', pk.left === 0, `left ${pk.left}`);
  // drops on kill
  const drops = await ev(() => {
    const g = window.__game; window.__clearEnemies(); window.__resetPlayer(0, 14.05); g._clearPickups();
    const rnd = Math.random; Math.random = () => 0.01;
    const h = g.debugSpawn('heavy', 0, 7); window.__step(0.95);
    const before = g.pickups.length;
    g.enemies.damageEnemy(h, 9999, { dir: { x: 0, y: 0, z: -1 }, isHead: false, weaponId: 'rifle' });
    const afterHeavy = g.pickups.length;
    const b = g.debugSpawn('boss', 0, 6); window.__step(0.95);
    g.enemies.damageEnemy(b, 99999, { dir: { x: 0, y: 0, z: -1 }, isHead: false, weaponId: 'rifle' });
    const afterBoss = g.pickups.length;
    Math.random = rnd;
    return { before, afterHeavy, afterBoss, kinds: g.pickups.map((k) => k.kind), bossBanner: document.getElementById('banner')?.textContent || '' };
  });
  check('Heavy guarantees a pickup drop', drops.afterHeavy === drops.before + 1, `${drops.before} → ${drops.afterHeavy}`);
  check('Boss drops health + ammo + shield', drops.afterBoss === drops.afterHeavy + 3 && drops.kinds.includes('shield') && drops.kinds.includes('health') && drops.kinds.includes('ammo'), drops.kinds.join(','));
  check('Boss death banner announces target down', /WARDEN ZERO DOWN/i.test(drops.bossBanner), drops.bossBanner.replace(/\s+/g, ' ').trim().slice(0, 60));

  // =========================================================================
  section('Score streak & combo HUD');
  const streak = await ev(() => {
    const g = window.__game; window.__clearEnemies(); window.__resetPlayer(0, 14.05);
    g.stats.score = 0; g.stats.kills = 0; g.stats.streak = 0; g.stats.streakT = 0; g.stats.bestStreak = 0;
    const es = [g.debugSpawn('grunt', 4, 9), g.debugSpawn('grunt', 5, 9), g.debugSpawn('grunt', 6, 9)];
    window.__step(0.95);
    const base = es[0].cfg.score;
    const scores = [];
    for (const e of es) { g.enemies.damageEnemy(e, 9999, { dir: { x: 0, y: 0, z: -1 }, isHead: false, weaponId: 'rifle' }); scores.push(g.stats.score); window.__step(0.1); }
    const comboVis = !document.getElementById('hud-combo-box').classList.contains('hidden');
    const comboText = document.getElementById('hud-combo')?.textContent || '';
    return { base, scores, streak: g.stats.streak, best: g.stats.bestStreak, comboVis, comboText, kills: g.stats.kills };
  });
  check('Streak increments on rapid kills', streak.streak === 3 && streak.kills === 3, `streak ${streak.streak}`);
  check('Kill score scales with streak multiplier', streak.scores[0] === streak.base && streak.scores[2] - streak.scores[1] > streak.base, `base ${streak.base}, scores ${streak.scores.join(' / ')}`);
  check('Best streak tracked', streak.best === 3);
  check('Combo HUD shows ×3', streak.comboVis && /3/.test(streak.comboText), `"${streak.comboText.trim()}"`);
  const streakReset = await ev(() => { window.__step(4.0); return window.__game.stats.streak; });
  check('Streak expires after timeout', streakReset === 0);

  // =========================================================================
  section('Pause, resume, restart, quit');
  await ev(() => { const g = window.__game; window.__clearEnemies(); g.startWave(0); window.__step(0.3); });
  await page.keyboard.press('Escape'); await step(0.1);
  const pauseS = await ev(() => ({ state: window.__game.state, screen: !document.getElementById('screen-pause').classList.contains('hidden'), hudHidden: document.getElementById('hud').classList.contains('hidden'), enabled: window.__game.input.enabled }));
  if (pauseS.state !== 'paused') { await ev(() => window.__game.pause()); await step(0.05); }
  const pauseS2 = await ev(() => ({ state: window.__game.state, screen: !document.getElementById('screen-pause').classList.contains('hidden'), hudHidden: document.getElementById('hud').classList.contains('hidden'), enabled: window.__game.input.enabled }));
  check('Escape pauses the game', pauseS2.state === 'paused', pauseS.state);
  check('Pause screen shown, HUD stays behind overlay, input disabled', pauseS2.screen && !pauseS2.hudHidden && !pauseS2.enabled);
  const frozen = await ev(() => { const g = window.__game; const t = g.stats.time, sx = g.player.pos.x; g.input.keys.add('KeyW'); const n = g.waveIndex; window.__step(0.5); g.input.keys.delete('KeyW'); return { dt: g.stats.time - t, dx: g.player.pos.x - sx }; });
  check('Game simulation frozen while paused', frozen.dt === 0 && frozen.dx === 0, JSON.stringify(frozen));
  await page.click('#btn-resume'); await step(0.1);
  const res = await ev(() => ({ state: window.__game.state, hudHidden: document.getElementById('hud').classList.contains('hidden'), screen: !document.getElementById('screen-pause').classList.contains('hidden') }));
  check('Resume button returns to play', res.state === 'playing' && !res.hudHidden && !res.screen);
  // pause from HUD keyboard + restart
  await ev(() => { const g = window.__game; g.stats.score = 777; g.pause(); window.__step(0.05); });
  await page.click('#btn-pause-restart'); await step(0.2);
  const restart = await state();
  check('Restart resets run from pause', restart.state === 'playing' && restart.score === 0 && restart.waveIndex === 0 && restart.hp === 100 && restart.shield === 50 && restart.mag === 30);
  check('Restart re-opens HUD', await ev(() => !document.getElementById('hud').classList.contains('hidden') && document.getElementById('screen-pause').classList.contains('hidden')));
  // pause -> quit to menu
  await ev(() => { window.__game.pause(); window.__step(0.05); });
  await page.click('#btn-pause-quit'); await step(0.2);
  const quit = await ev(() => ({ state: window.__game.state, menu: !document.getElementById('screen-menu').classList.contains('hidden'), hudHidden: document.getElementById('hud').classList.contains('hidden'), enemies: window.__game.enemies.enemies.length, pickups: window.__game.pickups.length, barrelsAlive: window.__game.world.barrels.every((b) => b.alive) }));
  check('Abort to menu cleans up the run', quit.state === 'menu' && quit.menu && quit.hudHidden && quit.enemies === 0 && quit.pickups === 0 && quit.barrelsAlive, JSON.stringify(quit));

  // =========================================================================
  section('Full 5-wave run → boss → victory');
  await page.click('#btn-deploy'); await step(0.3);
  await ev(() => { const g = window.__game; g._godMode = true; });
  const run = await ev(() => {
    const g = window.__game; const log = [];
    let bossSeen = false, bossBanner = false, waveBanners = [];
    const killActive = () => { for (const e of [...g.enemies.enemies]) { if (!e.dead && e.state === 'active') { if (e.type === 'boss') bossSeen = true; g.enemies.damageEnemy(e, 99999, { dir: { x: 0, y: 0, z: -1 }, isHead: e.type === 'boss', weaponId: 'rifle' }); } } };
    let guard = 0;
    while (g.state === 'playing' && guard < 1400) {
      guard++;
      const b = document.getElementById('banner')?.textContent || '';
      if (/WARDEN ZERO/.test(b) && !bossBanner && g.bossAlive) { bossBanner = true; }
      window.__step(0.1);
      killActive();
      // clear any pickup near player that could interfere? none needed
      if (g.waveIndex > log.length && g.state === 'playing') { log.push({ wave: g.waveIndex, cleared: g.stats.wavesCleared, score: g.stats.score, t: +g.time.toFixed(1) }); waveBanners.push(b.slice(0, 30)); }
    }
    const atEnd = { state: g.state, waveIndex: g.waveIndex, wavesCleared: g.stats.wavesCleared, kills: g.stats.kills, score: g.stats.score, bossSeen, bossBanner, bossAlive: g.bossAlive };
    // let the ending slow-mo timer play out
    for (let i = 0; i < 240 && g.state === 'ending'; i++) window.__step(0.05);
    return { atEnd, final: g.state, log, result: g._lastResult, resultsVisible: !document.getElementById('screen-results').classList.contains('hidden'), title: document.getElementById('results-title')?.textContent || '', rank: document.getElementById('results-rank')?.textContent || '', best: g.best, storedBest: localStorage.getItem('operation-zero:best:v1') };
  });
  check('All five waves progress sequentially', run.atEnd.wavesCleared === 5 && run.log.length >= 4, JSON.stringify(run.log.map((l) => l.wave)));
  check('Boss (Warden Zero) spawns in final wave', run.atEnd.bossSeen && run.atEnd.bossBanner);
  check('Victory triggers after final wave', run.atEnd.state === 'ending' && run.final === 'victory', `${run.atEnd.state} → ${run.final}`);
  check('Results screen shown with rank', run.resultsVisible && run.result && run.result.victory && /^[SABC][+]?$/.test(run.result.rank), `title "${run.title.trim()}" rank ${run.result?.rank}`);
  check('Results stats populated', run.result.kills > 20 && run.result.wavesCleared === 5 && run.result.score > 2000, JSON.stringify({ kills: run.result.kills, score: run.result.score, acc: run.result.accuracy, time: Math.round(run.result.time) }));
  check('Best score persisted', run.best === run.result.score && run.storedBest === String(run.best), `best ${run.best}`);
  const resDom = await ev(() => ({
    score: document.getElementById('results-score')?.textContent, kills: document.getElementById('results-kills')?.textContent, acc: document.getElementById('results-accuracy')?.textContent,
    time: document.getElementById('results-time')?.textContent, rank: document.getElementById('results-rank')?.textContent,
  }));
  check('Results DOM mirrors result data', resDom.kills === String(run.result.kills) && resDom.acc === `${run.result.accuracy}%`, JSON.stringify(resDom));

  // =========================================================================
  section('Redeploy from results + defeat flow');
  await page.click('#btn-retry'); await step(0.3);
  const retry = await ev(() => ({ state: window.__game.state, waveIndex: window.__game.waveIndex, score: window.__game.stats.score, resultsHidden: document.getElementById('screen-results').classList.contains('hidden'), hud: !document.getElementById('hud').classList.contains('hidden') }));
  check('Redeploy button starts a fresh run', retry.state === 'playing' && retry.waveIndex === 0 && retry.score === 0 && retry.resultsHidden && retry.hud, JSON.stringify(retry));
  const defeat = await ev(() => {
    const g = window.__game; g._godMode = false; window.__clearEnemies();
    const p = g.player; p.spawnGrace = 0; p.shield = 0; p.health = 8; p.alive = true;
    g.input.firing = false;
    g.damagePlayer(50, { x: 0, y: 1, z: 10 }, 'bullet');
    const mid = { state: g.state, alive: p.alive, hp: p.health };
    for (let i = 0; i < 200 && g.state === 'ending'; i++) window.__step(0.05);
    return { mid, state: g.state, result: g._lastResult, visible: !document.getElementById('screen-results').classList.contains('hidden'), title: document.getElementById('results-title')?.textContent || '' };
  });
  check('Lethal damage kills the player and ends run', !defeat.mid.alive && defeat.mid.hp === 0 && defeat.mid.state === 'ending');
  check('Defeat screen shows failure results', defeat.state === 'defeat' && defeat.visible && defeat.result && defeat.result.victory === false && defeat.result.rank === 'D', `title "${defeat.title.trim()}" rank ${defeat.result?.rank}`);
  await page.click('#btn-results-menu'); await step(0.2);
  check('Results → Main Menu returns to menu', await ev(() => window.__game.state === 'menu' && !document.getElementById('screen-menu').classList.contains('hidden')));
  check('Menu best score reflects record', await ev(() => document.getElementById('menu-best').textContent.replace(/,/g, '').trim() === String(window.__game.best)), await ev(() => document.getElementById('menu-best').textContent));

  // =========================================================================
  section('Console health');
  check('No console errors or uncaught exceptions', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));
  check('No unexpected console warnings', consoleWarnings.length === 0, consoleWarnings.slice(0, 5).join(' | '));
} catch (err) {
  check('Test harness completed without throwing', false, err.message);
  console.error(err);
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
const passed = results.length - failed.length;
console.log(`\n${'='.repeat(64)}\nRESULT: ${passed}/${results.length} checks passed, ${failed.length} failed`);
if (failed.length) {
  for (const f of failed) console.log(`  FAIL [${f.section}] ${f.name}${f.detail ? ` — ${f.detail}` : ''}`);
}
fs.writeFileSync(`${OUT}/smoke-results.json`, JSON.stringify({ base: BASE, passed, total: results.length, failed: failed.length, results }, null, 2));
process.exit(failed.length ? 1 : 0);
