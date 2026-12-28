import * as THREE from 'three';
import { ENEMY_TYPES, WAVES, DIFFICULTY, PLAY_RADIUS } from './config.js';
import { createCharacter, applyHitFlash } from './character.js';
import { getEnemyWeapon } from './weapons.js';
import { rand, randInt, clamp, dampAngle, damp, TAU, pick, raySphere, rayCylinder, dotTexture } from './utils.js';
import { terrainHeight } from './world/terrain.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

// ---------------------------------------------------------------------------
// Enemy & wave manager: spawning, steering, squad AI, hitscan + plasma attacks
// ---------------------------------------------------------------------------
export class EnemyManager {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.world = game.world;
    this.fx = game.fx;
    this.enemies = [];
    this.projectiles = [];
    this.dying = [];
    this.group = new THREE.Group();
    this.group.name = 'enemies';
    this.scene.add(this.group);

    // pooled plasma projectiles
    this.projGeo = new THREE.SphereGeometry(0.17, 12, 10);
    this.projMats = {
      heavy: new THREE.MeshBasicMaterial({ color: 0xffa23d, toneMapped: false }),
      boss: new THREE.MeshBasicMaterial({ color: 0xe07aff, toneMapped: false }),
    };
    this.projGlowMat = new THREE.SpriteMaterial({
      map: dotTexture(), color: 0xffb04a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9, toneMapped: false,
    });

