#!/usr/bin/env node
// ===========================================================================
// OPERATION ZERO — visual capture suite
// Captures deterministic screenshots of every screen/state on desktop and
// tablet layouts. Software GL (SwiftShader) cannot sustain 60fps, so frames
// are advanced manually (__step) and rendered once per shot (__draw).
// Usage: node tests/visual.mjs [baseURL]
// ===========================================================================
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.argv[2] || process.env.URL || 'http://127.0.0.1:5173/';
const OUT = process.env.OUT || 'tests/artifacts';
fs.mkdirSync(OUT, { recursive: true });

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

const logs = [];
async function openPage(ctxOpts) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.setDefaultTimeout(180000);
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/PCFSoftShadowMap/.test(m.text()))) logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  return { ctx, page };
}

async function boot(page, query) {
  await page.goto(BASE + query, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__game, null, { timeout: 30000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.hud.hideLoading();
    document.body.classList.add('ready');
    g._skipRender = true;
    let s = 0x51A7;
    Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    window.__step = (sec) => {
      const n = Math.max(1, Math.round(sec * 60));
      for (let i = 0; i < n; i++) { g.time += 1 / 60; g._tick(1 / 60, performance.now() / 1000); }
    };
    window.__draw = () => { g._skipRender = false; g.render(); g._skipRender = true; };
  });
}

async function shot(page, name) {
  const t0 = Date.now();
  await page.evaluate(() => window.__draw());
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`  captured ${name}.png (${Date.now() - t0} ms)`);
}

