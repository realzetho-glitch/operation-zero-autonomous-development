#!/usr/bin/env node
// OPERATION ZERO — flow audit: loading -> main menu -> deploy -> gameplay
// Boots the game, checks the menu/HUD transition, the DEPLOY button, and
// that no console errors/uncaught exceptions occur.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
page.setDefaultTimeout(30000);
await page.goto('http://127.0.0.1:5173/?quality=low', { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__game, null, { timeout: 20000 });
const check = (n, c, d = '') => console.log(`${c ? '  ✓' : '  ✗'} ${n}${d ? '  — ' + d : ''}`);

// 1. menu visible, HUD hidden, loading dismissed
const boot = await page.evaluate(() => {
  const g = window.__game;
  g.hud.hideLoading();
  document.body.classList.add('ready');
  window.__step = (sec) => { const n = Math.max(1, Math.round(sec * 60)); for (let i = 0; i < n; i++) { g.time += 1 / 60; g._tick(1 / 60, performance.now() / 1000); } };
  return {
    menuHidden: document.getElementById('screen-menu').classList.contains('hidden'),
    hudHidden: document.getElementById('hud').classList.contains('hidden'),
    loadingDone: document.getElementById('loading').classList.contains('done'),
    state: g.state,
    gl2: g.renderer.capabilities.isWebGL2 === true,
    viewModels: Object.keys(g.viewmodels).join(','),
    player: !!g.player, world: !!g.world, enemies: !!g.enemies,
  };
});
check('Menu visible', !boot.menuHidden);
check('HUD hidden on menu', boot.hudHidden);
check('Loading curtain dismissed', boot.loadingDone);
check('Boot state is menu', boot.state === 'menu');
check('WebGL 2 context', boot.gl2);
check('Viewmodel scenes initialized (rifle/shotgun/smg)', boot.viewModels === 'rifle,shotgun,smg', boot.viewModels);

// 2. deploy: menu hides, HUD shows, gameplay state
await page.click('#btn-deploy');
await page.waitForTimeout(300);
const dep = await page.evaluate(() => {
  const g = window.__game;
  return {
    state: g.state,
    menuHidden: document.getElementById('screen-menu').classList.contains('hidden'),
    hudHidden: document.getElementById('hud').classList.contains('hidden'),
    weaponId: g.weaponId,
    viewmodelRifle: g.viewmodels.rifle.root.visible,
    playerRigHidden: !g.playerRig.root.visible,
  };
});
check('Deploy starts a run (state=playing)', dep.state === 'playing', dep.state);
check('Menu hidden after deploy', dep.menuHidden);
check('HUD shown after deploy', !dep.hudHidden);
check('Rifle viewmodel visible in FPS', dep.viewmodelRifle);
check('Player rig hidden in FPS', dep.playerRigHidden);

// 3. V toggles to TPS, V back
await page.keyboard.press('KeyV');
await page.evaluate(() => window.__step(0.3));
const tps = await page.evaluate(() => ({ mode: window.__game.cameraMode, rig: window.__game.playerRig.root.visible, vm: window.__game.viewmodels[window.__game.weaponId].root.visible }));
check('V switches to third person (rig visible, viewmodel hidden)', tps.mode === 'tps' && tps.rig && !tps.vm, tps.mode);
await page.keyboard.press('KeyV');
await page.evaluate(() => window.__step(0.3));
const fps = await page.evaluate(() => ({ mode: window.__game.cameraMode, vm: window.__game.viewmodels[window.__game.weaponId].root.visible }));
check('V switches back to first person (viewmodel visible)', fps.mode === 'fps' && fps.vm);

check('No console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await browser.close();
process.exit(errs.length ? 1 : 0);