    this.waveIndex = -1;
    this.waveActive = false;
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.spawnInterval = 1;
    this.spawnCount = 3;
    this.aliveAtWaveStart = 0;
    this.waveDelay = 0;
    this._uid = 0;
  }

  // ------------------------------------------------------------------ waves
  reset() {
    for (const e of this.enemies) this.group.remove(e.rig.root);
    for (const d of this.dying) this.group.remove(d.rig.root);
    for (const p of this.projectiles) this._releaseProjectile(p);
    this.enemies.length = 0;
    this.dying.length = 0;
    this.projectiles.length = 0;
    this.spawnQueue.length = 0;
    this.waveActive = false;
    this.waveIndex = -1;
    this.waveDelay = 0;
    this.spawnTimer = 0;
  }

  startWave(index) {
    this.waveIndex = index;
    const wave = WAVES[index];
    this.waveActive = true;
    this.spawnQueue = [];
    for (const [type, count] of wave.roster) {
      for (let i = 0; i < count; i++) this.spawnQueue.push(type);
    }
    // shuffle but keep boss near the end of the queue
    const boss = this.spawnQueue.filter((t) => t === 'boss');
    const rest = this.spawnQueue.filter((t) => t !== 'boss');
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    // spread out archetypes so grunt/trooper/heavy mix nicely
    this.spawnQueue = [...rest, ...boss];
    this.spawnInterval = wave.spawnInterval;
    this.spawnCount = wave.spawnCount;
    this.spawnTimer = 0.4;
    this.waveTotal = this.spawnQueue.length;
    this.waveKilled = 0;
    this.waveDelay = 0;
  }

  get remaining() {
    return this.spawnQueue.length + this.enemies.length;
  }

  get totalInWave() {
    return this.waveTotal || 0;
  }

  /** Pick a spawn point outside the player's immediate view/distance. */
  _pickSpawn(type) {
    const player = this.game.player;
    const pts = this.world.enemySpawns;
    let best = null, bestScore = -Infinity;
    for (let i = 0; i < 6; i++) {
      const p = pick(pts);
      const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      let score = Math.min(d, 34);
      if (d < 13) score -= 30;
      if (type === 'boss' && d < 18) score += 10;
      // prefer points not occupied by another enemy
      for (const e of this.enemies) {
        if (Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < 2.2) score -= 8;
      }
      score += rand(0, 6);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    // jitter
    const a = Math.random() * TAU, r = rand(0.6, 2.2);
    const x = clamp(best.x + Math.cos(a) * r, -PLAY_RADIUS + 1, PLAY_RADIUS - 1);
    const z = clamp(best.z + Math.sin(a) * r, -PLAY_RADIUS + 1, PLAY_RADIUS - 1);
    if (Math.hypot(x, z) > PLAY_RADIUS - 0.5) return { x: best.x, z: best.z };
    if (this.world.pointBlocked(x, z, 0.7, terrainHeight(x, z))) return { x: best.x, z: best.z };
    return { x, z };
  }

  spawnEnemy(type, posOverride = null) {
    const cfg = ENEMY_TYPES[type];
    const diff = DIFFICULTY[this.game.settings.difficulty] || DIFFICULTY.soldier;
    const spot = posOverride || this._pickSpawn(type);
    const y = terrainHeight(spot.x, spot.z);
    const ew = getEnemyWeapon(type);
    const rig = createCharacter({ variant: cfg.variant, scale: cfg.scale, weaponModel: ew.model, weaponMuzzle: ew.muzzle, showRing: true });
    rig.root.position.set(spot.x, y, spot.z);
    rig.root.rotation.y = Math.atan2(-(this.game.player.pos.x - spot.x), -(this.game.player.pos.z - spot.z));
    rig.model.scale.setScalar(0.01);
    this.group.add(rig.root);

    const maxHp = Math.round(cfg.hp * diff.enemyHealth);
    const e = {
      id: ++this._uid,
      type, cfg, rig,
      pos: rig.root.position,
      vel: new THREE.Vector3(),
      yaw: rig.root.rotation.y,
      hp: maxHp, maxHp, radius: cfg.radius,
      state: 'spawn', stateT: 0,
      fireCooldown: rand(0.6, 1.7),
      burstLeft: 0, burstTimer: 0,
      fireTimer: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: rand(1.2, 3.0),
      detourTimer: 0, detourDir: 1,
      specialTimer: type === 'boss' ? 6.5 : 0,
      lastSeenT: 0, seesPlayer: false,
      hitFlash: 0, flinchT: 0,
      animSpeed: 0, aimBlend: 0,
      fireAnim: 0,
      dead: false,
      displayName: cfg.name,
      score: cfg.score,
    };
    this.enemies.push(e);
    this.fx.spawnDrop(_v1.set(spot.x, y, spot.z), type === 'boss' ? 0xd35cff : type === 'heavy' ? 0xffa23d : type === 'trooper' ? 0xb188ff : 0xff6a3d);
    if (type === 'boss') {
      this.game.audio.bossRoar();
      if (this.game.onBossSpawn) this.game.onBossSpawn();
    }
    return e;
  }

  // ------------------------------------------------------------------ damage
  /** Player hitscan against enemy hitboxes. Returns nearest hit or null. */
  raycast(origin, dir, maxDist) {
    let best = null;
    let bestT = maxDist;
    for (const e of this.enemies) {
      if (e.dead || e.state === 'spawn') continue;
      const s = e.cfg.scale;
      const px = e.pos.x, pz = e.pos.z, py = e.pos.y;
      // head sphere
      const headC = _v1.set(px, py + 1.655 * s, pz);
      const headR = 0.25 * s;
      // body cylinder (slightly generous)
      const cyl = { x: px, z: pz, r: e.radius * 0.95, minY: py + 0.05, maxY: py + 1.46 * s };
      const hBody = rayCylinder(origin, dir, cyl, bestT);
      const tHead = raySphere(origin, dir, headC, headR);
      let t = null, isHead = false;
      if (hBody && hBody.t < bestT) { t = hBody.t; }
      if (tHead > 0 && tHead < (t ?? bestT)) { t = tHead; isHead = true; }
      if (t !== null && t < bestT) {
        bestT = t;
        best = { enemy: e, t, isHead, point: new THREE.Vector3().copy(origin).addScaledVector(dir, t) };
      }
    }
    return best;
  }

  damageEnemy(e, amount, opts = {}) {
    if (e.dead || e.state === 'spawn') return { killed: false, dealt: 0 };
    const dmg = Math.max(1, Math.round(amount));
    e.hp -= dmg;
    e.hitFlash = Math.max(e.hitFlash, 0.55);
    e.flinchT = 0.35;
    e.fireAnim = Math.max(e.fireAnim, 0.35);
    // hit reaction: small knockback + interrupts stagger
    if (opts.dir) {
      const kb = (opts.knockback ?? 0.12) * (e.type === 'boss' ? 0.15 : e.type === 'heavy' ? 0.4 : 1);
      e.pos.x += opts.dir.x * kb;
      e.pos.z += opts.dir.z * kb;
    }
    if (e.hp <= 0) {
      this._kill(e, opts);
      return { killed: true, dealt: dmg };
    }
    return { killed: false, dealt: dmg };
  }

  _kill(e, opts = {}) {
    if (e.dead) return;
    e.dead = true;
    e.state = 'dying';
    e.stateT = 0;
    e.hp = 0;
    const big = e.type === 'boss';
    const s = e.cfg.scale;
    this.fx.enemyDeath(e.pos, e.rig.palette.glow ?? 0xff8a3d, big);
    this.game.audio.enemyDeath(e.type);
    // remove from active list
    const i = this.enemies.indexOf(e);
    if (i >= 0) this.enemies.splice(i, 1);
    e.rig.ring && (e.rig.ring.visible = false);
    this.dying.push(e);
    this.waveKilled = (this.waveKilled || 0) + 1;
    if (big) {
      this.game.shake(0.9);
      this.fx.explosion(_v1.copy(e.pos).setY(e.pos.y + 0.6), 5.5, 0xd070ff);
      this.game.audio.explosion(1.4);
    }
    this.game.onEnemyKilled(e, opts);
  }

  // ------------------------------------------------------------------ update
  update(dt, time) {
    const game = this.game;
    const player = game.player;
    // spawning
    if (this.waveActive && this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      const maxAlive = Math.min(this.spawnCount, 9);
      if (this.spawnTimer <= 0 && this.enemies.length < maxAlive) {
        const type = this.spawnQueue.shift();
        this.spawnEnemy(type);
        this.spawnTimer = this.spawnInterval * (type === 'boss' ? 1.6 : 1);
      }
    }

    // active enemies
    let aliveCount = 0;
    for (const e of this.enemies) {
      aliveCount++;
      this._updateEnemy(e, dt, time, player);
    }

    // separation (active enemies push each other apart slightly)
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const min = a.radius + b.radius + 0.25;
        const d2 = dx * dx + dz * dz;
        if (d2 > 0.0001 && d2 < min * min) {
          const d = Math.sqrt(d2);
          const push = (min - d) * 0.5;
          const wa = a.type === 'boss' ? 0.15 : 1, wb = b.type === 'boss' ? 0.15 : 1;
          a.pos.x -= (dx / d) * push * wa; a.pos.z -= (dz / d) * push * wa;
          b.pos.x += (dx / d) * push * wb; b.pos.z += (dz / d) * push * wb;
        }
      }
    }

    // dying animation
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i];
      d.stateT += dt;
      const t = d.stateT;
      // fall backwards, slight bounce, then fade and sink
      const fall = Math.min(1, t / 0.42);
      d.rig.root.rotation.x = -fall * fall * 1.42;
      d.rig.root.position.y = terrainHeight(d.pos.x, d.pos.z) + Math.sin(Math.min(1, t / 0.55) * Math.PI) * 0.25 * (d.type === 'boss' ? 2.2 : 1);
      if (t > 0.9) {
        const k = clamp((t - 0.9) / 1.1, 0, 1);
        d.rig.setOpacity(1 - k);
        d.rig.root.position.y -= k * 0.35;
      }
      if (t > 2.0) {
        this.group.remove(d.rig.root);
        this.dying.splice(i, 1);
      }
    }

    this._updateProjectiles(dt, player);

    // wave clear detection
    if (this.waveActive && this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.waveDelay += dt;
      if (this.waveDelay > 1.25) {
        this.waveActive = false;
        game.onWaveCleared(this.waveIndex);
      }
    }
  }

  _updateEnemy(e, dt, time, player) {
    const rig = e.rig;
    const cfg = e.cfg;
    const diff = DIFFICULTY[this.game.settings.difficulty] || DIFFICULTY.soldier;

    if (e.state === 'spawn') {
      e.stateT += dt;
      const k = clamp(e.stateT / 0.85, 0, 1);
      const bounce = 1 + 0.18 * Math.sin(k * Math.PI) * (1 - k);
      rig.model.scale.setScalar(Math.max(0.01, k * bounce));
      rig.root.position.y = terrainHeight(e.pos.x, e.pos.z);
      rig.update(dt, { speed: 0, grounded: true, aiming: true });
      if (k >= 1) {
        e.state = 'active';
        e.stateT = 0;
        rig.model.scale.setScalar(1);
      }
      return;
    }

    if (e.hitFlash > 0) {
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      const s = Math.sin(clamp(e.hitFlash / 0.55, 0, 1) * Math.PI);
      // emissive pop + slight squash
      applyHitFlash(rig, 0xffffff, s * 1.2);
      rig.model.scale.set(1 + s * 0.045, 1 - s * 0.035, 1 + s * 0.045);
      if (e.hitFlash === 0) {
        applyHitFlash(rig, 0x000000, 0);
        rig.model.scale.setScalar(1);
      }
    }
    if (e.flinchT > 0) e.flinchT -= dt;

    // ---- perception
    const eye = _v1.set(e.pos.x, e.pos.y + 1.45 * cfg.scale, e.pos.z);
    const pChest = _v2.set(player.pos.x, player.pos.y + 1.15, player.pos.z);
    const dx = player.pos.x - e.pos.x, dz = player.pos.z - e.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const toPlayerYaw = Math.atan2(-dx, -dz);
    let sees = false;
    if (player.alive) {
      e.losCheck = (e.losCheck || 0) - dt;
      if (e.losCheck <= 0) {
        e.losCheck = 0.18 + Math.random() * 0.1;
        e.seesPlayer = this.world.hasLineOfSight(eye, pChest);
      }
      sees = e.seesPlayer;
    }

    // ---- desired movement
    let moveX = 0, moveZ = 0;
    const dirX = dx / dist, dirZ = dz / dist;
    const speed = cfg.speed * (this.game.settings.difficulty === 'elite' ? 1.08 : 1);
    e.aimBlend = damp(e.aimBlend, sees && dist < cfg.attackRange + 4 ? 1 : 0, 8, dt);
    e.animSpeed = 0;

    if (player.alive && e.type !== 'boss') {
      if (!sees || dist > cfg.prefMax) {
        // advance, with slight tangential drift so squads don't stack in a line
        const drift = Math.sin(time * 0.7 + e.id * 1.9) * 0.28;
        const ax = dirX + -dirZ * drift, az = dirZ + dirX * drift;
        const al = Math.hypot(ax, az) || 1;
        moveX = (ax / al) * speed; moveZ = (az / al) * speed;
      } else if (dist < cfg.prefMin) {
        moveX = -dirX * speed * 0.85 + -dirZ * e.strafeDir * speed * 0.35;
        moveZ = -dirZ * speed * 0.85 + dirX * e.strafeDir * speed * 0.35;
      } else {
        // strafe around the player
        e.strafeTimer -= dt;
        if (e.strafeTimer <= 0) {
          e.strafeTimer = rand(1.1, 2.8);
          if (Math.random() < 0.55) e.strafeDir *= -1;
        }
        moveX = -dirZ * e.strafeDir * speed * 0.72 * cfg.strafe + dirX * Math.sin(time * 0.5 + e.id) * speed * 0.12;
        moveZ = dirX * e.strafeDir * speed * 0.72 * cfg.strafe + dirZ * Math.sin(time * 0.5 + e.id) * speed * 0.12;
      }
    } else if (player.alive && e.type === 'boss') {
      // boss relentlessly advances to mid range then strafes slowly
      if (!sees || dist > cfg.prefMax) {
        moveX = dirX * speed; moveZ = dirZ * speed;
      } else if (dist < cfg.prefMin) {
        moveX = -dirX * speed * 0.6 + -dirZ * e.strafeDir * speed * 0.5;
        moveZ = -dirZ * speed * 0.6 + dirX * e.strafeDir * speed * 0.5;
      } else {
        e.strafeTimer -= dt;
        if (e.strafeTimer <= 0) { e.strafeTimer = rand(2, 3.4); e.strafeDir *= Math.random() < 0.6 ? -1 : 1; }
        moveX = -dirZ * e.strafeDir * speed * 0.55;
        moveZ = dirX * e.strafeDir * speed * 0.55;
      }
    }

    // detour when stuck
    if (e.detourTimer > 0) {
      e.detourTimer -= dt;
      const dl = Math.hypot(moveX, moveZ) || 1;
      const nx = moveX / dl, nz = moveZ / dl;
      const tx = -nz * e.detourDir, tz = nx * e.detourDir;
      moveX = (nx * 0.45 + tx * 1.0) * dl;
      moveZ = (nz * 0.45 + tz * 1.0) * dl;
    }

    if (moveX !== 0 || moveZ !== 0) {
      const ox = e.pos.x, oz = e.pos.z;
      // keep a little personal space from the player
      this.world.resolveMovement(e.pos, moveX * dt, moveZ * dt, e.radius, e.pos.y);
      const moved = Math.hypot(e.pos.x - ox, e.pos.z - oz);
      const wanted = Math.hypot(moveX, moveZ) * dt;
      e.animSpeed = moved / Math.max(dt, 0.0001);
      e.pos.y = terrainHeight(e.pos.x, e.pos.z);
      if (wanted > 0.004 && moved < wanted * 0.45 && e.detourTimer <= 0) {
        e.detourTimer = rand(0.6, 1.1);
        e.detourDir = Math.random() < 0.5 ? -1 : 1;
        e.strafeDir = e.detourDir;
      }
    }

    // keep enemies out of the player's collider
    if (dist < e.radius + 0.55 && player.alive) {
      const push = (e.radius + 0.55 - dist);
      e.pos.x -= dirX * push; e.pos.z -= dirZ * push;
    }

    // ---- facing
    const faceYaw = sees || dist < 12 ? toPlayerYaw : Math.atan2(-moveX, -moveZ);
    if (moveX !== 0 || moveZ !== 0 || sees || dist < 20) {
      e.yaw = dampAngle(e.yaw, faceYaw, e.type === 'heavy' || e.type === 'boss' ? 5.5 : 8, dt);
    }
    rig.root.rotation.y = e.yaw;

    // ---- attack logic
    e.fireCooldown -= dt;
    if (player.alive && sees && dist <= cfg.attackRange && e.fireCooldown <= 0 && e.burstLeft <= 0) {
      e.burstLeft = cfg.burst;
      e.burstTimer = 0;
      // slight aim settle delay
      e.fireCooldown = rand(cfg.fireInterval[0], cfg.fireInterval[1]) * diff.fireRate + cfg.burst * cfg.burstDelay;
    }
    if (e.burstLeft > 0) {
      e.burstTimer -= dt;
      if (e.burstTimer <= 0) {
        this._fire(e, player, diff);
        e.burstLeft--;
        e.burstTimer = cfg.burstDelay;
      }
    }

    // boss radial nova
    if (e.type === 'boss' && player.alive) {
      e.specialTimer -= dt;
      if (e.specialTimer <= 0 && dist < 21) {
        e.specialTimer = rand(7.5, 9.5);
        this._bossNova(e, diff);
      }
    }

    // ---- animation
    if (e.fireAnim > 0) e.fireAnim -= dt;
    rig.update(dt, {
      speed: e.animSpeed,
      aiming: e.aimBlend > 0.45,
      grounded: true,
      pitch: clamp((e.pos.y + 1.45 * cfg.scale - (player.pos.y + 1.2)) / Math.max(dist, 1) * 0.9, -0.6, 0.6),
      reloading: false,
      fireImpulse: e.fireAnim > 0.22 ? 0.5 : 0,
      hitImpulse: 0,
    });
  }

  _muzzle(e, out) {
    e.rig.root.updateWorldMatrix(true, true);
    e.rig.getMuzzleWorld(out);
    // muzzle can dip below/near geometry; lift a touch
    return out;
  }

  _fire(e, player, diff) {
    const cfg = e.cfg;
    const origin = this._muzzle(e, _v3);
    const target = _v1.set(player.pos.x, player.pos.y + 1.15, player.pos.z);
    // aim at player with inaccuracy
    const dir = _v2.subVectors(target, origin);
    const dist = dir.length();
    dir.divideScalar(dist || 1);
    const spread = cfg.spread * (player.speed > 3 ? 1.35 : 1);
    dir.x += rand(-spread, spread);
    dir.y += rand(-spread, spread) * 0.7;
    dir.z += rand(-spread, spread);
    dir.normalize();
    e.fireAnim = 0.45;
    if (cfg.hitscan) {
      this.game.audio.enemyShoot(e.type);
      // world hit first
      const wh = this.world.raycast(origin, dir, cfg.attackRange + 8, { skipBarrels: true });
      const maxT = wh.hit ? wh.t : cfg.attackRange + 8;
      // player hit test (capsule-ish: test spheres at chest and feet+0.6)
      let hitPlayer = false;
      const p0 = _v1.set(player.pos.x, player.pos.y + 1.25, player.pos.z);
      const t0 = raySphere(origin, dir, p0, 0.46);
      if (t0 > 0 && t0 < maxT) hitPlayer = true;
      const p1 = _v1.set(player.pos.x, player.pos.y + 0.65, player.pos.z);
      const t1 = raySphere(origin, dir, p1, 0.42);
      if (t1 > 0 && t1 < maxT) hitPlayer = true;
      const p2 = _v1.set(player.pos.x, player.pos.y + 1.72, player.pos.z);
      const t2 = raySphere(origin, dir, p2, 0.28);
      if (t2 > 0 && t2 < maxT) hitPlayer = true;
      if (hitPlayer) {
        this.game.damagePlayer(cfg.damage * diff.enemyDamage, e.pos, 'bullet');
        const end = _v1.copy(origin).addScaledVector(dir, Math.min(maxT, t0 > 0 ? t0 : t1 > 0 ? t1 : maxT));
        this.fx.spawnTracer(origin, end, e.type === 'trooper' ? 0xc79aff : 0xffa25a, 0.022, 0.07);
      } else if (wh.hit) {
        this.fx.spawnTracer(origin, wh.point, e.type === 'trooper' ? 0xc79aff : 0xffa25a, 0.022, 0.07);
        this.fx.impact(wh.point, wh.normal, wh.type === 'ground' ? 'dirt' : 'world');
        // enemy fire can set off barrels
        if (wh.type === 'barrel' && Math.random() < 0.3) this.game.damageBarrel(wh.collider, 0, wh.point);
      } else {
        const end = _v1.copy(origin).addScaledVector(dir, cfg.attackRange + 4);
        this.fx.spawnTracer(origin, end, e.type === 'trooper' ? 0xc79aff : 0xffa25a, 0.022, 0.07);
      }
      this.fx.spark(origin.x, origin.y, origin.z, { count: 3, speed: 2 });
    } else {
      this.game.audio.plasma();
      const targetPos = _v1.set(player.pos.x, player.pos.y + 1.05, player.pos.z);
      const pdir = _v2.subVectors(targetPos, origin).normalize();
      const sp = cfg.spread * 0.6;
      pdir.x += rand(-sp, sp); pdir.y += rand(-sp * 0.5, sp * 0.5) + 0.015; pdir.z += rand(-sp, sp);
      pdir.normalize();
      this.spawnProjectile(origin, pdir, {
        speed: cfg.projectileSpeed, damage: cfg.damage * diff.enemyDamage, splash: 2.4 + (cfg.splash || 0.4) * 3.2,
        color: e.type === 'boss' ? 'boss' : 'heavy', owner: e,
      });
    }
  }

  _bossNova(e, diff) {
    const p = e.pos;
    const origin = _v3.set(p.x, p.y + 1.25, p.z);
    const n = 12;
    this.game.audio.bossRoar();
    this.game.audio.explosion(0.8);
    this.fx.spawnRing(_v1.set(p.x, p.y + 0.15, p.z), { color: 0xe070ff, r0: 0.5, r1: 12, life: 0.7, opacity: 0.9 });
    this.fx.spawnRing(_v1.set(p.x, p.y + 0.25, p.z), { color: 0xffffff, r0: 0.2, r1: 7, life: 0.45, opacity: 0.6 });
    e.fireAnim = 0.8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random() * 0.15;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      this.spawnProjectile(origin, dir, {
        speed: 8.6, damage: 11 * diff.enemyDamage, splash: 1.1, color: 'boss', owner: e, flat: true, life: 2.8,
      });
    }
  }

  // ------------------------------------------------------------------ projectiles
  spawnProjectile(origin, dir, opts = {}) {
    const kind = opts.color === 'boss' ? 'boss' : 'heavy';
    const mesh = new THREE.Mesh(this.projGeo, this.projMats[kind]);
    mesh.position.copy(origin);
    const glow = new THREE.Sprite(this.projGlowMat.clone());
    glow.material.color.setHex(kind === 'boss' ? 0xe07aff : 0xffa23d);
    glow.scale.setScalar(kind === 'boss' ? 0.95 : 0.8);
    mesh.add(glow);
    this.scene.add(mesh);
    const p = {
      mesh, glow, kind,
      pos: mesh.position,
      vel: dir.clone().multiplyScalar(opts.speed || 16),
      life: opts.life ?? 6, maxLife: opts.life ?? 6,
      radius: kind === 'boss' ? 0.26 : 0.22,
      damage: opts.damage || 18, splash: opts.splash || 2.6,
      owner: opts.owner || null,
      flat: !!opts.flat,
      dead: false,
      trailT: 0,
    };
    this.projectiles.push(p);
    return p;
  }

  _releaseProjectile(p) {
    this.scene.remove(p.mesh);
    if (p.glow && p.glow.material) p.glow.material.dispose();
  }

  _updateProjectiles(dt, player) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this._explodeProjectile(p, player, false);
        this.projectiles.splice(i, 1);
        this._releaseProjectile(p);
        continue;
      }
      const stepX = p.vel.x * dt, stepY = p.vel.y * dt, stepZ = p.vel.z * dt;
      p.pos.x += stepX; p.pos.y += stepY; p.pos.z += stepZ;
      if (!p.flat) p.pos.y += Math.sin(p.life * 12) * 0.0; // straight flight, easy to read
      p.mesh.rotation.y += dt * 8;
      // pulsing glow
      const pulse = 0.82 + 0.18 * Math.sin(p.life * 26);
      p.glow.scale.setScalar((p.kind === 'boss' ? 0.95 : 0.8) * pulse);
      // trail sparks
      p.trailT -= dt;
      if (p.trailT <= 0) {
        p.trailT = 0.035;
        this.fx.spark(p.pos.x, p.pos.y, p.pos.z, {
          count: 1, speed: 0.4, size: 0.5, life: 0.25,
          color: p.kind === 'boss' ? [0.88, 0.45, 1] : [1, 0.62, 0.22], colorEnd: [0.6, 0.2, 0.1],
        });
      }
      // player hit
      let hit = false, direct = false;
      if (player.alive) {
        const dx = p.pos.x - player.pos.x, dz = p.pos.z - player.pos.z;
        const horiz = Math.hypot(dx, dz);
        const dy = p.pos.y - player.pos.y;
        if (horiz < p.radius + 0.5 && dy > 0.15 && dy < 1.85) {
          hit = true; direct = true;
        }
      }
      // ground / world hit
      if (!hit) {
        const gh = terrainHeight(p.pos.x, p.pos.z);
        if (p.pos.y <= gh + 0.12) { hit = true; p.pos.y = gh + 0.12; }
      }
      if (!hit) {
        // cheap point obstacle test: solids whose AABB contains the point
        for (const b of this.world.boxes) {
          if (!b.alive) continue;
          if (p.pos.x > b.minX - p.radius && p.pos.x < b.maxX + p.radius && p.pos.z > b.minZ - p.radius && p.pos.z < b.maxZ + p.radius && p.pos.y > b.minY && p.pos.y < b.maxY) {
            hit = true; break;
          }
        }
        if (!hit) {
          for (const c of this.world.circles) {
            if (!c.alive || c.tag === 'barrel') continue;
            const dx = p.pos.x - c.x, dz = p.pos.z - c.z;
            if (dx * dx + dz * dz < (c.r + p.radius) ** 2 && p.pos.y > c.minY && p.pos.y < c.maxY) { hit = true; break; }
          }
        }
      }
      if (hit) {
        this._explodeProjectile(p, player, direct);
        this.projectiles.splice(i, 1);
        this._releaseProjectile(p);
      }
    }
  }

  _explodeProjectile(p, player, direct) {
    p.dead = true;
    const pos = _v1.copy(p.pos);
    this.fx.explosion(pos, p.splash, p.kind === 'boss' ? 0xd978ff : 0xffa23d);
    this.game.audio.explosion(p.kind === 'boss' ? 0.85 : 0.7);
    const d = pos.distanceTo(_v2.set(player.pos.x, player.pos.y + 1.0, player.pos.z));
    this.game.shake(clamp(0.45 - d * 0.08, 0.08, 0.4));
    if (direct) {
      this.game.damagePlayer(p.damage, pos, 'plasma');
    } else if (d < p.splash) {
      const mult = 1 - (d / p.splash) * 0.65;
      this.game.damagePlayer(p.damage * mult, pos, 'splash');
    }
    // chain-detonate nearby barrels
    for (const b of this.world.barrels) {
      if (!b.alive) continue;
      if (Math.hypot(b.x - pos.x, b.z - pos.z) < p.splash * 0.75) this.game.damageBarrel(b, 999, _v3.set(b.x, 0.8, b.z));
    }
  }
}
