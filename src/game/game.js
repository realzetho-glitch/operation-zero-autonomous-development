import * as THREE from 'three';
import {
  PLAYER, WEAPONS, WEAPON_ORDER, WAVES, TOTAL_WAVES, DIFFICULTY, DEFAULT_SETTINGS, PLAY_RADIUS, GAME_TITLE,
} from './config.js';
import { clamp, damp, dampAngle, lerp, rand, TAU, formatTime, disposeObject } from './utils.js';
import { World, terrainHeight } from './world.js';
import { FXManager } from './effects.js';
import { EnemyManager } from './enemies.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { createCharacter } from './character.js';
import { buildWeaponModel, createViewModel } from './weapons.js';
import { installCombat } from './combat.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const SETTINGS_KEY = 'operation-zero:settings:v1';
const BEST_KEY = 'operation-zero:best:v1';

export class Game {
  constructor(canvas, audio) {
    this.canvas = canvas;
    this.audio = audio;
    this.time = 0;
    this.menuTime = 0;
    this.state = 'menu';
    this.frameCount = 0;

    // ---- settings
    this.settings = { ...DEFAULT_SETTINGS };
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (saved && typeof saved === 'object') this.settings = { ...this.settings, ...saved };
    } catch { /* ignore */ }
    try { this.settings.difficulty = new URLSearchParams(location.search).get('difficulty') || this.settings.difficulty; } catch { /* ignore */ }
    if (!DIFFICULTY[this.settings.difficulty]) this.settings.difficulty = 'soldier';
    const urlq = (() => { try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); } })();
    if (urlq.get('quality')) this.settings.quality = urlq.get('quality');
    if (urlq.get('touch')) this.settings.touchMode = urlq.get('touch') === '1' ? 'on' : 'off';
    this.best = 0;
    try { this.best = Number(localStorage.getItem(BEST_KEY) || 0) || 0; } catch { /* ignore */ }

    // ---- renderer
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false, alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x8fd0ee, 1);
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;

    // ---- main scene
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(78, 16 / 9, 0.06, 420);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // ---- viewmodel overlay scene (first-person weapon + arms)
    this.viewScene = new THREE.Scene();
    this.viewCamera = new THREE.PerspectiveCamera(55, 16 / 9, 0.01, 12);
    const vHemi = new THREE.HemisphereLight(0xf2f8ff, 0x4a5a6e, 1.5);
    this.viewScene.add(vHemi);
    const vKey = new THREE.DirectionalLight(0xfff2dd, 2.5);
    vKey.position.set(-1.2, 2.0, 1.4);
    this.viewScene.add(vKey);
    const vFill = new THREE.DirectionalLight(0x7fe6ff, 0.9);
    vFill.position.set(2.2, 0.6, 0.8);
    this.viewScene.add(vFill);
    const vRim = new THREE.DirectionalLight(0xffb35c, 0.7);
    vRim.position.set(0.4, -1.2, -1.5);
    this.viewScene.add(vRim);

    // ---- world + FX
    this.world = new World(this.scene, this.renderer);
    this.fx = new FXManager(this.scene);
    this.fx.groundHeight = (x, z) => terrainHeight(x, z);
    this.fx.shakeCamera = (amt) => this.shake(amt);

    // ---- player state
    this.player = {
      pos: new THREE.Vector3(0, 0, 14.1), vel: new THREE.Vector3(),
      yaw: 0, pitch: -0.015, health: PLAYER.maxHealth, maxHealth: PLAYER.maxHealth,
      shield: PLAYER.maxShield, maxShield: PLAYER.maxShield,
      onGround: true, alive: true, radius: PLAYER.radius, eyeHeight: PLAYER.eyeHeight,
      bobPhase: 0, landT: 0, lastDamageT: -99, slowT: 0,
    };
    this.fx.playerPos = this.player.pos;
    this.cameraMode = 'fps';
    this.adsBlend = 0;
    this.crosshairGap = 8;
    this.aimOnEnemy = false;
    this.fps = 60;
    this._fpsAcc = 0; this._fpsFrames = 0;
    this.stepDist = 0;
    this.shakeAmt = 0;

    // ---- weapons runtime
    this.weaponId = 'rifle';
    this.weapons = {};
    for (const id of WEAPON_ORDER) {
      const c = WEAPONS[id];
      this.weapons[id] = { mag: c.magSize, reserve: c.startReserve };
    }
    this.reloadT = 0; this.reloadTotal = 0;
    this.switchT = 0; this.switchTotal = 0.3;
    this.fireTimer = 0;
    this.bloom = 0;
    this.recoil = { pitch: 0, yaw: 0, vis: 0, flashT: 0, pumpT: 0, adsT: 0 };
    this.fireVisKick = {};
    this.emptyClickCooldown = 0;
    this.lastShotSound = -1;

    // ---- pickups & run stats
    this.pickups = [];
    this.stats = this._blankStats();
    this.waveIndex = 0;
    this.waveInfo = WAVES[0];
    this.nextWaveTimer = 0;
    this.pendingResult = null;
    this.bossAlive = false;
    this.hitChain = 0;

    // ---- enemies
    this.enemies = new EnemyManager(this);

    // ---- player third-person rig + weapons
    this._buildPlayerRig();

    // ---- first-person viewmodels
    this.viewmodels = {};
    for (const id of WEAPON_ORDER) {
      const vm = createViewModel(id);
      vm.root.visible = false;
      this.viewScene.add(vm.root);
      this.viewmodels[id] = vm;
    }

    // ---- input + HUD
    this.input = new Input(this);
    this.hud = new HUD(this);
    this.input.touchDetected = this.input.touchDetected || urlq.get('touch') === '1';

    this.applySettings({}, true);
    this.hud.setBest(this.best);
    this.hud.showScreen('menu');
    this.playerRig.root.visible = false;

    this._bindGlobal();
    this.onResize();
    this._onResize = () => this.onResize();
    window.addEventListener('resize', this._onResize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', this._onResize);

    this._last = performance.now();
    this._raf = this._raf.bind(this);
    requestAnimationFrame(this._raf);
  }

  _blankStats() {
    return { score: 0, kills: 0, headshots: 0, shots: 0, hits: 0, damage: 0, taken: 0, time: 0, streak: 0, streakT: 0, bestStreak: 0, wavesCleared: 0, drawCalls: 0 };
  }

  // ------------------------------------------------------------------ setup
  _buildPlayerRig() {
    const rigs = {};
    const muzzles = { rifle: [0, 0.095, -1.16], shotgun: [0, 0.115, -0.965], smg: [0, 0.085, -0.745] };
    const rigWeapons = {};
    for (const id of WEAPON_ORDER) rigWeapons[id] = { model: buildWeaponModel(id, { castShadow: true }), muzzle: muzzles[id] };
    const rig = createCharacter({ variant: 'player', weaponModel: rigWeapons.rifle.model, weaponMuzzle: rigWeapons.rifle.muzzle, showRing: true });
    rig.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
    if (rig.ring) rig.ring.visible = false;
    this.scene.add(rig.root);
    this.playerRig = rig;
    this.rigWeapons = rigWeapons;
    this.rigs = rigs;
  }

  _bindGlobal() {
    window.addEventListener('keydown', (e) => {
      if (this.state === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) {
        const modalOpen = !document.getElementById('screen-settings').classList.contains('hidden') || !document.getElementById('screen-manual').classList.contains('hidden');
        if (modalOpen) return;
        if (performance.now() - (this._pausedAt || 0) < 280) return;
        e.preventDefault();
        this.resume();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });
  }

  onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const pr = this._pixelRatio();
    this.renderer.setPixelRatio(pr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = w / h;
    this.viewCamera.updateProjectionMatrix();
    this.fx.setViewInfo(h * Math.min(pr, 2), this.camera.fov);
    this._w = w; this._h = h;
  }

  _pixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    const q = this.settings.quality;
    if (q === 'low') return Math.min(dpr, 1);
    if (q === 'medium') return Math.min(dpr, 1.5);
    return Math.min(dpr, 2);
  }

  // ------------------------------------------------------------------ settings
  applySettings(patch = {}, initial = false) {
    Object.assign(this.settings, patch);
    const s = this.settings;
    if (patch.quality !== undefined || patch.autoPixel !== undefined || initial) {
      const oldShadow = this.world.sun.shadow.mapSize.x;
      const q = s.quality;
      const useShadow = q !== 'low';
      this.world.sun.castShadow = useShadow;
      this.world.setShadowQuality(q);
      if (q === 'low') { this.world.sun.shadow.mapSize.set(512, 512); if (this.world.sun.shadow.map && this.world.sun.shadow.mapSize.x !== oldShadow) { this.world.sun.shadow.map.dispose(); this.world.sun.shadow.map = null; } }
      this.renderer.shadowMap.enabled = useShadow;
      if (this._w) { this.renderer.setPixelRatio(this._pixelRatio()); this.onResize(); }
      this._tuneLights();
    }
    this.audio.setVolumes({ master: s.master, sfx: s.sfx, music: s.music });
    if (this.camera && !initial) this.fx.setViewInfo((this._h || window.innerHeight) * this._pixelRatio(), this.camera.fov);
    if (!initial) {
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
      this.hud?.syncSettings();
      if (patch.difficulty !== undefined) this.hud?.syncDifficulty();
      if (patch.showFps !== undefined) this.hud?.syncSettings();
    }
  }

  _tuneLights() {
    const q = this.settings.quality;
    // low quality trims secondary light cost
    this.world.fill.visible = q !== 'low';
  }

  resetSettings() {
    const keep = this.settings.difficulty;
    this.settings = { ...DEFAULT_SETTINGS, difficulty: keep };
    this.applySettings({ quality: this.settings.quality, showFps: false }, false);
    this.hud.syncSettings();
    this.hud.syncDifficulty();
  }

  toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        const el = document.documentElement;
        const p = el.requestFullscreen?.({ navigationUI: 'hide' });
        if (p && p.catch) p.catch(() => {});
      } else {
        document.exitFullscreen?.();
      }
    } catch { /* ignore */ }
  }

  // ------------------------------------------------------------------ state transitions
  resetRun() {
    const p = this.player;
    p.pos.set(this.world.playerSpawn.x, terrainHeight(this.world.playerSpawn.x, this.world.playerSpawn.z), this.world.playerSpawn.z);
    p.vel.set(0, 0, 0);
    p.yaw = 0; p.pitch = -0.015;
    p.health = p.maxHealth; p.shield = p.maxShield; p.alive = true; p.onGround = true; p.landT = 0; p.lastDamageT = -99; p.slowT = 0;
    this.stats = this._blankStats();
    for (const id of WEAPON_ORDER) {
      const c = WEAPONS[id];
      this.weapons[id] = { mag: c.magSize, reserve: c.startReserve };
    }
    this.weaponId = 'rifle';
    this.reloadT = 0; this.reloadTotal = 0; this.switchT = 0; this.fireTimer = 0; this.bloom = 0;
    this.recoil = { pitch: 0, yaw: 0, vis: 0, flashT: 0, pumpT: 0, adsT: 0 };
    this.adsBlend = 0; this.shakeAmt = 0; this.cameraMode = 'fps';
    this.aimOnEnemy = false;
    this.enemies.reset();
    this._clearPickups();
    this.world.resetBarrels();
    this.fx.reset();
    this.nextWaveTimer = 0;
    this.pendingResult = null;
    this.bossAlive = false;
    this.waveIndex = 0;
    this.waveInfo = WAVES[0];
    this.time = 0;
    this._applyWeaponVisual('rifle');
    this._resetCombat();
    this._refreshHudCaches();
    const kf = document.getElementById('kill-feed'); if (kf) kf.innerHTML = '';
    const dn = document.getElementById('dmg-numbers'); if (dn) dn.innerHTML = '';
  }

  _refreshHudCaches() {
    // force HUD to repaint all changed values after a reset
    const c = this.hud.cache;
    c.score = undefined; c.kills = undefined; c.hp = undefined; c.sh = undefined; c.ammo = undefined; c.reserve = undefined;
    c.bossOn = undefined; c.comboOn = undefined; c.waveNumV = undefined; c.lowHealth = undefined;
    this.hud.setLowHealth(false);
    document.getElementById('damage-vignette').style.opacity = '0';
    this.hud.hint(false);
    this.hud._lowHealth = false;
  }

  startGame() {
    if (this.state !== 'menu') return;
    this.audio.init();
    this.audio.uiClick();
    this.resetRun();
    this.state = 'playing';
    this.input.enabled = true;
    this.hud.showScreen('hud');
    this.input.requestLock();
    this.audio.setMusicMode('combat');
    this.startWave(0);
  }

  restart() {
    this.audio.init();
    this.audio.uiClick();
    this.hud.closeModal();
    this.resetRun();
    this.state = 'playing';
    this.input.resetState();
    this.input.enabled = true;
    this.hud.showScreen('hud');
    this.input.requestLock();
    this.audio.setMusicMode('combat');
    this.startWave(0);
  }

  pause(fromLock = false) {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this._pausedAt = performance.now();
    this.input.enabled = false;
    this.input.resetState();
    if (!fromLock) this.input.releaseLock();
    this.hud.updatePause();
    this.hud.showScreen('pause');
    this.audio.setMusicMode('menu');
    this.audio.uiBack();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.hud.closeModal();
    this.state = 'playing';
    this.input.resetState();
    this.input.enabled = true;
    this.hud.showScreen('hud');
    this.input.requestLock();
    this.audio.uiClick();
    this.audio.setMusicMode(this.bossAlive ? 'boss' : 'combat');
  }

  quitToMenu() {
    this.audio.uiClick();
    this.hud.closeModal();
    this.state = 'menu';
    this.input.enabled = false;
    this.input.resetState();
    this.input.releaseLock();
    this.enemies.reset();
    this._clearPickups();
    this.world.resetBarrels();
    this.fx.reset();
    this.player.alive = true;
    this.playerRig.root.visible = false;
    this.viewmodels[this.weaponId].root.visible = false;
    this.audio.setMusicMode('menu');
    this.hud.setBest(this.best);
    this.hud.showScreen('menu');
    this.menuTime = 0;
    this.hud.setLowHealth(false);
  }

  // ------------------------------------------------------------------ waves
  startWave(index) {
    this.waveIndex = index;
    this.waveInfo = WAVES[index];
    this.enemies.startWave(index);
    this.nextWaveTimer = 0;
    const w = this.waveInfo;
    this.hud.showBanner(`WAVE ${String(index + 1).padStart(2, '0')} / ${String(TOTAL_WAVES).padStart(2, '0')}`, w.title, w.subtitle, w.boss ? 'danger' : (index === 0 ? 'teal' : ''), 2.8);
    this.audio.waveStart(index + 1);
    this.audio.setMusicMode(w.boss ? 'boss' : 'combat');
    this.bossAlive = false;
  }

  onBossSpawn() {
    this.bossAlive = true;
    this.hud.showBanner('WARNING // BOSS INBOUND', 'WARDEN ZERO', 'Jump over the purple shockwave nova. Aim for the head.', 'danger', 3.4);
    this.shake(0.55);
    this.audio.setMusicMode('boss');
  }

  onWaveCleared(index) {
    if (this.state !== 'playing') return;
    const w = WAVES[index];
    this.stats.wavesCleared = index + 1;
    this.addScore(w.reward, false);
    this.player.health = Math.min(this.player.maxHealth, this.player.health + w.heal);
    this.bossAlive = false;
    if (index >= TOTAL_WAVES - 1) {
      this.victory();
      return;
    }
    this.audio.waveClear();
    this.hud.showBanner(`WAVE ${String(index + 1).padStart(2, '0')} CLEARED`, `+${w.reward} BONUS`, `Field repair +${w.heal} HP · Resupply drop inbound`, 'teal', 2.4);
    this.nextWaveTimer = 3.4;
    // resupply pickup near the player
    _fwd.set(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
    _v1.copy(this.player.pos).addScaledVector(_fwd, 2.2);
    _v1.x = clamp(_v1.x, -PLAY_RADIUS + 2, PLAY_RADIUS - 2);
    _v1.z = clamp(_v1.z, -PLAY_RADIUS + 2, PLAY_RADIUS - 2);
    this.spawnPickup(_v1, 'ammo');
    this.audio.spawnDrop();
  }

  victory() {
    if (this.state !== 'playing') return;
    this.stats.score += 1000 + Math.round(this.player.health * 10);
    this.state = 'ending';
    this.pendingResult = { victory: true, t: 1.7 };
    this.input.enabled = false;
    this.input.resetState();
    this.input.releaseLock();
    this.audio.victory();
    this.audio.setMusicMode('off');
    this.hud.showBanner('MISSION COMPLETE', 'ZERO STATION HOLDS', 'All five waves repelled. Warden Zero terminated.', 'gold', 2.2);
    this.hud.hint(false);
    this.orbitAngle = this.player.yaw + Math.PI;
  }

  defeat() {
    if (this.state !== 'playing') return;
    this.state = 'ending';
    this.pendingResult = { victory: false, t: 1.35 };
    this.player.alive = false;
    this.input.enabled = false;
    this.input.resetState();
    this.input.releaseLock();
    this.audio.defeat();
    this.audio.setMusicMode('off');
    this.hud.hint(false);
    this.orbitAngle = this.player.yaw + Math.PI;
    this.shake(0.8);
  }

  finishRun(victory) {
    const s = this.stats;
    if (victory) s.wavesCleared = TOTAL_WAVES;
    const accuracy = s.shots > 0 ? Math.round((s.hits / s.shots) * 100) : 0;
    let rank;
    if (victory) rank = s.score >= 9500 ? 'S+' : s.score >= 7000 ? 'S' : s.score >= 5200 ? 'A' : s.score >= 3600 ? 'B' : 'C';
    else rank = s.score >= 4000 ? 'B' : s.score >= 2200 ? 'C' : 'D';
    const newBest = s.score > this.best;
    if (newBest) {
      this.best = s.score;
      try { localStorage.setItem(BEST_KEY, String(this.best)); } catch { /* ignore */ }
    }
    const data = {
      victory, rank, newBest, best: this.best, score: s.score, wavesCleared: s.wavesCleared, kills: s.kills, headshots: s.headshots,
      accuracy, damage: s.damage, taken: Math.round(s.taken), bestStreak: s.bestStreak, time: s.time,
    };
    this.state = victory ? 'victory' : 'defeat';
    this.input.enabled = false;
    this._lastResult = data;
    this.audio.setMusicMode('menu');
    this.hud.showResults(data);
  }

  addScore(n, show = true) {
    this.stats.score += Math.round(n);
    if (show) {
      const el = document.getElementById('hud-score');
      if (el && el.parentElement) { el.parentElement.classList.remove('bump'); void el.parentElement.offsetWidth; el.parentElement.classList.add('bump'); }
    }
  }

  // ------------------------------------------------------------------ camera / projection
  forward(out = _fwd) {
    const p = this.player, cp = Math.cos(p.pitch);
    return out.set(-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp);
  }

  /** World direction the camera is looking (includes recoil). */
  aimDir(out = new THREE.Vector3()) {
    const yaw = this.player.yaw + this.recoil.yaw;
    const pitch = clamp(this.player.pitch + this.recoil.pitch, -1.45, 1.45);
    const cp = Math.cos(pitch);
    return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
  }

  shake(amount) {
    if (!this.settings.cameraShake) return;
    this.shakeAmt = Math.min(1.3, Math.max(this.shakeAmt, amount));
  }

  project(v3, w, h) {
    const cam = this.camera;
    _v2.copy(v3).applyMatrix4(cam.matrixWorldInverse);
    if (_v2.z > -0.12) return { x: 0, y: 0, visible: false, depth: 0 };
    _v1.copy(v3).project(cam);
    return { x: (_v1.x * 0.5 + 0.5) * w, y: (-_v1.y * 0.5 + 0.5) * h, visible: true, depth: -_v2.z };
  }

  updateCamera(dt, t) {
    const p = this.player, cam = this.camera;
    const speed = Math.hypot(p.vel.x, p.vel.z);
    const moveF = clamp(speed / PLAYER.walkSpeed, 0, 1.4);
    // FOV target
    const cfg = WEAPONS[this.weaponId];
    const baseFov = this.settings.fov + (cfg.fov - 78) * 0.5 + (p.sprinting ? 4 : 0) * (1 - this.adsBlend);
    const targetFov = lerp(baseFov, cfg.adsFov * (this.settings.fov / 78), this.adsBlend);
    cam.fov = damp(cam.fov, targetFov, 11, dt);
    cam.updateProjectionMatrix();

    const eyeY = p.eyeHeight + Math.sin(p.bobPhase * 2) * 0.028 * moveF * (p.onGround ? 1 : 0) - p.landT * 0.09 + Math.sin(t * 1.6) * 0.006;
    const yaw = p.yaw + this.recoil.yaw;
    const pitch = clamp(p.pitch + this.recoil.pitch, -1.45, 1.45);

    if (this.cameraMode === 'fps') {
      cam.position.set(p.pos.x + Math.cos(p.yaw) * Math.sin(p.bobPhase) * 0.022 * moveF, p.pos.y + eyeY, p.pos.z - Math.sin(p.yaw) * Math.sin(p.bobPhase) * 0.022 * moveF);
      cam.rotation.set(pitch, yaw, 0);
      this.adsBlend = damp(this.adsBlend, (this.input.ads && this.reloadT <= 0 && this.switchT <= 0 && p.alive) ? 1 : 0, 12, dt);
      this.eyeWorld = _v1.set(p.pos.x, p.pos.y + eyeY, p.pos.z).clone();
    } else {
      // third-person over-the-shoulder
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const fx = -Math.sin(yaw) * cp, fy = sp, fz = -Math.cos(yaw) * cp;
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const shoulder = lerp(0.72, 0.5, this.adsBlend);
      const dist = lerp(3.55, 2.15, this.adsBlend);
      const px = p.pos.x + rx * shoulder, py = p.pos.y + 1.66 + Math.sin(p.bobPhase * 2) * 0.02 * moveF, pz = p.pos.z + rz * shoulder;
      // camera collision: pull in when blocked
      let d = dist;
      const dx = -fx, dy = -fy, dz = -fz;
      _v2.set(px, py, pz);
      const camHit = this.world.raycastCamera(_v2, _v2.clone().set(dx, dy, dz), dist);
      if (camHit < dist) d = Math.max(0.75, camHit - 0.18);
      cam.position.set(px + dx * d, py + dy * d, pz + dz * d);
      const gh = terrainHeight(cam.position.x, cam.position.z) + 0.35;
      if (cam.position.y < gh) cam.position.y = gh;
      cam.rotation.set(pitch, yaw, 0);
      this.adsBlend = damp(this.adsBlend, (this.input.ads && this.reloadT <= 0 && this.switchT <= 0 && p.alive) ? 1 : 0, 12, dt);
    }

    // camera shake
    if (this.shakeAmt > 0.0005) {
      const s = this.shakeAmt;
      cam.rotation.z = Math.sin(t * 61) * 0.035 * s;
      cam.rotation.x += Math.sin(t * 53 + 1.3) * 0.02 * s;
      cam.position.x += Math.sin(t * 47 + 0.4) * 0.05 * s;
      cam.position.y += Math.cos(t * 59) * 0.05 * s;
      this.shakeAmt = damp(this.shakeAmt, 0, 7.5, dt);
    } else cam.rotation.z = 0;
  }

  // ------------------------------------------------------------------ per-frame
  _raf(now) {
    requestAnimationFrame(this._raf);
    // Test hook: when rendering is suspended the harness drives _tick() manually,
    // so the real rAF loop must not advance simulation between steps.
    if (this._skipRender) { this._last = now; return; }
    const rawDt = Math.min(0.1, Math.max(0.0001, (now - this._last) / 1000));
    this._last = now;
    const dt = Math.min(rawDt, 0.05);
    this.time += dt;
    this.frameCount++;
    // fps meter
    this._fpsAcc += rawDt; this._fpsFrames++;
    if (this._fpsAcc >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsAcc);
      this._fpsAcc = 0; this._fpsFrames = 0;
    }
    this._tick(dt, now / 1000);
  }

  _tick(dt, now) {
    const state = this.state;
    if (state === 'playing') {
      this.stats.time += dt;
      this.input.sample();
      const actions = this.input.consumeActions();
      if (actions.pause) { this.pause(); }
      else {
        this.updatePlayer(dt, actions);
        this.updateCombat(dt);
        this.updateCamera(dt, this.time);
        this.world.update(dt, this.time);
        this.fx.update(dt);
        this.updatePickups(dt);
        this.enemies.update(dt, this.time);
        this.updateWaveTimers(dt);
        if (this.audio.tickAmbient) this.audio.tickAmbient(dt);
      }
    } else if (state === 'ending') {
      // slow-motion wrap-up
      const sdt = dt * 0.35;
      this.world.update(sdt, this.time);
      this.fx.update(sdt);
      this.enemies.update(sdt, this.time);
      this.updatePickups(sdt);
      this._updateOrbitCamera(dt, this.cameraMode === 'fps' ? 8.5 : 6.5, 3.6);
      if (this.pendingResult) {
        this.pendingResult.t -= dt;
        if (this.pendingResult.t <= 0) {
          const v = this.pendingResult.victory;
          this.pendingResult = null;
          this.finishRun(v);
        }
      }
    } else if (state === 'paused') {
      // frozen world, only update HUD overlay visuals that are cheap
    } else if (state === 'menu') {
      this.menuTime += dt;
      this.world.update(dt, this.time);
      this.fx.update(dt);
      this._menuCamera();
      if (this.enemies.enemies.length) { /* none */ }
    } else if (state === 'victory' || state === 'defeat') {
      this.world.update(dt, this.time);
      this.fx.update(dt);
      this.enemies.update(dt, this.time);
      this._updateOrbitCamera(dt, 7.5, 3.2);
    }

    // camera/shake decay always (keeps FX independent)
    if (state === 'menu') {
      this.camera.updateMatrixWorld();
      this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
    } else if (state === 'victory' || state === 'defeat') {
      this.camera.updateMatrixWorld();
      this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
    }

    this.render();

    // HUD update last (uses current camera + state)
    if (state === 'playing' || state === 'paused') {
      this.hud.update(dt, this.time);
    }
  }

  updateWaveTimers(dt) {
    if (this.nextWaveTimer > 0) {
      this.nextWaveTimer -= dt;
      if (this.nextWaveTimer <= 0) {
        this.nextWaveTimer = 0;
        this.startWave(this.waveIndex + 1);
      }
    }
  }

  updatePlayer(dt, actions) {
    const p = this.player, inp = this.input, s = this.settings;
    if (!p.alive) return;
    // ---- look
    const look = inp.consumeLook();
    const adsNow = this.adsBlend > 0.5;
    const sens = (adsNow ? s.adsSensitivity : s.sensitivity) * 0.0022;
    p.yaw -= look.x * sens;
    p.pitch -= look.y * sens * (s.invertY ? -1 : 1);
    p.pitch = clamp(p.pitch, -1.25, 1.25);
    if (p.yaw > Math.PI) p.yaw -= TAU; else if (p.yaw < -Math.PI) p.yaw += TAU;
    // weapon sway follows look motion (used by the FPS viewmodel)
    this._swayX = clamp((this._swayX || 0) + look.x * 0.00045, -0.09, 0.09);
    this._swayY = clamp((this._swayY || 0) + look.y * 0.00045, -0.08, 0.08);

    // ---- weapon actions
    if (actions.camera) this.toggleCamera();
    if (actions.weapon) this.requestWeaponSlot(actions.weapon);
    if (actions.next) this.cycleWeapon(1);
    if (actions.prev) this.cycleWeapon(-1);
    if (actions.reload) this.tryReload(true);

    // ---- movement wish
    const mx = inp.move.x, my = inp.move.y;
    const fwdX = -Math.sin(p.yaw), fwdZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw), rightZ = -Math.sin(p.yaw);
    let wx = fwdX * my + rightX * mx, wz = fwdZ * my + rightZ * mx;
    const wl = Math.hypot(wx, wz);
    if (wl > 1) { wx /= wl; wz /= wl; }
    const moving = wl > 0.05;
    const canSprint = inp.sprint && my > 0.25 && !inp.ads && !inp.firing && this.reloadT <= 0 && this.switchT <= 0;
    p.sprinting = canSprint && moving && p.onGround;
    let maxSpeed = p.sprinting ? PLAYER.sprintSpeed : (this.adsBlend > 0.5 ? PLAYER.adsSpeed : PLAYER.walkSpeed);
    if (inp.touch.joyId !== null) maxSpeed *= clamp(wl * 1.05, 0.35, 1);
    // slow while reloading slightly
    if (this.reloadT > 0) maxSpeed *= 0.88;
    if (p.slowT > 0) { maxSpeed *= 0.7; p.slowT -= dt; }

    const accel = p.onGround ? 13 : 3.4;
    p.vel.x = damp(p.vel.x, wx * maxSpeed, accel, dt);
    p.vel.z = damp(p.vel.z, wz * maxSpeed, accel, dt);

    // ---- jump / gravity
    if (actions.jump && p.onGround) {
      p.vel.y = PLAYER.jumpSpeed;
      p.onGround = false;
      this.audio.jump();
    }
    p.vel.y -= PLAYER.gravity * dt;
    p.pos.y += p.vel.y * dt;
    const gh = terrainHeight(p.pos.x, p.pos.z);
    if (p.pos.y <= gh) {
      if (!p.onGround && p.vel.y < -3.5) {
        this.audio.land();
        p.landT = Math.min(0.3, -p.vel.y * 0.025);
      }
      p.pos.y = gh;
      p.vel.y = 0;
      p.onGround = true;
    } else if (p.pos.y > gh + 0.02) {
      p.onGround = false;
    }
    // ---- horizontal move with collision
    const beforeX = p.pos.x, beforeZ = p.pos.z;
    this.world.resolveMovement(p.pos, p.vel.x * dt, p.vel.z * dt, p.radius, p.pos.y);
    const realDx = p.pos.x - beforeX, realDz = p.pos.z - beforeZ;
    const realSpeed = Math.hypot(realDx, realDz) / Math.max(dt, 0.0001);
    if (p.onGround) {
      // kill velocity into walls so we don't stick
      if (Math.abs(p.vel.x) > 0.1 && Math.abs(realDx / Math.max(dt, 0.0001)) < Math.abs(p.vel.x) * 0.3) p.vel.x *= 0.4;
      if (Math.abs(p.vel.z) > 0.1 && Math.abs(realDz / Math.max(dt, 0.0001)) < Math.abs(p.vel.z) * 0.3) p.vel.z *= 0.4;
    }
    p.speed = realSpeed;
    p.moveF = clamp(realSpeed / PLAYER.walkSpeed, 0, 1.4);
    if (p.onGround && realSpeed > 1.2) {
      p.bobPhase += dt * (p.sprinting ? 12.5 : 9.2) * clamp(realSpeed / PLAYER.walkSpeed, 0.4, 1.35);
      this.stepDist += realSpeed * dt;
      if (this.stepDist > (p.sprinting ? 2.55 : 2.05)) {
        this.stepDist = 0;
        this.audio.footstep(p.sprinting);
      }
    } else if (p.onGround) {
      p.bobPhase = damp(p.bobPhase % TAU, 0, 6, dt);
    }
    if (p.landT > 0) p.landT = Math.max(0, p.landT - dt * 2.4);

    // ---- shield regen
    if (p.shield < p.maxShield && this.time - p.lastDamageT > PLAYER.shieldRegenDelay) {
      const before = p.shield;
      p.shield = Math.min(p.maxShield, p.shield + PLAYER.shieldRegenRate * dt);
      if (before < 1 && p.shield >= 1 && this.time - p.lastDamageT < PLAYER.shieldRegenDelay + 1) this.audio.pickup('shield');
    }

  }

  toggleCamera() {
    this.cameraMode = this.cameraMode === 'fps' ? 'tps' : 'fps';
    this._applyWeaponVisibility();
    this._aimDirty = true;
    this.audio.uiClick();
    this.shake(0.04);
  }

  // ------------------------------------------------------------------ rendering
  _menuCamera() {
    const t = this.menuTime;
    const cam = this.camera;
    cam.fov = 52;
    cam.updateProjectionMatrix();
    const a = t * 0.045;
    const r = 30 + Math.sin(t * 0.06) * 2;
    cam.position.set(Math.sin(a) * r * 0.72 - 6, 9.2 + Math.sin(t * 0.11) * 1.2, 15 + Math.cos(a) * 12);
    cam.lookAt(-7.5 + Math.sin(t * 0.05) * 2.5, 3.4, -9);
    cam.rotation.order = 'YXZ';
    this.adsBlend = 0;
    this.playerRig.root.visible = false;
  }

  _updateOrbitCamera(dt, radius, height) {
    const p = this.player, cam = this.camera;
    this.orbitAngle += dt * 0.28;
    const a = this.orbitAngle;
    cam.fov = 58;
    cam.updateProjectionMatrix();
    const tx = p.pos.x + Math.sin(a) * radius, tz = p.pos.z + Math.cos(a) * radius;
    const ty = Math.max(p.pos.y, terrainHeight(tx, tz)) + height;
    cam.position.x = damp(cam.position.x, tx, 3, dt);
    cam.position.y = damp(cam.position.y, ty, 3, dt);
    cam.position.z = damp(cam.position.z, tz, 3, dt);
    cam.lookAt(p.pos.x, p.pos.y + 1.35, p.pos.z);
    cam.rotation.order = 'YXZ';
    for (const id of WEAPON_ORDER) this.viewmodels[id].root.visible = false;
    this.playerRig.root.visible = true;
    const rig = this.playerRig;
    rig.root.position.set(p.pos.x, p.pos.y, p.pos.z);
    rig.root.rotation.y = p.yaw;
    rig.root.rotation.x = this.state === 'defeat' || (this.state === 'ending' && !this.pendingResult?.victory && this._lastResult && !this._lastResult.victory) ? -1.3 : 0;
    rig.update(dt, { speed: 0, grounded: true, aiming: false });
  }

  render() {
    if (this._skipRender) return;
    const r = this.renderer;
    r.info.reset();
    r.clear(true, true, true);
    r.render(this.scene, this.camera);
    if (this.cameraMode === 'fps' && (this.state === 'playing' || this.state === 'paused' || this.state === 'ending' || (this.state === 'menu' && false))) {
      if (!this._inMenuLike()) {
        r.clearDepth();
        r.render(this.viewScene, this.viewCamera);
      }
    }
    this.stats.drawCalls = r.info.render.calls;
  }

  _inMenuLike() {
    return this.state === 'menu' || this.state === 'victory' || this.state === 'defeat';
  }
}

// combat, pickups, barrels, enemy-kill handling live in combat.js
installCombat(Game);
