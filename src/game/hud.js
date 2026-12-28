import { WEAPONS, WEAPON_ORDER, DIFFICULTY, TOTAL_WAVES, GAME_TITLE } from './config.js';
import { clamp, pad2, formatTime, TAU } from './utils.js';
import { terrainHeight } from './world/terrain.js';

const $ = (id) => document.getElementById(id);
const _v = { x: 0, y: 0, z: 0 };

// ---------------------------------------------------------------------------
// HUD + menus + settings. Owns all DOM overlays; Game calls into it.
// ---------------------------------------------------------------------------
export class HUD {
  constructor(game) {
    this.game = game;
    this.cache = {};
    this.el = {};
    for (const id of [
      'hud', 'hud-wave-num', 'hud-wave-title', 'hud-wave-fill', 'hud-enemies-left', 'hud-score', 'hud-kills', 'hud-combo', 'hud-combo-box',
      'hud-boss-bar', 'hud-boss-fill', 'hud-boss-hp', 'hud-time', 'hud-fps', 'hud-fps2', 'hud-draw', 'hud-fps-box',
      'crosshair', 'hitmarker', 'reload-ring', 'rr-fill', 'dmg-indicator', 'dmg-numbers', 'enemy-bars', 'kill-feed',
      'banner', 'banner-kicker', 'banner-title', 'banner-sub', 'hint', 'hint-key', 'hint-text',
      'hud-shield', 'hud-shield-fill', 'hud-health', 'hud-health-fill', 'hud-weapon-class', 'hud-weapon-name', 'hud-weapon-code',
      'hud-ammo', 'hud-reserve', 'hud-camera-mode', 'hud-reload-fill', 'slot-ammo-1', 'slot-ammo-2', 'slot-ammo-3',
      'hud-weapon', 'hud-vitals', 'minimap', 'compass', 'damage-vignette', 'flash-overlay',
      'screen-menu', 'screen-pause', 'screen-results', 'screen-settings', 'screen-manual',
      'menu-best', 'menu-loadout', 'menu-difficulty-grid',
      'pause-sub', 'pause-score', 'pause-kills', 'pause-wave', 'pause-time',
      'results-kicker', 'results-title', 'results-sub', 'results-rank', 'results-score', 'results-best', 'results-waves',
      'results-kills', 'results-headshots', 'results-accuracy', 'results-damage', 'results-taken', 'results-streak', 'results-time',
      'loading', 'loading-fill', 'loading-text',
    ]) this.el[id] = $(id);
    this.cache = {};

    this.mm = this.el.minimap ? this.el.minimap.getContext('2d') : null;
    this.compass = this.el.compass ? this.el.compass.getContext('2d') : null;
    this.bossFillW = 1;
    this.barPool = [];
    this.lastBarT = 0;
    this._buildEnemyBars();
    this._bindUI();
    this._buildLoadout();
    this.syncSettings();
    this.syncDifficulty();
  }

  // ------------------------------------------------------------------ helpers
  set(id, key, value) {
    const ck = key || id;
    if (this.cache[ck] === value) return;
    this.cache[ck] = value;
    const el = this.el[id];
    if (el) el.textContent = value;
  }

  // ------------------------------------------------------------------ screens
  showScreen(name) {
    this.el['screen-menu'].classList.toggle('hidden', name !== 'menu');
    this.el['screen-pause'].classList.toggle('hidden', name !== 'pause');
    this.el['screen-results'].classList.toggle('hidden', name !== 'results');
    this.el.hud.classList.toggle('hidden', !(name === 'hud' || name === 'pause' || name === 'modal'));
    if (name !== 'modal') {
      this.el['screen-settings'].classList.add('hidden');
      this.el['screen-manual'].classList.add('hidden');
    }
    const playing = name === 'hud' || name === 'pause' || name === 'modal';
    document.body.classList.toggle('playing', playing);
  }

  openModal(which) {
    this.el['screen-settings'].classList.toggle('hidden', which !== 'settings');
    this.el['screen-manual'].classList.toggle('hidden', which !== 'manual');
    this.modalFrom = this.game.state;
    if (which === 'settings') this.syncSettings();
    if (this.el['screen-menu'].classList.contains('hidden') === false) {
      // menu visible behind
    }
    if (this.game.state === 'menu') this.el.hud.classList.add('hidden');
    else this.el.hud.classList.remove('hidden');
  }

  closeModal() {
    this.el['screen-settings'].classList.add('hidden');
    this.el['screen-manual'].classList.add('hidden');
    if (this.game.state === 'menu') this.el.hud.classList.add('hidden');
    else if (this.game.state === 'paused') this.el.hud.classList.remove('hidden');
  }

