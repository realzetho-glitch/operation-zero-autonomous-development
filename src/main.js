import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/900.css';
import '@fontsource/lilita-one/400.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';

import './styles/base.css';
import './styles/menu.css';
import './styles/hud.css';

import { AudioEngine } from './game/audio.js';
import { Game } from './game/game.js';

const loadingText = (t) => {
  const el = document.getElementById('loading-text');
  if (el) el.textContent = t;
};
const loadingFill = (p) => {
  const el = document.getElementById('loading-fill');
  if (el) el.style.width = `${p}%`;
};

function boot() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  const audio = new AudioEngine();

  loadingFill(32);
  loadingText('CALIBRATING WEAPONS…');

  let game;
  try {
    game = new Game(canvas, audio);
  } catch (err) {
    console.error('[OPERATION ZERO] Failed to start:', err);
    loadingText('WEBGL UNAVAILABLE — ENABLE HARDWARE ACCELERATION AND RELOAD');
    const box = document.querySelector('.loading-inner');
    if (box) {
      const msg = document.createElement('div');
      msg.style.cssText = 'max-width:420px;text-align:center;font-size:15px;color:#ffb3a8;line-height:1.4';
      msg.textContent = String(err && err.message ? err.message : err);
      box.appendChild(msg);
    }
    return;
  }

  window.__game = game;
  window.__oz = { game, audio };

  loadingFill(68);
  loadingText('DEPLOYING VANGUARD…');

  // Wait two rendered frames so the first shader compile & world upload finish
  // behind the loading curtain, then reveal the menu.
  let frames = 0, revealed = false;
  const reveal = () => {
    if (revealed) return;
    frames++;
    if (frames < 3) { requestAnimationFrame(reveal); return; }
    revealed = true;
    loadingFill(100);
    loadingText('READY');
    game.hud.hideLoading();
    document.body.classList.add('ready');
  };
  requestAnimationFrame(reveal);
  // Fallback for throttled/headless renderers where rAF stalls: never leave the curtain up.
  setTimeout(() => {
    if (!revealed) { frames = 3; reveal(); }
  }, 900);

  // Global error surface (also surfaced in the test harness)
  window.addEventListener('error', (e) => {
    if (e && e.message) console.error('[warn] window error:', e.message);
  });
  window.addEventListener('unhandledrejection', (e) => {
    if (e && e.reason) console.error('[warn] unhandled rejection:', e.reason);
  });
  window.addEventListener('keydown', (e) => {
    // F11-like convenience: F toggles fullscreen when not typing
    if (e.code === 'KeyF' && e.altKey) game.toggleFullscreen();
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
