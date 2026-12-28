import * as THREE from 'three';
import { PLAYER, WEAPONS, WEAPON_ORDER, DIFFICULTY, TOTAL_WAVES, PLAY_RADIUS } from './config.js';
import { clamp, damp, lerp, rand, TAU, dotTexture } from './utils.js';
import { terrainHeight } from './world/terrain.js';

// ===========================================================================
// Combat mixin: weapons, shooting, viewmodel animation, damage, barrels,
// pickups, combo/score, hints. Installed onto Game.prototype by installCombat.
// ===========================================================================

const _tA = new THREE.Vector3();
const _tB = new THREE.Vector3();
const _tC = new THREE.Vector3();
const _tD = new THREE.Vector3();
const _tDir = new THREE.Vector3();
const _tRight = new THREE.Vector3();
const _tUp2 = new THREE.Vector3();
const _tFwd = new THREE.Vector3();
const _tMuz = new THREE.Vector3();
const _tEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const PICKUP_INFO = {
  ammo: { color: 0xffa23d, glow: 0xffb347, label: 'AMMO +', css: '' },
  health: { color: 0x4fe06a, glow: 0x7cf08a, label: '+30 HP', css: 'heal' },
  shield: { color: 0x3fd6f2, glow: 0x5cecff, label: '+25 SHIELD', css: 'heal' },
};
const AMMO_PACK = { rifle: 45, shotgun: 9, smg: 66 };