// ---------------------------------------------------------------------------
// 1. Desktop 1280×720
// ---------------------------------------------------------------------------
{
  const { ctx, page } = await openPage({ viewport: { width: 1280, height: 720 } });
  await boot(page, '?quality=low&difficulty=soldier');
  console.log('Desktop 1280x720');
  await page.waitForTimeout(500); // entrance transitions
  await shot(page, '01-menu');

  await page.click('#btn-open-settings');
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/02-settings.png` });
  console.log('  captured 02-settings.png');
  await page.click('#screen-settings .modal-close');
  await page.click('#btn-open-manual');
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/03-manual.png` });
  console.log('  captured 03-manual.png');
  await page.evaluate(() => window.__game.hud.closeModal());

  await page.click('#btn-deploy');
  await page.evaluate(() => {
    const g = window.__game;
    g._godMode = true;
    g.enemies.reset(); g.enemies.waveActive = false; g.nextWaveTimer = 0;
    document.getElementById('banner')?.classList.remove('show');
    g.player.pos.set(0, 0, 14.05); g.player.vel.set(0, 0, 0);
    g.player.yaw = -0.1; g.player.pitch = -0.035;
    const e1 = g.debugSpawn('grunt', -2.2, 7.2);
    const e2 = g.debugSpawn('trooper', 1.2, 6.0);
    const e3 = g.debugSpawn('heavy', 3.6, 8.2);
    g.debugSpawn('grunt', -4.2, 5.0);
    window.__step(1.25);
    g.player.yaw = -0.16; g.player.pitch = -0.04;
    window.__step(0.2);
  });
  await shot(page, '04-gameplay-fps');

  await page.evaluate(() => {
    const g = window.__game;
    g.player.yaw = -0.1; g.player.pitch = -0.02; g.recoil.pitch = 0; g.recoil.yaw = 0; g.recoil.vis = 0;
    g.input.firing = true; g.input.fireEdge = true;
    window.__step(0.07);
  });
  await shot(page, '05-firing-fps');
  await page.evaluate(() => { const g = window.__game; g.input.firing = false; window.__step(0.3); });

  await page.evaluate(() => {
    const g = window.__game;
    g.weapons.rifle.mag = 7;
    g.input.actions.reload = true;
    window.__step(0.6);
  });
  await shot(page, '06-reload-fps');
  await page.evaluate(() => { window.__step(1.6); });

  await page.evaluate(() => {
    const g = window.__game;
    g.input.mouseAds = true;
    window.__step(0.75);
  });
  await shot(page, '07-ads-fps');
  await page.evaluate(() => { const g = window.__game; g.input.mouseAds = false; window.__step(0.5); });

  // TPS
  await page.evaluate(() => {
    const g = window.__game;
    g.toggleCamera();
    g.player.yaw = -0.08; g.player.pitch = -0.02;
    window.__step(0.5);
    g.player.pitch = -0.02;
    g.input.firing = true; g.input.fireEdge = true;
    window.__step(0.06);
  });
  await shot(page, '08-tps-firing');
  await page.evaluate(() => { const g = window.__game; g.input.firing = false; });

  // shotgun viewmodel
  await page.evaluate(() => {
    const g = window.__game;
    g.toggleCamera();
    g.requestWeaponSlot(2);
    window.__step(0.55);
    g.player.yaw = -0.06; g.player.pitch = -0.03;
    g.input.firing = true; g.input.fireEdge = true;
    window.__step(0.09);
  });
  await shot(page, '09-shotgun');
  await page.evaluate(() => { const g = window.__game; g.input.firing = false; window.__step(0.8); g.requestWeaponSlot(3); window.__step(0.55); g.input.mouseAds = true; window.__step(0.7); });
  await shot(page, '10-smg-ads');
  await page.evaluate(() => { const g = window.__game; g.input.mouseAds = false; window.__step(0.4); g.requestWeaponSlot(1); window.__step(0.55); });

  // boss wave
  await page.evaluate(() => {
    const g = window.__game;
    g.enemies.enemies.length && g.enemies.reset();
    g.enemies.waveActive = false; g.nextWaveTimer = 0;
    g.player.pos.set(0, 0, 14.05); g.player.vel.set(0, 0, 0); g.player.yaw = 0; g.player.pitch = 0.02;
    g.debugSpawn('boss', 0.2, 4.6);
    g.debugSpawn('trooper', -4.0, 8.0);
    g.debugSpawn('grunt', 4.4, 8.5);
    window.__step(1.6);
    g.player.yaw = 0; g.player.pitch = 0.06;
    window.__step(0.2);
  });
  await shot(page, '11-boss-wave');

  // pause overlay
  await page.evaluate(() => { window.__game.pause(); window.__step(0.05); });
  await page.waitForTimeout(350);
  await page.evaluate(() => window.__draw());
  await page.screenshot({ path: `${OUT}/12-pause.png` });
  console.log('  captured 12-pause.png');
  await page.evaluate(() => { window.__game.resume(); window.__step(0.1); });

  // victory results
  await page.evaluate(() => {
    const g = window.__game;
    g.stats.shots = 412; g.stats.hits = 251; g.stats.kills = 34; g.stats.headshots = 9;
    g.stats.damage = 4820; g.stats.taken = 286; g.stats.score = 8120; g.stats.bestStreak = 7; g.stats.time = 384;
    g.finishRun(true);
    window.__step(0.05);
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__draw());
  await page.screenshot({ path: `${OUT}/13-results-victory.png` });
  console.log('  captured 13-results-victory.png');

  await page.evaluate(() => {
    const g = window.__game;
    g.stats.kills = 11; g.stats.headshots = 2; g.stats.score = 1640; g.stats.time = 96; g.stats.wavesCleared = 2;
    g.finishRun(false);
    window.__step(0.05);
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__draw());
  await page.screenshot({ path: `${OUT}/14-results-defeat.png` });
  console.log('  captured 14-results-defeat.png');
  await ctx.close();
}

// ---------------------------------------------------------------------------
// 2. Tablet landscape 1280×800 with touch layer
// ---------------------------------------------------------------------------
{
  const { ctx, page } = await openPage({ viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await boot(page, '?quality=low&touch=1');
  console.log('Tablet 1280x800 (touch)');
  await page.waitForTimeout(500);
  await shot(page, '20-tablet-menu');
  await page.tap('#btn-deploy');
  await page.evaluate(() => {
    const g = window.__game;
    g._godMode = true;
    g.enemies.reset(); g.enemies.waveActive = false; g.nextWaveTimer = 0;
    document.getElementById('banner')?.classList.remove('show');
    g.player.pos.set(0, 0, 14.05); g.player.vel.set(0, 0, 0); g.player.yaw = -0.08; g.player.pitch = -0.03;
    g.debugSpawn('grunt', -2.0, 7.2); g.debugSpawn('trooper', 1.6, 6.4); g.debugSpawn('grunt', 4.0, 8.4);
    window.__step(1.25);
    g.player.yaw = -0.1; g.player.pitch = -0.035;
    window.__step(0.2);
  });
  await page.evaluate(() => { const h = document.getElementById('hint'); h && h.classList.add('hidden'); });
  await shot(page, '21-tablet-gameplay');
  await page.evaluate(() => {
    const g = window.__game;
    g.input.usedTouch = true; document.body.classList.add('touch-used');
    g.input.touchAds = true; document.getElementById('btn-ads').classList.add('active');
    window.__step(0.7);
  });
  await shot(page, '22-tablet-ads');
  await page.evaluate(() => {
    const g = window.__game;
    g.input.touchAds = false; document.getElementById('btn-ads').classList.remove('active');
    window.__step(0.4);
    g.toggleCamera();
    window.__step(0.5);
  });
  await shot(page, '23-tablet-tps');
  await ctx.close();
}

// ---------------------------------------------------------------------------
// 3. Small laptop / 1024×640
// ---------------------------------------------------------------------------
{
  const { ctx, page } = await openPage({ viewport: { width: 1024, height: 640 } });
  await boot(page, '?quality=low');
  console.log('Laptop 1024x640');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/30-1024-menu.png` });
  console.log('  captured 30-1024-menu.png');
  await page.click('#btn-deploy');
  await page.evaluate(() => {
    const g = window.__game;
    g._godMode = true;
    g.enemies.reset(); g.enemies.waveActive = false; g.nextWaveTimer = 0;
    document.getElementById('banner')?.classList.remove('show');
    g.player.pos.set(0, 0, 14.05); g.player.yaw = -0.06; g.player.pitch = -0.03;
    g.debugSpawn('grunt', -1.6, 7.2); g.debugSpawn('trooper', 2.0, 6.4);
    window.__step(1.25); window.__step(0.2);
  });
  await page.evaluate(() => { const h = document.getElementById('hint'); h && h.classList.add('hidden'); });
  await shot(page, '31-1024-gameplay');
  await ctx.close();
}

console.log('CONSOLE ISSUES:', logs.length ? '\n' + logs.join('\n') : '(none)');
await browser.close();
process.exit(logs.length ? 1 : 0);