  // ------------------------------------------------------------------ binding
  _bindUI() {
    const g = this.game;
    const click = (id, fn) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('click', (e) => { g.audio.init(); g.audio.uiClick(); fn(e); });
      el.addEventListener('mouseenter', () => g.audio.uiHover());
    };
    click('btn-deploy', () => g.startGame());
    click('btn-open-settings', () => this.openModal('settings'));
    click('btn-open-manual', () => this.openModal('manual'));
    click('btn-resume', () => g.resume());
    click('btn-pause-settings', () => this.openModal('settings'));
    click('btn-pause-restart', () => g.restart());
    click('btn-pause-quit', () => g.quitToMenu());
    click('btn-retry', () => g.restart());
    click('btn-results-menu', () => g.quitToMenu());
    click('btn-fullscreen', () => g.toggleFullscreen());
    click('btn-reset-settings', () => g.resetSettings());
    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      click(`btn-w${i + 1}`, () => g.requestWeaponSlot(i + 1));
    }
    for (const b of document.querySelectorAll('.modal-close')) {
      b.addEventListener('click', () => { g.audio.uiBack(); this.closeModal(); });
    }
    for (const el of document.querySelectorAll('.modal-screen')) {
      el.addEventListener('pointerdown', (e) => { if (e.target === el || e.target.classList.contains('screen-backdrop')) this.closeModal(); });
    }
    // difficulty cards
    const grid = $('difficulty-grid');
    if (grid) {
      for (const card of grid.querySelectorAll('.diff-card')) {
        card.addEventListener('click', () => {
          g.audio.init(); g.audio.uiClick();
          g.applySettings({ difficulty: card.dataset.diff });
          this.syncDifficulty();
        });
      }
    }
    // settings inputs
    const bindRange = (id, valId, fmt, key, scale = 1) => {
      const inp = $(id), val = $(valId);
      if (!inp) return;
      inp.addEventListener('input', () => {
        const v = Number(inp.value);
        g.applySettings({ [key]: v });
        this._rangeFill(inp);
        if (val) val.textContent = fmt(v);
      });
    };
    bindRange('set-sens', 'val-sens', (v) => v.toFixed(2), 'sensitivity');
    bindRange('set-ads-sens', 'val-ads-sens', (v) => v.toFixed(2), 'adsSensitivity');
    bindRange('set-fov', 'val-fov', (v) => `${Math.round(v)}°`, 'fov');
    bindRange('set-master', 'val-master', (v) => `${Math.round(v * 100)}%`, 'master');
    bindRange('set-sfx', 'val-sfx', (v) => `${Math.round(v * 100)}%`, 'sfx');
    bindRange('set-music', 'val-music', (v) => `${Math.round(v * 100)}%`, 'music');
    const bindCheck = (id, key) => {
      const inp = $(id);
      if (!inp) return;
      inp.addEventListener('change', () => g.applySettings({ [key]: inp.checked }));
    };
    bindCheck('set-invert', 'invertY');
    bindCheck('set-shake', 'cameraShake');
    bindCheck('set-fps', 'showFps');
    for (const [id, key] of [['set-quality', 'quality'], ['set-touch', 'touchMode'], ['set-difficulty', 'difficulty']]) {
      const inp = $(id);
      if (!inp) return;
      inp.addEventListener('change', () => {
        g.applySettings({ [key]: inp.value });
        if (key === 'difficulty') this.syncDifficulty();
      });
    }
    // prevent menu buttons from stealing keyboard focus / space activation
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        const modalOpen = !this.el['screen-settings'].classList.contains('hidden') || !this.el['screen-manual'].classList.contains('hidden');
        if (modalOpen) { e.preventDefault(); this.closeModal(); }
      }
    });
  }

  _rangeFill(inp) {
    const min = Number(inp.min), max = Number(inp.max), v = Number(inp.value);
    inp.style.setProperty('--fill', `${((v - min) / (max - min)) * 100}%`);
  }

  _buildLoadout() {
    const wrap = $('menu-loadout');
    if (!wrap) return;
    const icons = { rifle: 'AR-7', shotgun: 'SG-12', smg: 'SMG-9' };
    wrap.innerHTML = WEAPON_ORDER.map((id, i) => {
      const w = WEAPONS[id];
      return `<div class="loadout-item">
        <span class="loadout-icon">${icons[id]}</span>
        <div class="loadout-info"><b>${w.name}</b><span>${w.className} · ${w.description}</span></div>
        <span class="loadout-key">${i + 1}</span>
      </div>`;
    }).join('');
  }

  syncDifficulty() {
    const diff = this.game.settings.difficulty;
    for (const card of document.querySelectorAll('.diff-card')) card.classList.toggle('active', card.dataset.diff === diff);
    const sub = document.querySelector('#btn-deploy .deploy-sub');
    if (sub) {
      const d = DIFFICULTY[diff] || DIFFICULTY.soldier;
      sub.textContent = `${d.name} · ${diff === 'elite' ? 'BRUTAL ASSAULT' : diff === 'recruit' ? 'FIRST DEPLOYMENT' : 'FULL ASSAULT'}`;
    }
    this.syncSettings();
  }

  syncSettings() {
    const s = this.game.settings;
    const set = (id, prop, v) => { const el = $(id); if (el) el[prop] = v; };
    set('set-sens', 'value', s.sensitivity); $('val-sens') && ($('val-sens').textContent = Number(s.sensitivity).toFixed(2));
    set('set-ads-sens', 'value', s.adsSensitivity); $('val-ads-sens') && ($('val-ads-sens').textContent = Number(s.adsSensitivity).toFixed(2));
    set('set-fov', 'value', s.fov); $('val-fov') && ($('val-fov').textContent = `${Math.round(s.fov)}°`);
    set('set-master', 'value', s.master); $('val-master') && ($('val-master').textContent = `${Math.round(s.master * 100)}%`);
    set('set-sfx', 'value', s.sfx); $('val-sfx') && ($('val-sfx').textContent = `${Math.round(s.sfx * 100)}%`);
    set('set-music', 'value', s.music); $('val-music') && ($('val-music').textContent = `${Math.round(s.music * 100)}%`);
    set('set-invert', 'checked', !!s.invertY);
    set('set-shake', 'checked', !!s.cameraShake);
    set('set-fps', 'checked', !!s.showFps);
    set('set-quality', 'value', s.quality);
    set('set-touch', 'value', s.touchMode);
    set('set-difficulty', 'value', s.difficulty);
    for (const id of ['set-sens', 'set-ads-sens', 'set-fov', 'set-master', 'set-sfx', 'set-music']) { const el = $(id); if (el) this._rangeFill(el); }
    if (this.el['hud-fps-box']) this.el['hud-fps-box'].classList.toggle('hidden', !s.showFps);
    // touch class
    const touchOn = s.touchMode === 'on' || (s.touchMode === 'auto' && this.game.input?.touchDetected);
    document.body.classList.toggle('touch', !!touchOn);
    this.syncDifficultyCardsOnly();
  }

  syncDifficultyCardsOnly() {
    const diff = this.game.settings.difficulty;
    for (const card of document.querySelectorAll('.diff-card')) card.classList.toggle('active', card.dataset.diff === diff);
    const sub = document.querySelector('#btn-deploy .deploy-sub');
    if (sub) {
      const d = DIFFICULTY[diff] || DIFFICULTY.soldier;
      sub.textContent = `${d.name} · ${diff === 'elite' ? 'BRUTAL ASSAULT' : diff === 'recruit' ? 'FIRST DEPLOYMENT' : 'FULL ASSAULT'}`;
    }
  }

  setBest(best) {
    if (this.el['menu-best']) this.el['menu-best'].textContent = best > 0 ? best.toLocaleString('en-US') : '—';
  }

  loading(pct, text) {
    if (this.el['loading-fill']) this.el['loading-fill'].style.width = `${pct}%`;
    if (text && this.el['loading-text']) this.el['loading-text'].textContent = text;
  }
  hideLoading() {
    if (this.el.loading) this.el.loading.classList.add('done');
    setTimeout(() => { if (this.el.loading) this.el.loading.style.display = 'none'; }, 700);
  }

  // ------------------------------------------------------------------ enemy bars
  _buildEnemyBars() {
    const wrap = this.el['enemy-bars'];
    if (!wrap) return;
    for (let i = 0; i < 14; i++) {
      const d = document.createElement('div');
      d.className = 'enemy-bar';
      d.innerHTML = '<div class="eb-name"></div><div class="eb-track"><div class="eb-fill"></div></div>';
      wrap.appendChild(d);
      this.barPool.push({ el: d, name: d.querySelector('.eb-name'), fill: d.querySelector('.eb-fill'), key: '' });
    }
  }

  updateEnemyBars(now) {
    // throttle to ~30Hz
    if (now - this.lastBarT < 0.032) return;
    this.lastBarT = now;
    const g = this.game;
    const list = g.enemies ? g.enemies.enemies : [];
    const w = window.innerWidth, h = window.innerHeight;
    let bi = 0;
    for (const e of list) {
      if (bi >= this.barPool.length) break;
      if (e.state !== 'active') continue;
      const boss = e.type === 'boss';
      if (!boss && e.hp >= e.maxHp) continue;
      const s = e.cfg.scale;
      _v.x = e.pos.x; _v.y = e.pos.y + 2.02 * s; _v.z = e.pos.z;
      const p = g.project(_v, w, h);
      if (!p.visible) continue;
      if (p.x < -40 || p.x > w + 40 || p.y < 30 || p.y > h - 20) continue;
      // hide if too far
      const dx = e.pos.x - g.player.pos.x, dz = e.pos.z - g.player.pos.z;
      if (dx * dx + dz * dz > 58 * 58) continue;
      const bar = this.barPool[bi++];
      bar.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
      bar.el.style.left = '0px'; bar.el.style.top = '0px';
      const cls = `enemy-bar show ${e.type}`;
      if (bar.key !== cls) { bar.el.className = cls; bar.key = cls; }
      const ratio = clamp(e.hp / e.maxHp, 0, 1);
      bar.fill.style.width = `${(ratio * 100).toFixed(1)}%`;
      if (bar.name.textContent !== e.cfg.name) bar.name.textContent = e.cfg.name;
    }
    for (; bi < this.barPool.length; bi++) {
      const bar = this.barPool[bi];
      if (bar.key !== 'off') { bar.el.className = 'enemy-bar'; bar.key = 'off'; }
    }
  }

  // ------------------------------------------------------------------ feedback
  showHitmarker(kind = 'hit') {
    const hm = this.el.hitmarker;
    if (!hm) return;
    hm.classList.remove('show', 'head', 'kill');
    void hm.offsetWidth;
    hm.classList.add('show');
    if (kind === 'head' || kind === 'kill') hm.classList.add(kind);
  }

  damageNumber(worldPos, amount, kind = '') {
    const wrap = this.el['dmg-numbers'];
    if (!wrap) return;
    if (wrap.childElementCount > 22) wrap.firstElementChild.remove();
    const p = this.game.project(worldPos, window.innerWidth, window.innerHeight);
    if (!p.visible) return;
    const d = document.createElement('div');
    d.className = `dmg-num ${kind}`;
    d.textContent = typeof amount === 'number' ? Math.round(amount) : amount;
    // slight jitter
    const jx = (Math.random() - 0.5) * 28, jy = (Math.random() - 0.5) * 16;
    d.style.left = `${p.x + jx}px`;
    d.style.top = `${p.y + jy}px`;
    wrap.appendChild(d);
    setTimeout(() => d.remove(), 800);
  }

  showBanner(kicker, title, sub = '', tone = '', duration = 3.0) {
    const b = this.el.banner;
    if (!b) return;
    this.el['banner-kicker'].textContent = kicker;
    this.el['banner-title'].textContent = title;
    this.el['banner-sub'].textContent = sub;
    b.className = `banner ${tone}`;
    b.style.setProperty('--banner-dur', `${duration}s`);
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => b.classList.remove('show'), duration * 1000 + 100);
  }

  killFeed(html, opts = {}) {
    const feed = this.el['kill-feed'];
    if (!feed) return;
    const item = document.createElement('div');
    item.className = `kill-item ${opts.head ? 'head' : ''}`;
    item.innerHTML = html;
    feed.prepend(item);
    while (feed.children.length > 4) feed.lastElementChild.remove();
    setTimeout(() => { item.classList.add('out'); setTimeout(() => item.remove(), 450); }, 3000);
  }

  hint(show, key = '', text = '', warn = false) {
    const el = this.el.hint;
    if (!el) return;
    if (!show) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); return; }
    const sig = `${key}|${text}|${warn}`;
    if (this.cache.hintSig !== sig) {
      this.cache.hintSig = sig;
      this.el['hint-key'].textContent = key;
      this.el['hint-text'].textContent = text;
      el.classList.toggle('warn', !!warn);
    }
    el.classList.remove('hidden');
  }

  damageFrom(worldPos) {
    const g = this.game;
    const p = g.player;
    const dx = worldPos.x - p.pos.x, dz = worldPos.z - p.pos.z;
    const srcYaw = Math.atan2(-dx, -dz);
    let delta = srcYaw - p.yaw;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    const el = this.el['dmg-indicator'];
    if (!el) return;
    el.classList.remove('show');
    void el.offsetWidth;
    el.style.transform = `rotate(${(-delta * 180) / Math.PI}deg)`;
    el.classList.add('show');
  }

  flashDamage(strength = 1) {
    const v = this.el['damage-vignette'];
    if (!v) return;
    v.style.opacity = String(clamp(0.85 * strength, 0.25, 0.95));
    clearTimeout(this._dmgTimer);
    this._dmgTimer = setTimeout(() => { if (!this._lowHealth) v.style.opacity = '0'; }, 150);
  }

  setLowHealth(low) {
    if (this._lowHealth === low) return;
    this._lowHealth = low;
    this.el['damage-vignette'].classList.toggle('low', low);
  }

  muzzleFlashOverlay() {
    const f = this.el['flash-overlay'];
    if (!f) return;
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }

  // ------------------------------------------------------------------ per-frame HUD
  update(dt, now) {
    const g = this.game, el = this.el;
    const s = g.stats;
    // Wave card
    const wave = Math.max(0, g.waveIndex);
    this.set('hud-wave-num', 'waveNum', `${wave + 1}`);
    // (the /5 suffix is static markup; keep it by setting innerHTML only on change)
    if (this.cache.waveNumV !== `${wave + 1}`) {
      this.cache.waveNumV = `${wave + 1}`;
      el['hud-wave-num'].innerHTML = `${wave + 1}<span class="wave-total">/${TOTAL_WAVES}</span>`;
    }
    this.set('hud-wave-title', 'waveTitle', g.waveInfo?.title || 'STAND BY');
    const total = g.enemies?.waveTotal || 1;
    const left = g.enemies?.remaining ?? 0;
    this.set('hud-enemies-left', 'enemiesLeft', `${left} HOSTILE${left === 1 ? '' : 'S'}`);
    const pct = clamp(1 - left / Math.max(1, total), 0, 1) * 100;
    const pw = `${pct.toFixed(1)}%`;
    if (this.cache.waveFill !== pw) { this.cache.waveFill = pw; el['hud-wave-fill'].style.width = pw; }

    // score / kills
    if (this.cache.score !== s.score) {
      this.cache.score = s.score;
      el['hud-score'].textContent = s.score.toLocaleString('en-US');
      const box = el['hud-score'].parentElement;
      box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump');
    }
    this.set('hud-kills', 'kills', String(s.kills));
    const comboOn = s.streak >= 2 && g.state === 'playing';
    if (this.cache.comboOn !== comboOn) { this.cache.comboOn = comboOn; el['hud-combo-box'].classList.toggle('hidden', !comboOn); }
    if (comboOn) this.set('hud-combo', 'combo', `x${s.streak}`);
    this.set('hud-time', 'time', formatTime(s.time));

    // boss bar
    const boss = g.enemies?.enemies.find((e) => e.type === 'boss' && e.state === 'active');
    if (boss) {
      if (this.cache.bossOn !== true) { this.cache.bossOn = true; el['hud-boss-bar'].classList.remove('hidden'); }
      const bw = `${(clamp(boss.hp / boss.maxHp, 0, 1) * 100).toFixed(1)}%`;
      if (this.cache.bossW !== bw) { this.cache.bossW = bw; el['hud-boss-fill'].style.width = bw; }
      this.set('hud-boss-hp', 'bossHp', String(Math.max(0, Math.ceil(boss.hp))));
      this.set('hud-boss-name', 'bossName', boss.cfg.name);
    } else if (this.cache.bossOn !== false) {
      this.cache.bossOn = false; el['hud-boss-bar'].classList.add('hidden');
    }

    // vitals
    const p = g.player;
    const hp = Math.max(0, Math.ceil(p.health)), sh = Math.max(0, Math.ceil(p.shield));
    this.set('hud-health', 'hp', String(hp));
    this.set('hud-shield', 'sh', String(sh));
    const hpW = `${clamp(p.health / p.maxHealth, 0, 1) * 100}%`;
    const shW = `${clamp(p.shield / p.maxShield, 0, 1) * 100}%`;
    if (this.cache.hpW !== hpW) { this.cache.hpW = hpW; el['hud-health-fill'].style.width = hpW; }
    if (this.cache.shW !== shW) { this.cache.shW = shW; el['hud-shield-fill'].style.width = shW; }
    const low = p.alive && p.health <= 30;
    if (this.cache.lowHp !== low) {
      this.cache.lowHp = low;
      document.querySelector('.health-row')?.classList.toggle('low', low);
    }
    this.setLowHealth(low && g.state === 'playing');

    // weapon panel
    const w = g.currentWeapon?.() || g.weapons[g.weaponId];
    const cfg = WEAPONS[g.weaponId];
    this.set('hud-weapon-class', 'wClass', cfg.className);
    this.set('hud-weapon-name', 'wName', cfg.name);
    this.set('hud-weapon-code', 'wCode', cfg.code);
    this.set('hud-ammo', 'ammo', String(w ? w.mag : 0));
    this.set('hud-reserve', 'reserve', String(w ? w.reserve : 0));
    const ammoLow = w && w.mag <= Math.max(1, Math.ceil(cfg.magSize * 0.25));
    if (this.cache.ammoLow !== ammoLow) { this.cache.ammoLow = ammoLow; el['hud-ammo'].classList.toggle('low', !!ammoLow); }
    const reloadPct = g.reloadT > 0 ? clamp(1 - g.reloadT / g.reloadTotal, 0, 1) : 0;
    const rw = `${(reloadPct * 100).toFixed(0)}%`;
    if (this.cache.reloadW !== rw) { this.cache.reloadW = rw; el['hud-reload-fill'].style.width = rw; }
    const reloading = g.reloadT > 0;
    if (this.cache.crossReload !== reloading) {
      this.cache.crossReload = reloading;
      el.crosshair.classList.toggle('reloading', reloading);
      el['reload-ring'].classList.toggle('hidden', !reloading);
    }
    if (reloading) el['rr-fill'].style.strokeDashoffset = String(169.65 * (1 - reloadPct));
    // weapon slots
    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      const id = WEAPON_ORDER[i];
      const ws = g.weapons[id];
      const txt = `${ws.mag}/${ws.reserve}`;
      const k = `slotAmmo${i}`;
      if (this.cache[k] !== txt) { this.cache[k] = txt; const se = el[`slot-ammo-${i + 1}`]; if (se) se.textContent = txt; }
      const kA = `slotActive${i}`;
      const act = id === g.weaponId;
      if (this.cache[kA] !== act) {
        this.cache[kA] = act;
        const btn = el[`btn-w${i + 1}`] || document.getElementById(`btn-w${i + 1}`);
        if (btn) btn.classList.toggle('active', act);
        const kE = `slotEmpty${i}`;
        const empty = ws.mag === 0 && ws.reserve === 0;
        if (this.cache[kE] !== empty) { this.cache[kE] = empty; if (btn) btn.classList.toggle('empty', empty); }
      }
    }
    // camera mode
    const cm = g.cameraMode === 'fps' ? 'FPS' : 'TPS';
    this.set('hud-camera-mode', 'camMode', cm);
    document.body.classList.toggle('tps-mode', g.cameraMode === 'tps');

    // crosshair gap & enemy highlight
    if (g.state === 'playing') {
      const gap = g.crosshairGap;
      if (Math.abs((this.cache.gap ?? -1) - gap) > 0.25) {
        this.cache.gap = gap;
        el.crosshair.style.setProperty('--gap', `${gap.toFixed(1)}px`);
      }
      const onEnemy = g.aimOnEnemy;
      if (this.cache.onEnemy !== onEnemy) { this.cache.onEnemy = onEnemy; el.crosshair.classList.toggle('enemy', onEnemy); }
      const ads = g.adsBlend > 0.7;
      if (this.cache.adsCls !== ads) { this.cache.adsCls = ads; el.crosshair.classList.toggle('ads', ads); }
    }

    // fps
    this.set('hud-fps', 'fps', String(g.fps));
    this.set('hud-fps2', 'fps2', String(g.fps));
    if (s.drawCalls !== undefined) this.set('hud-draw', 'draw', String(s.drawCalls));

    if (g.state === 'hud' || g.state === 'playing') {
      this.drawMinimap(now);
      this.drawCompass();
      this.updateEnemyBars(now);
    }
  }

  // ------------------------------------------------------------------ minimap
  drawMinimap(now) {
    const ctx = this.mm;
    if (!ctx) return;
    const S = 360, c = S / 2, R = 158;
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    // circular clip
    ctx.beginPath(); ctx.arc(c, c, R, 0, TAU); ctx.clip();
    // backdrop water
    const bg = ctx.createRadialGradient(c, c, 20, c, c, R);
    bg.addColorStop(0, '#14476a');
    bg.addColorStop(1, '#0a2238');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, S, S);
    const g = this.game;
    const scale = (S * 0.46) / 46; // world 46 -> px within minimap
    const wx = (x) => c + x * scale, wz = (z) => c + z * scale;
    // island landmass (slightly irregular circle)
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * TAU;
      const r = 46.2 + Math.sin(a * 5 + 1) * 1.2 + Math.cos(a * 3) * 0.8;
      const x = c + Math.cos(a) * r * scale, z = c + Math.sin(a) * r * scale;
      if (i === 0) ctx.moveTo(x, z); else ctx.lineTo(x, z);
    }
    ctx.closePath();
    ctx.fillStyle = '#2f6e52'; ctx.fill();
    ctx.strokeStyle = 'rgba(246, 225, 170, 0.75)'; ctx.lineWidth = 5; ctx.stroke();
    // inner compound disc
    ctx.beginPath(); ctx.arc(c, c, 27 * scale, 0, TAU);
    ctx.fillStyle = 'rgba(120, 170, 100, 0.35)'; ctx.fill();
    ctx.strokeStyle = 'rgba(92, 236, 255, 0.25)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
    // training field cross stripes
    ctx.strokeStyle = 'rgba(10, 30, 44, 0.18)'; ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(c + i * 26, c - 140); ctx.lineTo(c + i * 26, c + 140); ctx.stroke(); }
    // buildings
    const boxes = g.world?.boxes || [];
    for (const b of boxes) {
      if (!b.alive) continue;
      const x = wx((b.minX + b.maxX) / 2), z = wz((b.minZ + b.maxZ) / 2);
      const w = Math.max(3, (b.maxX - b.minX) * scale), h = Math.max(3, (b.maxZ - b.minZ) * scale);
      const tag = b.tag;
      if (tag === 'hq') { ctx.fillStyle = '#ffcf8a'; }
      else if (tag === 'armory' || tag === 'barracks' || tag === 'tower') { ctx.fillStyle = '#cfe4f0'; }
      else if (tag === 'container') { ctx.fillStyle = '#2fa7b5'; }
      else { ctx.fillStyle = 'rgba(210, 225, 235, 0.55)'; }
      ctx.fillRect(x - w / 2, z - h / 2, w, h);
    }
    // core
    const corePulse = 0.7 + 0.3 * Math.sin(now * 3);
    ctx.beginPath(); ctx.arc(c, wz(-1.5), 10 + corePulse * 4, 0, TAU);
    ctx.fillStyle = `rgba(92, 236, 255, ${0.18 * corePulse})`; ctx.fill();
    ctx.beginPath(); ctx.arc(c, wz(-1.5), 6, 0, TAU);
    ctx.fillStyle = '#5cecff'; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    // barrels
    for (const b of g.world?.barrels || []) {
      if (!b.alive) continue;
      ctx.beginPath(); ctx.arc(wx(b.x), wz(b.z), 3.2, 0, TAU);
      ctx.fillStyle = '#ff5a3d'; ctx.fill();
    }
    // pickups
    for (const p of g.pickups || []) {
      ctx.beginPath(); ctx.arc(wx(p.pos.x), wz(p.pos.z), 4, 0, TAU);
      ctx.fillStyle = p.kind === 'health' ? '#6bef7f' : p.kind === 'shield' ? '#5cecff' : '#ffc24a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    // enemies
    for (const e of g.enemies?.enemies || []) {
      if (e.state !== 'active') continue;
      const x = wx(e.pos.x), z = wz(e.pos.z);
      const big = e.type === 'boss' || e.type === 'heavy';
      ctx.beginPath(); ctx.arc(x, z, big ? 6.5 : 4.6, 0, TAU);
      ctx.fillStyle = e.type === 'boss' ? '#e070ff' : e.type === 'heavy' ? '#ffb23d' : e.type === 'trooper' ? '#b188ff' : '#ff5a4d';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // radar sweep
    const sweep = (now * 0.9) % TAU;
    const grad = ctx.createConicGradient ? ctx.createConicGradient(sweep, c, c) : null;
    if (grad) {
      grad.addColorStop(0, 'rgba(92, 236, 255, 0.22)');
      grad.addColorStop(0.12, 'rgba(92, 236, 255, 0)');
      grad.addColorStop(1, 'rgba(92, 236, 255, 0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, S, S);
    }
    // player arrow
    const p = g.player;
    const px = wx(p.pos.x), pz = wz(p.pos.z);
    const pulse = 14 + Math.sin(now * 4) * 3;
    ctx.beginPath(); ctx.arc(px, pz, pulse, 0, TAU); ctx.strokeStyle = 'rgba(92, 236, 255, 0.45)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-p.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(10, 11); ctx.lineTo(0, 5.5); ctx.lineTo(-10, 11); ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#0b1c2c'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.restore();
    // view cone
    ctx.save(); ctx.translate(px, pz); ctx.rotate(-p.yaw);
    const cone = ctx.createLinearGradient(0, 0, 0, -110);
    cone.addColorStop(0, 'rgba(255, 255, 255, 0.28)'); cone.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 110, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
    // outer frame ring
    ctx.beginPath(); ctx.arc(c, c, R, 0, TAU);
    ctx.strokeStyle = 'rgba(92, 236, 255, 0.55)'; ctx.lineWidth = 4; ctx.stroke();
    ctx.beginPath(); ctx.arc(c, c, R - 12, 0, TAU);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)'; ctx.lineWidth = 1; ctx.stroke();
  }

  // ------------------------------------------------------------------ compass
  drawCompass() {
    const ctx = this.compass;
    if (!ctx) return;
    const W = 640, H = 64;
    ctx.clearRect(0, 0, W, H);
    const g = this.game;
    const yaw = g.player.yaw;
    // bearing: 0 = north (-Z), clockwise positive. yaw + turns left (west), so bearing = -yaw
    let bearing = (-yaw * 180) / Math.PI;
    bearing = ((bearing % 360) + 360) % 360;
    const FOV = 130; // degrees shown
    const pxPerDeg = W / FOV;
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    // fade edges
    const fadeL = ctx.createLinearGradient(0, 0, 90, 0);
    fadeL.addColorStop(0, 'rgba(7,22,37,0)'); fadeL.addColorStop(1, 'rgba(7,22,37,0.7)');
    const fadeR = ctx.createLinearGradient(W - 90, 0, W, 0);
    fadeR.addColorStop(0, 'rgba(7,22,37,0.7)'); fadeR.addColorStop(1, 'rgba(7,22,37,0)');
    ctx.fillStyle = fadeL; ctx.fillRect(0, 8, 90, 42);
    ctx.fillStyle = fadeR; ctx.fillRect(W - 90, 8, 90, 42);
    ctx.fillStyle = 'rgba(7,22,37,0.7)'; ctx.fillRect(90, 8, W - 180, 42);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let h = 0; h < 360; h += 5) {
      let d = h - bearing;
      d = ((d + 540) % 360) - 180;
      if (Math.abs(d) > FOV / 2) continue;
      const x = W / 2 + d * pxPerDeg;
      const fade = 1 - Math.pow(Math.abs(d) / (FOV / 2), 3);
      const major = h % 45 === 0;
      const mid = h % 15 === 0;
      ctx.globalAlpha = fade * (major ? 1 : mid ? 0.75 : 0.45);
      ctx.strokeStyle = major ? '#f6f0e1' : '#9fd4ea';
      ctx.lineWidth = major ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(x, major ? 12 : mid ? 16 : 18);
      ctx.lineTo(x, major ? 26 : mid ? 22 : 20);
      ctx.stroke();
      if (major) {
        const label = names[h] ?? String(h);
        const card = h % 90 === 0;
        ctx.font = card ? '800 25px "Barlow Condensed", sans-serif' : '700 16px "Barlow Condensed", sans-serif';
        ctx.fillStyle = h === 0 ? '#ffb648' : card ? '#f6f0e1' : '#9fd4ea';
        ctx.fillText(label, x, 40);
        if (card && h !== 0) {
          ctx.font = '600 11px "Barlow Condensed", sans-serif';
          ctx.fillStyle = 'rgba(159,212,234,0.8)';
          ctx.fillText(`${h}°`, x, 56);
        }
      }
    }
    ctx.globalAlpha = 1;
    // center caret
    ctx.fillStyle = '#ffb648';
    ctx.beginPath(); ctx.moveTo(W / 2 - 8, 2); ctx.lineTo(W / 2 + 8, 2); ctx.lineTo(W / 2, 11); ctx.closePath(); ctx.fill();
    // bearing readout
    ctx.font = '700 15px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(7,22,37,0.85)';
    ctx.beginPath(); ctx.roundRect(W / 2 - 34, 50, 68, 15, 4); ctx.fill();
    ctx.fillStyle = '#5cecff';
    ctx.fillText(`${String(Math.round(bearing) % 360).padStart(3, '0')}°`, W / 2, 58);
  }

  // ------------------------------------------------------------------ pause & results
  updatePause() {
    const g = this.game, s = g.stats;
    this.el['pause-sub'].textContent = `Wave ${g.waveIndex + 1} · ${g.waveInfo?.title || ''}`;
    this.el['pause-score'].textContent = s.score.toLocaleString('en-US');
    this.el['pause-kills'].textContent = String(s.kills);
    this.el['pause-wave'].textContent = `${g.waveIndex + 1} / ${TOTAL_WAVES}`;
    this.el['pause-time'].textContent = formatTime(s.time);
  }

  showResults(data) {
    const el = this.el;
    const shell = document.querySelector('.results-shell');
    shell.classList.toggle('defeat', !data.victory);
    el['results-kicker'].textContent = data.victory ? 'MISSION COMPLETE // AFTER ACTION REPORT' : 'SIGNAL LOST // AFTER ACTION REPORT';
    el['results-title'].textContent = data.victory ? 'VICTORY' : 'OPERATION FAILED';
    el['results-sub'].textContent = data.victory
      ? 'Zero Station holds. Warden Zero is down. Outstanding work, Vanguard.'
      : `Overrun on wave ${data.wavesCleared + 1}. Regroup and hit them harder, Vanguard.`;
    el['results-rank'].textContent = data.rank;
    el['results-score'].textContent = data.score.toLocaleString('en-US');
    el['results-best'].textContent = data.newBest ? '★ NEW PERSONAL BEST ★' : `PERSONAL BEST · ${data.best.toLocaleString('en-US')}`;
    el['results-best'].classList.toggle('new-best', !!data.newBest);
    el['results-waves'].textContent = `${data.wavesCleared} / ${TOTAL_WAVES}`;
    el['results-kills'].textContent = String(data.kills);
    el['results-headshots'].textContent = String(data.headshots);
    el['results-accuracy'].textContent = `${data.accuracy}%`;
    el['results-damage'].textContent = data.damage.toLocaleString('en-US');
    el['results-taken'].textContent = data.taken.toLocaleString('en-US');
    el['results-streak'].textContent = `x${Math.max(1, data.bestStreak)}`;
    el['results-time'].textContent = formatTime(data.time);
    this.showScreen('results');
  }
}