let PA = null;
function pickupAssets() {
  if (PA) return PA;
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const octaGeo = new THREE.OctahedronGeometry(0.27, 0);
  const ringGeo = new THREE.RingGeometry(0.46, 0.62, 28);
  const dot = dotTexture();
  PA = { boxGeo, octaGeo, ringGeo, mats: {}, glowMats: {}, ringMats: {} };
  for (const kind of Object.keys(PICKUP_INFO)) {
    const info = PICKUP_INFO[kind];
    PA.mats[kind] = new THREE.MeshStandardMaterial({ color: info.color, emissive: info.glow, emissiveIntensity: 0.75, roughness: 0.38, metalness: 0.25 });
    PA.glowMats[kind] = new THREE.SpriteMaterial({ map: dot, color: info.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55, toneMapped: false });
    PA.ringMats[kind] = new THREE.MeshBasicMaterial({ color: info.glow, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  }
  PA.darkMat = new THREE.MeshStandardMaterial({ color: 0x1c2733, roughness: 0.5, metalness: 0.4 });
  PA.creamMat = new THREE.MeshStandardMaterial({ color: 0xf4eddc, roughness: 0.55, metalness: 0.1 });
  PA.greenMat = new THREE.MeshStandardMaterial({ color: 0x2fc855, emissive: 0x2fc855, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0.1 });
  return PA;
}

function buildPickupVisual(kind) {
  const P = pickupAssets();
  const group = new THREE.Group();
  const mesh = new THREE.Group();
  const add = (geo, mat, sx, sy, sz, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sx, sy, sz); m.position.set(x, y, z);
    mesh.add(m);
    return m;
  };
  if (kind === 'ammo') {
    add(P.boxGeo, P.mats.ammo, 0.54, 0.34, 0.34, 0, 0, 0);
    add(P.boxGeo, P.darkMat, 0.56, 0.09, 0.36, 0, 0.02, 0);
    add(P.boxGeo, P.creamMat, 0.2, 0.1, 0.37, 0, 0.13, 0);
    for (let i = -1; i <= 1; i++) add(P.boxGeo, P.creamMat, 0.06, 0.14, 0.06, i * 0.14, 0.21, 0);
  } else if (kind === 'health') {
    add(P.boxGeo, P.creamMat, 0.48, 0.38, 0.24, 0, 0, 0);
    add(P.boxGeo, P.darkMat, 0.5, 0.06, 0.26, 0, 0.12, 0);
    add(P.boxGeo, P.greenMat, 0.28, 0.09, 0.28, 0, 0, 0);
    add(P.boxGeo, P.greenMat, 0.09, 0.28, 0.28, 0, 0, 0);
  } else {
    add(P.octaGeo, P.mats.shield, 1, 1.25, 1, 0, 0, 0);
    add(P.boxGeo, P.creamMat, 0.2, 0.075, 0.2, 0, 0, 0);
  }
  group.add(mesh);
  const glow = new THREE.Sprite(P.glowMats[kind]);
  glow.scale.setScalar(1.9);
  glow.position.y = 0.66;
  group.add(glow);
  const ring = new THREE.Mesh(P.ringGeo, P.ringMats[kind]);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  group.add(ring);
  return { group, mesh, glow, ring };
}

export function installCombat(Game) {
  Object.assign(Game.prototype, {
    // =====================================================================
    // Run reset / weapon state
    // =====================================================================
    _resetCombat() {
      const p = this.player;
      p.spawnGrace = 1.3;
      p.sprinting = false;
      this._pendingWeapon = null;
      this._switchEquipped = true;
      this._pumpT = 0;
      this._vmFlashT = 0;
      this._swayX = 0; this._swayY = 0;
      this._sprintBlend = 0;
      this._hintT = 0;
      this._edgeBuf = 0;
      this._barrelQueue = [];
      this._hitRowT = 0;
      this._aimFrame = 0;
      this._vmMagLift = {};
      this.recoil = { pitch: 0, yaw: 0, vis: 0, flashT: 0, pumpT: 0, adsT: 0, tpKick: 0 };
      this.weaponId = 'rifle';
      this.playerRig.setWeapon(this.rigWeapons.rifle.model, this.rigWeapons.rifle.muzzle);
      if (this.playerRig.ring) this.playerRig.ring.visible = false;
      this._showHint('DEPLOYED', this.input?.usedTouch || document.body.classList.contains('touch') ? 'JOYSTICK MOVE · FIRE TO SHOOT · ROTATE TO AIM' : 'WASD MOVE · LMB FIRE · RMB AIM · V CAMERA', 5.2);
    },

    currentWeapon() { return this.weapons[this.weaponId]; },

    requestWeaponSlot(n) {
      if (this.state !== 'playing') return;
      const id = WEAPON_ORDER[n - 1];
      if (!id || id === this.weaponId) return;
      if (this.switchT > 0) return;
      this._pendingWeapon = id;
      this.switchT = 0.34; this.switchTotal = 0.34;
      this._switchEquipped = false;
      this.reloadT = 0; this.reloadTotal = 0; this._pumpT = 0; this._vmFlashT = 0;
      // do not carry a slow weapon's fire-rate cooldown onto the next weapon
      this.fireTimer = Math.min(this.fireTimer, 0.1);
      this.bloom = Math.min(this.bloom, WEAPONS[id].bloomPerShot);
      this.audio.weaponSwitch();
    },

    cycleWeapon(dir) {
      const cur = WEAPON_ORDER.indexOf(this.weaponId);
      const n = ((cur + dir) % WEAPON_ORDER.length + WEAPON_ORDER.length) % WEAPON_ORDER.length;
      this.requestWeaponSlot(n + 1);
    },

    _applyWeaponVisual(id) {
      this.weaponId = id;
      this.recoil.vis = 0;
      this.bloom = 0;
      this.recoil.flashT = 0;
      this._pumpT = 0;
      const rw = this.rigWeapons[id];
      if (this.playerRig) this.playerRig.setWeapon(rw.model, rw.muzzle);
      if (this.viewmodels) {
        const tps = this.cameraMode === 'tps';
        this.playerRig.root.visible = tps && this.state === 'playing';
        for (const wid of WEAPON_ORDER) this.viewmodels[wid].root.visible = !tps && wid === id && this.state === 'playing';
      }
    },

    _applyWeaponVisibility() {
      if (!this.viewmodels) return;
      const tps = this.cameraMode === 'tps';
      const playing = this.state === 'playing';
      this.playerRig.root.visible = tps && playing;
      for (const wid of WEAPON_ORDER) this.viewmodels[wid].root.visible = !tps && wid === this.weaponId && playing;
    },

    _showHint(key, text, dur = 2, warn = false) {
      this._hintT = dur;
      if (this.hud) this.hud.hint(true, key, text, warn);
    },

    // =====================================================================
    // Reloading
    // =====================================================================
    tryReload(manual = false) {
      const cfg = WEAPONS[this.weaponId], w = this.weapons[this.weaponId];
      if (this.state !== 'playing' || !this.player.alive) return false;
      if (this.reloadT > 0 || this.switchT > 0) return false;
      if (w.mag >= cfg.magSize) return false;
      if (w.reserve <= 0) {
        if (manual) { this.audio.emptyClick(); this._showHint('EMPTY', 'OUT OF RESERVE AMMO — SWITCH WEAPON', 1.8, true); }
        return false;
      }
      if (this._pumpT > 0) this._pumpT = 0;
      this.reloadT = cfg.reloadTime;
      this.reloadTotal = cfg.reloadTime;
      this.audio.reload(cfg.reloadTime, this.weaponId);
      return true;
    },

    _finishReload() {
      const cfg = WEAPONS[this.weaponId], w = this.weapons[this.weaponId];
      const need = cfg.magSize - w.mag;
      const take = Math.min(need, w.reserve);
      w.mag += take;
      w.reserve -= take;
      this.reloadT = 0; this.reloadTotal = 0;
      if (w.mag === 0 && w.reserve === 0) this._showHint('EMPTY', 'OUT OF AMMO — SWITCH WEAPON', 2.2, true);
    },

    // =====================================================================
    // Per-frame combat update
    // =====================================================================
    updateCombat(dt) {
      const p = this.player, cfg = WEAPONS[this.weaponId], w = this.weapons[this.weaponId], inp = this.input;
      const s = this.stats;

      if (p.spawnGrace > 0) p.spawnGrace -= dt;
      if (s.streak > 0) { s.streakT -= dt; if (s.streakT <= 0) s.streak = 0; }
      if (this._hintT > 0) { this._hintT -= dt; if (this._hintT <= 0) this.hud.hint(false); }
      if (this._hitRowT > 0) {
        this._hitRowT -= dt;
        if (this._hitRowT <= 0) document.querySelector('.health-row')?.classList.remove('hit');
      }

      this.fireTimer = Math.max(-0.1, this.fireTimer - dt);
      this.emptyClickCooldown = Math.max(0, this.emptyClickCooldown - dt);
      if (inp.consumeFireEdge()) this._edgeBuf = 0.2;
      else if (this._edgeBuf > 0) this._edgeBuf -= dt;

      // ---- weapon switch
      if (this.switchT > 0) {
        this.switchT = Math.max(0, this.switchT - dt);
        if (!this._switchEquipped && this.switchT <= this.switchTotal * 0.5) {
          this._switchEquipped = true;
          this._applyWeaponVisual(this._pendingWeapon);
        }
        if (this.switchT === 0 && !this._switchEquipped) {
          this._switchEquipped = true;
          this._applyWeaponVisual(this._pendingWeapon);
        }
      }

      // ---- reload timer
      if (this.reloadT > 0) {
        this.reloadT -= dt;
        if (this.reloadT <= 0) this._finishReload();
      }
      if (this.switchT <= 0) this._applyWeaponVisibility();

      // ---- firing
      const busy = this.reloadT > 0 || this.switchT > 0 || !p.alive;
      const wantFire = inp.firing && this.state === 'playing';
      if (wantFire && !busy && !p.sprinting) {
        if (w.mag > 0) {
          if (this.fireTimer <= 0 && (cfg.auto || this._edgeBuf > 0)) {
            this._edgeBuf = 0;
            this._fireShot(cfg, w);
            this.fireTimer = 1 / cfg.fireRate;
          }
        } else if (this.fireTimer <= 0 || inp.consumeFireEdgeHeld?.()) {
          // dry fire: auto reload if possible, else click
          if (w.reserve > 0) {
            if (!this.tryReload(false) && this.emptyClickCooldown <= 0) { this.audio.emptyClick(); this.emptyClickCooldown = 0.3; }
          } else if (this.emptyClickCooldown <= 0) {
            this.audio.emptyClick(); this.emptyClickCooldown = 0.35;
            this._showHint('EMPTY', 'OUT OF AMMO — SWITCH WEAPON', 1.6, true);
          }
        }
      }
      // edge buffer decays even if unused
      if (!wantFire) this._edgeBuf = Math.min(this._edgeBuf, 0.06);

      // ---- recoil / visual timers
      this.recoil.pitch = damp(this.recoil.pitch, 0, 6.5, dt);
      this.recoil.yaw = damp(this.recoil.yaw, 0, 6.5, dt);
      this.recoil.vis = damp(this.recoil.vis, 0, 11, dt);
      if (this.recoil.flashT > 0) this.recoil.flashT -= dt;
      if (this._vmFlashT > 0) this._vmFlashT -= dt;
      if (this._pumpT > 0) this._pumpT = Math.max(0, this._pumpT - dt);
      this.bloom = Math.max(0, this.bloom - cfg.bloomRecover * dt * (1 + this.adsBlend * 1.5));
      this._swayX = damp(this._swayX, 0, 12, dt);
      this._swayY = damp(this._swayY, 0, 12, dt);

      // ---- crosshair gap, aim highlight
      const spd = Math.hypot(p.vel.x, p.vel.z);
      let spread = lerp(cfg.spreadHip, cfg.spreadAds, this.adsBlend);
      spread += cfg.spreadMove * clamp(spd / PLAYER.walkSpeed, 0, 1.2) * (1 - this.adsBlend * 0.6) + this.bloom;
      if (!p.onGround) spread += cfg.spreadAir;
      const gapMult = 1 + clamp((spread - cfg.spreadHip) / Math.max(cfg.spreadHip, 0.001), -0.4, 3) * 0.85;
      this.crosshairGap = clamp(cfg.crosshairGap * gapMult * (1 - this.adsBlend * 0.32) + (this.cameraMode === 'tps' ? 3.5 : 0), 3, 64);

      this._aimFrame++;
      if ((this._aimFrame & 1) === 0 || this._aimDirty) {
        this._aimDirty = false;
        const origin = this._aimRay(_tA, _tDir);
        const eh = this.enemies.raycast(origin, _tDir, cfg.range);
        let onEnemy = false;
        if (eh) {
          const wh = this.world.raycast(origin, _tDir, eh.t, { skipBarrels: true });
          onEnemy = !wh.hit || eh.t <= wh.t + 0.05;
        }
        this.aimOnEnemy = onEnemy;
      }

      // ---- third-person rig animation (weapon actions) while in TPS
      if (this.cameraMode === 'tps' && p.alive) {
        const rig = this.playerRig;
        rig.root.position.set(p.pos.x, p.pos.y, p.pos.z);
        rig.root.rotation.y = p.yaw;
        rig.update(dt, {
          speed: p.speed || 0,
          aiming: this.adsBlend > 0.4 || this.recoil.flashT > 0 || this.reloadT > 0,
          grounded: p.onGround, vy: p.vel.y,
          pitch: clamp(p.pitch + this.recoil.pitch, -1.1, 1.1) * 0.85,
          reloading: this.reloadT > 0,
          reloadT: this.reloadTotal > 0 ? clamp(1 - this.reloadT / this.reloadTotal, 0, 1) : 0,
          landed: p.landT > 0.03,
          fireImpulse: this.recoil.vis > 0.25 ? 0.5 : 0,
          hitImpulse: 0,
        });
      }

      // ---- viewmodel
      this._updateViewmodel(dt, this.time);

      // ---- delayed barrel chain
      for (let i = this._barrelQueue.length - 1; i >= 0; i--) {
        const q = this._barrelQueue[i];
        q.t -= dt;
        if (q.t <= 0) {
          this._barrelQueue.splice(i, 1);
          if (q.barrel.alive) this.damageBarrel(q.barrel, 999, _tB.set(q.barrel.x, (q.barrel.minY || 0) + 0.8, q.barrel.z));
        }
      }
    },

    // =====================================================================
    // Aim ray (eye origin + direction toward crosshair)
    // =====================================================================
    _aimRay(origin, dir) {
      const p = this.player;
      origin.set(p.pos.x, p.pos.y + p.eyeHeight, p.pos.z);
      if (this.cameraMode === 'fps') {
        this.aimDir(dir);
      } else {
        this.aimDir(_tC);
        _tD.copy(this.camera.position).addScaledVector(_tC, 80);
        dir.subVectors(_tD, origin).normalize();
      }
      return origin;
    },

    _shotMuzzle(out) {
      if (this.cameraMode === 'tps') {
        this.playerRig.root.updateWorldMatrix(true, true);
        return this.playerRig.getMuzzleWorld(out).clone();
      }
      const cam = this.camera;
      _tA.set(0, 0, -1).applyQuaternion(cam.quaternion);
      _tB.set(1, 0, 0).applyQuaternion(cam.quaternion);
      _tC.set(0, 1, 0).applyQuaternion(cam.quaternion);
      return out.copy(cam.position).addScaledVector(_tA, 1.25).addScaledVector(_tB, 0.27).addScaledVector(_tC, -0.2);
    },

    // =====================================================================
    // Firing
    // =====================================================================
    _fireShot(cfg, w) {
      const p = this.player;
      w.mag--;
      this.stats.shots++;

      // base aim ray
      const origin = this._aimRay(_tA, _tDir).clone();
      const baseDir = _tDir.clone();
      _tRight.crossVectors(baseDir, _tC.set(0, 1, 0));
      if (_tRight.lengthSq() < 1e-6) _tRight.set(1, 0, 0);
      _tRight.normalize();
      _tUp2.crossVectors(_tRight, baseDir).normalize();

      // spread for this trigger pull
      let spread = lerp(cfg.spreadHip, cfg.spreadAds, this.adsBlend);
      const spd = Math.hypot(p.vel.x, p.vel.z);
      spread += cfg.spreadMove * clamp(spd / PLAYER.walkSpeed, 0, 1.2) * (1 - this.adsBlend * 0.6) + this.bloom;
      if (!p.onGround) spread += cfg.spreadAir;
      if (cfg.id === 'shotgun' && this.adsBlend > 0.5) spread *= 0.9;

      const muzzle = this._shotMuzzle(_tMuz).clone();
      const pellets = cfg.pellets;
      let anyHit = false, anyHead = false, anyKill = false;
      let firstImpact = null;
      const dmgByEnemy = new Map();

      for (let i = 0; i < pellets; i++) {
        const d = _tD;
        if (spread > 0.0001) {
          const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * spread;
          d.copy(baseDir).addScaledVector(_tRight, Math.cos(a) * rr).addScaledVector(_tUp2, Math.sin(a) * rr).normalize();
        } else d.copy(baseDir);

        const eh = this.enemies.raycast(origin, d, cfg.range);
        const wh = this.world.raycast(origin, d, cfg.range);
        const worldT = wh.hit ? wh.t : Infinity;
        const drawTracer = pellets === 1 || i < 3;

        if (eh && eh.t < worldT - 0.02) {
          // enemy hit
          const dist = eh.t;
          let fall = 1;
          if (dist > cfg.falloffStart) fall = lerp(1, cfg.minDamageMult, clamp((dist - cfg.falloffStart) / (cfg.falloffEnd - cfg.falloffStart), 0, 1));
          let dmg = cfg.damage * fall * (eh.isHead ? cfg.headMult : 1);
          dmg = Math.max(1, dmg);
          const res = this.enemies.damageEnemy(eh.enemy, dmg, { dir: d, knockback: 0.1, isHead: eh.isHead, weaponId: cfg.id });
          this.fx.impact(eh.point, null, 'enemy');
          if (drawTracer) this.fx.spawnTracer(muzzle, eh.point, cfg.tracerColor, pellets > 1 ? 0.018 : 0.026, 0.07);
          const rec = dmgByEnemy.get(eh.enemy) || { dmg: 0, head: false, point: eh.point.clone(), killed: false };
          rec.dmg += res.dealt; rec.head = rec.head || eh.isHead; rec.killed = rec.killed || res.killed;
          if (eh.isHead) rec.point.copy(eh.point);
          dmgByEnemy.set(eh.enemy, rec);
          this.stats.damage += res.dealt;
          anyHit = true; anyHead = anyHead || eh.isHead; anyKill = anyKill || res.killed;
          if (!firstImpact) firstImpact = eh.point.clone();
        } else if (wh.hit) {
          // world / barrel hit
          if (drawTracer) this.fx.spawnTracer(muzzle, wh.point, cfg.tracerColor, pellets > 1 ? 0.016 : 0.024, 0.065);
          if (wh.type === 'barrel') {
            this.fx.impact(wh.point, wh.normal, 'metal');
            this.damageBarrel(wh.collider, cfg.damage * (eh ? 1 : 1), wh.point);
          } else {
            this.fx.impact(wh.point, wh.normal, wh.type === 'ground' ? 'dirt' : 'world');
          }
          if (i < 2) this.fx.muzzleSmoke(wh.point, _tC.set(-d.x, 0.3, -d.z), 0.6);
        } else if (drawTracer) {
          _tD.copy(origin).addScaledVector(d, cfg.range * 0.8);
          this.fx.spawnTracer(muzzle, _tD, cfg.tracerColor, 0.02, 0.06);
        }
      }

      // damage numbers / hitmarkers
      let shown = 0;
      for (const [, rec] of dmgByEnemy) {
        if (shown >= 4) break;
        shown++;
        rec.point.y += 0.12;
        const cls = rec.head ? 'head' : (rec.killed ? 'kill' : '');
        this.hud.damageNumber(rec.point, rec.dmg, cls);
      }
      if (anyKill) this.hud.showHitmarker('kill');
      else if (anyHead) this.hud.showHitmarker('head');
      else if (anyHit) this.hud.showHitmarker('hit');
      if (anyHit) {
        this.stats.hits++;
        this.audio.hitmarker(anyHead);
      }

      // feedback: recoil, bloom, muzzle flash, sound, shake
      const adsK = 1 - this.adsBlend * 0.25;
      this.recoil.pitch += cfg.recoilPitch * adsK * rand(0.82, 1.15);
      this.recoil.yaw += rand(-cfg.recoilYaw, cfg.recoilYaw) * adsK;
      this.recoil.pitch = clamp(this.recoil.pitch, -0.2, 0.5);
      this.recoil.yaw = clamp(this.recoil.yaw, -0.2, 0.2);
      this.recoil.vis = Math.min(1.6, this.recoil.vis + cfg.kick * 8.5);
      this.recoil.flashT = 0.06;
      this._vmFlashT = 0.065;
      this.bloom = Math.min(cfg.maxBloom, this.bloom + cfg.bloomPerShot);
      if (cfg.id === 'shotgun') this._pumpT = 0.46;
      this.audio.shoot(cfg.sfx, this.adsBlend > 0.5);
      this.shake(cfg.shake * (1 - this.adsBlend * 0.3));
      this.fx.flashLight(muzzle, 7, 0xffc070, 0.055);
      const smokeDir = this.forward(_tC);
      this.fx.muzzleSmoke(muzzle, smokeDir, cfg.id === 'shotgun' ? 1.3 : 0.8);

      if (w.mag === 0) {
        if (w.reserve > 0) this._showHint('R', 'RELOAD', 1.6);
        else this._showHint('EMPTY', 'OUT OF AMMO — SWITCH WEAPON', 2.0, true);
      }
      this._aimDirty = true;
    },

    // =====================================================================
    // Viewmodel animation (FPS overlay)
    // =====================================================================
    _updateViewmodel(dt, t) {
      if (!this.viewmodels) return;
      const vm = this.viewmodels[this.weaponId];
      const cfg = WEAPONS[this.weaponId];
      const p = this.player;
      const ads = this.adsBlend;
      const speed = p.speed || 0;
      const bobAmt = clamp(speed / PLAYER.walkSpeed, 0, 1.35) * (1 - ads * 0.78) * (p.onGround ? 1 : 0.25);
      const bobT = p.bobPhase;

      // ---- position / rotation targets
      _tA.copy(vm.basePos).lerp(vm.adsPos, ads);
      // raise slightly before settling on the optic so the muzzle never sweeps through near geometry
      _tA.y += Math.sin(ads * Math.PI) * 0.045;
      _tEuler.set(
        lerp(vm.baseRot.x, vm.adsRot.x, ads),
        lerp(vm.baseRot.y, vm.adsRot.y, ads),
        lerp(vm.baseRot.z, vm.adsRot.z, ads),
      );

      // idle breathing + walk bob
      _tA.y += Math.sin(t * 1.7) * 0.0045 * (1 - ads * 0.5) - Math.abs(Math.cos(bobT)) * 0.016 * bobAmt + Math.sin(bobT * 2) * 0.005 * bobAmt;
      _tA.x += Math.sin(bobT) * 0.017 * bobAmt;
      _tEuler.z += Math.sin(bobT) * 0.012 * bobAmt;
      _tEuler.y += Math.sin(bobT) * 0.014 * bobAmt;

      // look sway
      _tA.x += clamp(this._swayX * 0.55, -0.035, 0.035) * (1 - ads * 0.6);
      _tA.y -= clamp(this._swayY * 0.5, -0.03, 0.03) * (1 - ads * 0.6);
      _tEuler.y += clamp(this._swayX * 0.5, -0.05, 0.05) * (1 - ads * 0.6);
      _tEuler.x += clamp(this._swayY * 0.45, -0.05, 0.05) * (1 - ads * 0.6);

      // landing dip
      if (p.landT > 0) { _tA.y -= p.landT * 0.1; _tEuler.x -= p.landT * 0.12; }

      // recoil kickback
      const kick = this.recoil.vis;
      _tA.z += kick * 0.095 * (1 - ads * 0.4);
      _tA.y += kick * 0.012;
      _tEuler.x += kick * 0.075 * (1 - ads * 0.4);
      _tEuler.z += Math.sin(t * 70) * kick * 0.012;

      // sprint pose
      this._sprintBlend = damp(this._sprintBlend, p.sprinting ? 1 : 0, 11, dt);
      const spr = this._sprintBlend;
      _tA.x -= spr * 0.075;
      _tA.y -= spr * 0.055 + Math.sin(bobT * 2) * 0.01 * spr;
      _tEuler.x -= spr * 0.2;
      _tEuler.y += spr * 0.58;
      _tEuler.z += spr * 0.18;

      // weapon switch (lower / raise)
      if (this.switchT > 0) {
        const k = this.switchT / this.switchTotal;
        const lower = 1 - Math.abs(k * 2 - 1);
        _tA.y -= lower * 0.34;
        _tEuler.x -= lower * 0.55;
        _tEuler.z += lower * 0.25;
      }

      // reload: tilt the gun, drop and re-insert the mag
      let reloadK = 0;
      if (this.reloadT > 0) {
        const r = clamp(1 - this.reloadT / Math.max(0.001, this.reloadTotal), 0, 1);
        reloadK = Math.sin(clamp(r * 1.06, 0, 1) * Math.PI);
        _tEuler.z += reloadK * 0.34;
        _tEuler.x += reloadK * 0.2 + Math.sin(r * Math.PI * 2) * 0.04;
        _tEuler.y += reloadK * 0.22;
        _tA.y -= reloadK * 0.05;
        _tA.x -= reloadK * 0.085;
        _tA.z += reloadK * 0.015;
      }
      if (vm.mag) {
        if (!vm._magBase) vm._magBase = vm.mag.position.clone();
        let lift = 0;
        if (this.reloadT > 0) {
          const r = clamp(1 - this.reloadT / Math.max(0.001, this.reloadTotal), 0, 1);
          // out during 10–45%, in during 50–85%
          if (r > 0.08 && r < 0.5) lift = Math.min(1, (r - 0.08) / 0.14);
          else if (r >= 0.5 && r < 0.9) lift = 1 - clamp((r - 0.52) / 0.26, 0, 1);
        }
        vm.mag.position.y = vm._magBase.y - lift * 0.32;
        vm.mag.position.z = vm._magBase.z + lift * 0.04;
      }
      // pump action (shotgun)
      let pumpK = 0;
      if (vm.pump) {
        if (!vm._pumpBase) vm._pumpBase = vm.pump.position.clone();
        if (this._pumpT > 0) {
          const u = 1 - this._pumpT / 0.46; // 0..1
          pumpK = u < 0.42 ? Math.sin((u / 0.42) * Math.PI * 0.5) : Math.cos(((u - 0.42) / 0.58) * Math.PI * 0.5);
          if (u > 0.8) pumpK *= (1 - u) / 0.2;
        }
        vm.pump.position.z = vm._pumpBase.z + pumpK * 0.115;
      }
      // support hand: pump / reload motion, then slide both arms out of the way while aiming
      if (vm.leftArm) {
        if (!vm._leftBase) vm._leftBase = vm.leftArm.position.clone();
        vm.leftArm.position.copy(vm._leftBase);
        if (vm.pump) {
          vm.leftArm.position.z += pumpK * 0.115;
          vm.leftArm.position.y += pumpK * 0.012;
        } else {
          vm.leftArm.position.y -= reloadK * 0.07;
          vm.leftArm.position.z += reloadK * 0.06;
        }
        vm.leftArm.position.x -= ads * 0.2;
        vm.leftArm.position.y -= ads * 0.22;
        vm.leftArm.rotation.x = -ads * 0.08;
      }
      if (vm.rightArm) {
        vm.rightArm.position.set(ads * 0.4, -ads * 0.3, ads * 0.16);
      }

      vm.root.position.copy(_tA);
      vm.root.rotation.copy(_tEuler);

      // muzzle flash sprite
      if (this._vmFlashT > 0 && !this._inMenuLike()) {
        const k = clamp(this._vmFlashT / 0.065, 0, 1);
        vm.flashMat.opacity = 0.95 * k;
        const base = cfg.id === 'shotgun' ? 0.52 : 0.36;
        vm.flash.scale.setScalar(base * (0.75 + Math.random() * 0.55));
        vm.flashMat.rotation = Math.random() * TAU;
      } else {
        vm.flashMat.opacity = 0;
      }

      // view camera FOV tightens slightly while aiming
      const targetFov = lerp(55, 44, ads);
      if (Math.abs(this.viewCamera.fov - targetFov) > 0.05) {
        this.viewCamera.fov = damp(this.viewCamera.fov, targetFov, 12, dt);
        this.viewCamera.updateProjectionMatrix();
      }
    },

    // =====================================================================
    // Damage to player
    // =====================================================================
    damagePlayer(amount, sourcePos, kind = 'bullet') {
      const p = this.player;
      if (this.state !== 'playing' || !p.alive) return;
      if ((p.spawnGrace || 0) > 0 || this._godMode) return;
      amount = Math.max(0, amount);
      if (amount < 0.5) return;

      const beforeShield = p.shield;
      let dmg = amount;
      if (p.shield > 0) {
        const absorbed = Math.min(p.shield, dmg);
        p.shield -= absorbed;
        dmg -= absorbed;
      }
      if (dmg > 0) p.health -= dmg;
      this.stats.taken += amount;
      p.lastDamageT = this.time;
      p.slowT = (kind === 'explosion' || kind === 'splash') ? 0.5 : 0.22;

      if (beforeShield > 0 && p.shield <= 0) this.audio.shieldBreak();
      this.audio.hurt();
      this.hud.flashDamage(clamp(amount / 20, 0.35, 1));
      if (sourcePos) this.hud.damageFrom(sourcePos);
      this.shake(clamp(0.2 + amount * 0.012, 0.22, 0.65));
      const row = document.querySelector('.health-row');
      if (row) {
        row.classList.remove('hit'); void row.offsetWidth; row.classList.add('hit');
        this._hitRowT = 0.3;
      }

      if (p.health <= 0) {
        p.health = 0;
        p.alive = false;
        p.sprinting = false;
        this.defeat();
      }
    },

    // =====================================================================
    // Explosive barrels
    // =====================================================================
    damageBarrel(barrel, amount, point) {
      if (!barrel || !barrel.alive || barrel.exploded) return;
      if (this.state !== 'playing') return;
      const dmg = amount > 0 ? amount : 55;
      barrel.hp = (barrel.hp ?? 40) - dmg;
      if (barrel.hp > 0) {
        // spark feedback for non-lethal hits
        this.fx.spark(barrel.x, (barrel.minY || 0) + 0.9, barrel.z, { count: 4, speed: 2.4, color: [1, 0.7, 0.3], colorEnd: [1, 0.3, 0.1] });
        return;
      }
      this._explodeBarrel(barrel, point);
    },

    _explodeBarrel(barrel, point) {
      const PX = barrel.x, PZ = barrel.z, PY = (barrel.minY ?? terrainHeight(PX, PZ)) + 0.7;
      const radius = 6.2;
      barrel.alive = false;
      barrel.exploded = true;
      this.world.destroyBarrel(barrel);
      // if the barrel has a group handled by world.destroyBarrel
      if (barrel.group) barrel.group.visible = false;

      this.fx.explosion(_tA.set(PX, PY, PZ), 5.6, 0xffa53a);
      this.audio.explosion(1.05);
      this.shake(clamp(0.75 - Math.hypot(PX - this.player.pos.x, PZ - this.player.pos.z) * 0.025, 0.15, 0.75));

      // damage enemies
      for (const e of [...this.enemies.enemies]) {
        if (e.dead || e.state !== 'active') continue;
        const dx = e.pos.x - PX, dz = e.pos.z - PZ;
        const d = Math.hypot(dx, dz);
        if (d > radius) continue;
        const fall = 1 - clamp((d - 1) / (radius - 1), 0, 1) * 0.75;
        const dmg = 210 * fall;
        const res = this.enemies.damageEnemy(e, dmg, { dir: _tB.set(dx / (d || 1), 0, dz / (d || 1)), knockback: 2.6, isHead: false, weaponId: 'barrel' });
        this.stats.damage += res.dealt;
        this.hud.damageNumber(_tC.set(e.pos.x, e.pos.y + 1.7 * e.cfg.scale, e.pos.z), res.dealt, res.killed ? 'kill' : '');
      }

      // damage player
      const pdx = this.player.pos.x - PX, pdz = this.player.pos.z - PZ;
      const pd = Math.hypot(pdx, pdz);
      if (pd < radius) {
        const fall = 1 - clamp(pd / radius, 0, 1) * 0.72;
        this.damagePlayer(46 * fall, _tA.set(PX, PY, PZ), 'explosion');
      }

      // chain-detonate nearby barrels with a short delay
      for (const b of this.world.barrels) {
        if (!b.alive || b.exploded || b === barrel) continue;
        if (Math.hypot(b.x - PX, b.z - PZ) < 5.4) {
          this._barrelQueue.push({ barrel: b, t: rand(0.1, 0.26) });
        }
      }
    },

    // =====================================================================
    // Enemy killed -> score, drops, feed
    // =====================================================================
    onEnemyKilled(e, opts = {}) {
      const s = this.stats;
      s.kills++;
      if (opts.isHead) s.headshots++;
      s.streak = (s.streakT > 0) ? s.streak + 1 : 1;
      s.streakT = 3.6;
      s.bestStreak = Math.max(s.bestStreak, s.streak);
      const mult = 1 + Math.min(s.streak - 1, 10) * 0.1;
      const pts = Math.round(e.cfg.score * mult * (opts.isHead ? 1.15 : 1));
      this.addScore(pts, true);
      this.audio.kill();

      const wcfg = WEAPONS[this.weaponId];
      const src = opts.weaponId === 'barrel' ? 'FUEL BARREL' : (wcfg ? wcfg.code : 'AR-7');
      this.hud.killFeed(
        `<span class="ki-icon">${opts.weaponId === 'barrel' ? '✸' : '▸'}</span><span>${src}</span><span>·</span><b>${e.cfg.name}</b>${opts.isHead ? '<span>HEADSHOT</span>' : ''}${s.streak >= 3 ? `<span>×${s.streak}</span>` : ''}`,
        { head: !!opts.isHead },
      );

      // drops
      const p = this.player;
      if (e.type === 'boss') {
        this.spawnPickup(e.pos.clone(), 'health');
        this.spawnPickup(_tA.copy(e.pos).add(_tB.set(1.8, 0, 0.6)), 'ammo');
        this.spawnPickup(_tA.copy(e.pos).add(_tB.set(-1.8, 0, 0.6)), 'shield');
        this.hud.showBanner('TARGET ELIMINATED', 'WARDEN ZERO DOWN', 'Mop up the remaining hostiles', 'gold', 2.4);
        this.audio.setMusicMode('combat');
      } else if (e.type === 'heavy') {
        if (Math.random() < 0.85) this.spawnPickup(e.pos.clone(), Math.random() < 0.55 ? 'health' : 'ammo');
      } else if (Math.random() < (e.cfg.dropChance ?? 0.15)) {
        let kind;
        const r = Math.random();
        if (p.health < 45 && r < 0.62) kind = 'health';
        else if (r < 0.44) kind = 'ammo';
        else if (r < 0.74) kind = 'shield';
        else kind = 'health';
        this.spawnPickup(e.pos.clone(), kind);
      }
    },

    // =====================================================================
    // Pickups
    // =====================================================================
    spawnPickup(pos, kind = 'ammo') {
      if (!PICKUP_INFO[kind]) kind = 'ammo';
      const y = terrainHeight(pos.x, pos.z);
      const vis = buildPickupVisual(kind);
      vis.group.position.set(pos.x, y, pos.z);
      this.scene.add(vis.group);
      const pick = {
        kind, pos: new THREE.Vector3(pos.x, y, pos.z),
        group: vis.group, mesh: vis.mesh, glow: vis.glow, ring: vis.ring,
        t: 0, age: 0, life: 28, phase: Math.random() * TAU, collected: false,
      };
      this.pickups.push(pick);
      return pick;
    },

    _clearPickups() {
      if (!this.pickups) { this.pickups = []; return; }
      for (const p of this.pickups) {
        if (p.group && p.group.parent) p.group.parent.remove(p.group);
      }
      this.pickups.length = 0;
    },

    _pickupWanted(kind) {
      const p = this.player;
      if (kind === 'health') return p.health < p.maxHealth - 0.5;
      if (kind === 'shield') return p.shield < p.maxShield - 0.5;
      for (const id of WEAPON_ORDER) {
        if (this.weapons[id].reserve < WEAPONS[id].reserveMax) return true;
      }
      return false;
    },

    _collectPickup(pick) {
      const p = this.player, info = PICKUP_INFO[pick.kind];
      let label = info.label;
      if (pick.kind === 'health') {
        const before = p.health;
        p.health = Math.min(p.maxHealth, p.health + 30);
        label = `+${Math.round(p.health - before)} HP`;
      } else if (pick.kind === 'shield') {
        const before = p.shield;
        p.shield = Math.min(p.maxShield, p.shield + 25);
        label = `+${Math.round(p.shield - before)} SHIELD`;
      } else {
        for (const id of WEAPON_ORDER) {
          const w = this.weapons[id];
          w.reserve = Math.min(WEAPONS[id].reserveMax, w.reserve + AMMO_PACK[id]);
        }
        label = 'AMMO RESUPPLY';
      }
      pick.collected = true;
      if (pick.group.parent) pick.group.parent.remove(pick.group);
      const idx = this.pickups.indexOf(pick);
      if (idx >= 0) this.pickups.splice(idx, 1);
      this.fx.pickupBurst(pick.pos, info.color);
      this.audio.pickup(pick.kind);
      this.hud.damageNumber(_tA.copy(pick.pos).setY(pick.pos.y + 1.35), label, pick.kind === 'ammo' ? '' : 'heal');
    },

    updatePickups(dt) {
      const p = this.player;
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const k = this.pickups[i];
        k.age += dt;
        // spawn-in pop & bob
        const pop = clamp(k.age / 0.32, 0, 1);
        const dropY = (1 - pop) * (1 - pop) * 1.3;
        const bob = Math.sin(k.age * 2.6 + k.phase) * 0.09;
        k.group.position.y = k.pos.y + dropY;
        k.mesh.position.y = 0.62 + bob;
        k.mesh.rotation.y += dt * 1.9;
        k.glow.scale.setScalar((1.7 + Math.sin(k.age * 3.4 + k.phase) * 0.22) * pop);
        k.glow.position.y = 0.62 + bob;
        const rs = (1 + Math.sin(k.age * 2.2 + k.phase) * 0.1) * (0.6 + 0.4 * pop);
        k.ring.scale.setScalar(rs);
        k.ring.position.y = 0.06;
        if (k.age > k.life - 3) {
          const f = clamp((k.life - k.age) / 3, 0, 1);
          k.group.scale.setScalar(0.4 + 0.6 * f);
          k.ring.material.opacity = 0.65; // shared material — keep static
        }

        // collect check
        if (this.state === 'playing' && p.alive && pop > 0.5) {
          const dx = p.pos.x - k.pos.x, dz = p.pos.z - k.pos.z;
          const dy = p.pos.y - k.pos.y;
          if (dx * dx + dz * dz < 1.6 * 1.6 && Math.abs(dy) < 2.2) {
            if (this._pickupWanted(k.kind)) { this._collectPickup(k); continue; }
          }
        }
        // expire
        if (k.age >= k.life) {
          if (k.group.parent) k.group.parent.remove(k.group);
          this.pickups.splice(i, 1);
        }
      }
    },

    // debug/test helper: spawn an enemy near a point for deterministic tests
    debugSpawn(type = 'grunt', x = 0, z = 6) {
      const e = this.enemies.spawnEnemy(type, { x, z });
      return e;
    },
  });
}
