import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLAY_RADIUS } from './config.js';
import { rayAABB, rayCylinder, circleBoxOverlap, clamp } from './utils.js';
import {
  terrainHeight, terrainNormal, createTerrain, createWater, createSky, createClouds,
  createFloatingIslands, makeDropship, mulberry32,
} from './world/terrain.js';
import {
  createLandingPad, createZeroCore, createHQ, createBarracks, createWarehouse,
  createWatchtower, createContainer, createSilo, createCommsTower,
} from './world/buildings.js';
import {
  createCrateStack, createSandbags, createBarrier, createBarrel, createLampPost,
  createFlag, createSitrepBoard, createTableCluster, createGenerator,
} from './world/props.js';
import { createNature } from './world/nature.js';

export { terrainHeight, terrainNormal } from './world/terrain.js';

// ---------------------------------------------------------------------------
// World: owns the island, lighting, props, colliders, hitscan raycasts and
// circle-vs-world movement resolution.
// ---------------------------------------------------------------------------
export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.group.name = 'world-static';
    scene.add(this.group);

    this.colliders = [];
    this.boxes = [];
    this.circles = [];
    this.barrels = [];
    this.flags = [];
    this.playerSpawn = new THREE.Vector3(0, 0, 14.05);
    this.enemySpawns = [];

    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpN = new THREE.Vector3();

    this._setupMaterials();
    this._setupLights();
    this._buildScenery();
    this._buildLayout();
    this._buildExtras();
    this.nature = createNature(this);
    this._buildSpawnPoints();
    this._bakeStatic();
  }

  // Collapse the hundreds of static scenery meshes into a handful of merged
  // meshes (one per material / shadow / attribute signature) to keep draw
  // calls low on tablets. Animated nodes are excluded and stay live objects.
  _bakeStatic() {
    const group = this.group;
    group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const dyn = new Set();
    const mark = (o) => { if (o && o.traverse) o.traverse((n) => dyn.add(n)); };
    mark(this.core?.group);
    mark(this.hq?.radar);
    mark(this.tower?.lightPivot);
    for (const l of this.landingPad?.lights || []) mark(l);
    for (const f of this.flags) mark(f.mesh);
    for (const b of this.barrels) { mark(b.group); mark(b.beacon); }

    const buckets = new Map();
    group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material)) return;
      if (dyn.has(o) || !o.material) return;
      const geo = o.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) return;
      if (geo.morphAttributes && Object.keys(geo.morphAttributes).length) return;
      const map = o.material.map ? 'm' : 'n';
      const key = [o.material.uuid, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0, o.renderOrder || 0, map, geo.index ? 'i' : 'n', Object.keys(geo.attributes).sort().join(',')].join('|');
      let b = buckets.get(key);
      if (!b) { b = { material: o.material, cast: o.castShadow, recv: o.receiveShadow, ro: o.renderOrder, list: [] }; buckets.set(key, b); }
      b.list.push(o);
    });

    let removed = 0, added = 0;
    const tmp = new THREE.Matrix4();
    for (const b of buckets.values()) {
      if (b.list.length < 2) continue;
      const geos = [];
      for (const o of b.list) {
        let g2;
        try { g2 = o.geometry.clone(); } catch { continue; }
        tmp.multiplyMatrices(inv, o.matrixWorld);
        g2.applyMatrix4(tmp);
        // strip stray attributes so merges with the same signature never fail
        geos.push(g2);
      }
      if (geos.length < 2) { for (const g2 of geos) g2.dispose(); continue; }
      let merged = null;
      try { merged = mergeGeometries(geos, false); } catch { merged = null; }
      for (const g2 of geos) g2.dispose();
      if (!merged) continue;
      const m = new THREE.Mesh(merged, b.material);
      m.castShadow = b.cast;
      m.receiveShadow = b.recv;
      m.renderOrder = b.ro;
      m.name = 'baked-static';
      group.add(m);
      for (const o of b.list) { if (o.parent) o.parent.remove(o); removed++; }
      added++;
    }
    this.bakeStats = { removed, added, buckets: buckets.size };
  }

  // -------------------------------------------------------------- materials
  _setupMaterials() {
    const M = (color, roughness = 0.8, metalness = 0.05, extra = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
    const glow = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
    this.mats = {
      concrete: M(0xb9b4a7, 0.95, 0),
      concreteDark: M(0x56616e, 0.9, 0.05),
      concreteLight: M(0xd8d1c1, 0.9, 0),
      cream: M(0xf0e7d3, 0.82, 0.03),
      teal: M(0x167d8e, 0.62, 0.12),
      tealDark: M(0x114f62, 0.66, 0.12),
      roofTeal: M(0x1a6c82, 0.58, 0.18),
      orange: M(0xff8a2e, 0.55, 0.1),
      orangeDark: M(0xc65f1d, 0.6, 0.1),
      accent: M(0xffa63d, 0.52, 0.15),
      yellow: M(0xf2c13e, 0.55, 0.1),
      red: M(0xd8493e, 0.58, 0.1),
      redDark: M(0x9b2d2b, 0.62, 0.1),
      blueGrey: M(0x3a526c, 0.55, 0.2),
      blue: M(0x2879a8, 0.55, 0.15),
      dark: M(0x1f2935, 0.72, 0.25),
      metal: M(0x8ea0b2, 0.4, 0.58),
      metalDark: M(0x4c5a68, 0.48, 0.5),
      glass: M(0x5bd6ff, 0.14, 0.3, { emissive: 0x1b8fd0, emissiveIntensity: 0.95 }),
      glassWarm: M(0xffdf98, 0.16, 0.2, { emissive: 0xffa63a, emissiveIntensity: 0.95 }),
      glow: glow(0x66f2ff),
      glowOrange: glow(0xffb03d),
      glowWarm: glow(0xffe3a6),
      glowRed: glow(0xff4d4d),
      wood: M(0xb3854f, 0.88, 0.02),
      woodDark: M(0x6b4a30, 0.9, 0.02),
      crateWood: M(0xb98a56, 0.86, 0.03),
      crateWoodDark: M(0x7b5838, 0.88, 0.03),
      crateTeal: M(0x1b7c88, 0.6, 0.15),
      crateOrange: M(0xf18b32, 0.56, 0.12),
      crateDark: M(0x3a4654, 0.62, 0.25),
      sand: M(0xd8c398, 0.95, 0),
      sandDark: M(0xbca279, 0.95, 0),
      sandLight: M(0xead9b1, 0.95, 0),
      barrelRed: M(0xd64336, 0.42, 0.38),
      barrelRedDark: M(0xa12a24, 0.5, 0.32),
      dishMat: M(0xece4d2, 0.6, 0.25, { side: THREE.DoubleSide }),
    };
  }

  // -------------------------------------------------------------- lighting
  _setupLights() {
    const scene = this.scene;
    const hemi = new THREE.HemisphereLight(0xd4f0ff, 0x69754a, 1.25);
    scene.add(hemi);
    this.hemi = hemi;

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.55);
    sun.position.set(-38, 52, 32);
    sun.target.position.set(0, 0, -4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -44;
    sun.shadow.camera.right = 44;
    sun.shadow.camera.top = 44;
    sun.shadow.camera.bottom = -44;
    sun.shadow.camera.near = 8;
    sun.shadow.camera.far = 130;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.045;
    scene.add(sun, sun.target);
    this.sun = sun;

    const fill = new THREE.DirectionalLight(0x9fd4ff, 0.6);
    fill.position.set(30, 22, -28);
    scene.add(fill);
    this.fill = fill;
    scene.add(new THREE.AmbientLight(0xffffff, 0.12));
  }

  setShadowQuality(q) {
    const size = q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;
    if (this.sun.shadow.mapSize.x === size) return;
    this.sun.shadow.mapSize.set(size, size);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
  }

  _buildScenery() {
    const sky = createSky(this.scene);
    this.sky = sky.sky;
    this.sunDir = sky.sunDir;
    this.scene.fog = new THREE.Fog(0xbfe7f4, 85, 245);
    this.terrain = createTerrain(this.scene);
    this.water = createWater(this.scene);
    this.clouds = createClouds(this.scene);
    this.floatingIslands = createFloatingIslands(this.scene);
    this.dropship = makeDropship();
    this.dropship.position.set(30, 21, 26);
    this.scene.add(this.dropship);
  }

  // -------------------------------------------------------------- colliders
  addBox(cx, cz, w, d, h, yBase = 0, opts = {}) {
    return this.addBoxRaw({ x: cx, z: cz, halfX: w / 2, halfZ: d / 2, minY: yBase, maxY: yBase + h, tag: opts.tag || 'solid' }, opts.addCollider !== false);
  }

  addBoxRaw(b, addCollider = true) {
    const col = {
      type: 'box',
      x: b.x, z: b.z,
      minX: b.x - b.halfX, maxX: b.x + b.halfX,
      minZ: b.z - b.halfZ, maxZ: b.z + b.halfZ,
      minY: b.minY ?? 0, maxY: b.maxY ?? 3,
      tag: b.tag || 'solid',
      alive: true,
    };
    if (addCollider) {
      this.colliders.push(col);
      this.boxes.push(col);
    }
    return col;
  }

  addCircle(x, z, r, h, yBase = 0, opts = {}) {
    const col = { ...opts, type: 'circle', x, z, r, minY: yBase, maxY: yBase + h, alive: true, tag: opts.tag || 'solid' };
    this.colliders.push(col);
    this.circles.push(col);
    return col;
  }

  heightAt(x, z) {
    return terrainHeight(x, z);
  }

  isFree(x, z, radius = 0.6) {
    for (const b of this.boxes) {
      if (!b.alive) continue;
      if (circleBoxOverlap(x, z, radius, b)) return false;
    }
    for (const c of this.circles) {
      if (!c.alive) continue;
      const rr = radius + c.r;
      if ((x - c.x) ** 2 + (z - c.z) ** 2 < rr * rr) return false;
    }
    return true;
  }

  // -------------------------------------------------------------- layout
  _buildLayout() {
    this.landingPad = createLandingPad(this);
    this.core = createZeroCore(this);
    this.hq = createHQ(this);
    this.barracks = createBarracks(this);
    this.warehouse = createWarehouse(this);
    this.tower = createWatchtower(this);

    // shipping containers
    createContainer(this, -10.9, 6.6, Math.PI / 2, 'teal', { label: 'ZERO LOGISTICS', code: 'ZR-4471' });
    createContainer(this, -10.9, 6.6, Math.PI / 2, 'orange', { yBase: 2.64, label: 'SUPPLY DROP', code: 'SD-2290' });
    createContainer(this, 10.0, -18.4, 0, 'orange', { label: 'FIELD SUPPLY', code: 'SD-2290' });
    createContainer(this, 22.8, 13.4, 0, 'blue', { label: 'ZERO LOGISTICS', code: 'ZR-5512' });

    // fuel silos & comms relay
    createSilo(this, 25.3, 0.2, { color: 'teal' });
    createSilo(this, 25.1, 4.9, { color: 'cream' });
    createCommsTower(this);

    // cover: crates
    this.crateDefs = [
      [4.6, 8.4, { rot: 0.08, style: 'military', top: 'orange' }],
      [-5.3, 8.8, { rot: -0.12, style: 'wood' }],
      [6.9, -2.2, { rot: 0.14, style: 'wood', top: 'turn', }],
      [-7.1, -1.8, { rot: -0.08, style: 'military' }],
      [8.4, -12.7, { rot: 0.2, style: 'orange', top: 'turn' }],
      [-8.1, -11.8, { rot: -0.18, style: 'wood', top: 'military' }],
      [18.4, -15.2, { rot: 0.3, style: 'military', top: 'turn' }],
      [19.4, 16.2, { rot: -0.3, style: 'wood', top: 'orange' }],
      [-19.4, 15.3, { rot: 0.22, style: 'wood', top: 'turn' }],
      [9.6, 0.4, { rot: 0.1, style: 'wood' }],
      [-15.6, 3.7, { rot: -0.2, style: 'orange', top: 'military' }],
      [-2.9, 21.9, { rot: 0.35, style: 'military' }],
    ];
    for (const [x, z, opts] of this.crateDefs) createCrateStack(this, x, z, opts);

    // sandbag fighting positions
    this.sandbagDefs = [
      [5.5, 5.1, 0.25, 6, 3, true],
      [-6.1, 3.3, -0.35, 5, 3, true],
      [6.9, -7.7, 1.32, 6, 3, false],
      [-7.5, -8.3, -1.2, 5, 3, true],
      [3.0, 17.1, 0.12, 5, 2, true],
      [15.3, 0.3, 0.08, 6, 3, true],
      [-15.4, 10.2, 1.2, 5, 3, false],
    ];
    for (const [x, z, rot, count, layers, barricade] of this.sandbagDefs) createSandbags(this, x, z, { rot, count, layers, barricade });

    // concrete barriers
    this.barrierDefs = [
      [3.85, 10.2, 0.06, '#ff9b2e'], [-3.95, 10.2, -0.08, '#62efff'],
      [11.2, 5.8, 1.25, '#ff9b2e'], [-11.7, -1.0, 1.4, '#62efff'],
      [2.1, -9.6, -0.05, '#ff9b2e'],
    ];
    for (const [x, z, rot, color] of this.barrierDefs) createBarrier(this, x, z, rot, { color });

    // explosive fuel barrels
    const barrelDefs = [
      [-3.9, 6.2], [4.9, 1.2], [-7.2, -5.7], [8.8, 6.5], [3.2, -10.6],
      [-10.4, -10.3], [15.0, 3.4], [11.8, -13.9], [19.6, -12.5], [-11.2, 12.4],
    ];
    for (const [x, z] of barrelDefs) {
      if (this.isFree(x, z, 0.75)) createBarrel(this, x, z);
    }

    // lamp posts
    this.lampDefs = [
      [7.7, 10.4, Math.PI], [-7.7, 10.4, 0], [7.9, 2.1, Math.PI], [-7.9, 2.1, 0],
      [7.9, -7.0, Math.PI], [-7.9, -7.0, 0], [11.6, 13.9, 2.4], [-11.8, 14.0, 0.7],
    ];
    for (const [x, z, rot] of this.lampDefs) if (this.isFree(x, z, 0.3)) createLampPost(this, x, z, rot);

    // flags
    this.flagDefs = [
      [-7.0, 15.0, -0.18, '#137f92', 'Z'], [7.0, 15.0, 0.18, '#137f92', 'Z'],
      [-7.5, -12.1, -0.5, '#ff8a2e', '0'], [7.5, -12.1, 0.5, '#137f92', 'Z'],
      [11.5, -11.0, 0.8, '#3c5d9e', 'V'],
    ];
    for (const [x, z, rot, color, text] of this.flagDefs) {
      if (this.isFree(x, z, 0.45)) createFlag(this, x, z, { rot, color, text, accent: color === '#ff8a2e' ? '#f4eddc' : '#ff9a32' });
    }

    // sitrep board, field table & generator
    createSitrepBoard(this, 6.6, 12.9, -0.95);
    if (this.isFree(10.9, 14.6, 1.6)) createTableCluster(this, 10.9, 14.6, 0.65);
    if (this.isFree(-14.8, -10.4, 1.3)) createGenerator(this, -14.8, -10.4, 0.45);
    if (this.isFree(-4.8, -11.6, 1.3)) createGenerator(this, -4.8, -11.6, 0.05);
  }

  _buildExtras() {
    // core & padd lights used by update()
    this._coreBaseY = 2.85;
    this._padLights = this.landingPad.lights;
  }

  _buildSpawnPoints() {
    const desired = [
      [0, 39], [24, 31], [-24, 31], [40, 1], [-40, -1], [29, -27], [-29, -27], [0, -40],
    ];
    const rng = mulberry32(77);
    for (const [dx, dz] of desired) {
      let placed = false;
      for (let ring = 0; ring < 12 && !placed; ring++) {
        for (let k = 0; k < 8 && !placed; k++) {
          const a = rng() * Math.PI * 2;
          const x = dx + Math.cos(a) * ring * 1.15;
          const z = dz + Math.sin(a) * ring * 1.15;
          const r = Math.hypot(x, z);
          if (r > 43.2 || r < 33) continue;
          if (!this.isFree(x, z, 1.1)) continue;
          this.enemySpawns.push(new THREE.Vector3(x, terrainHeight(x, z), z));
          placed = true;
        }
      }
      if (!placed) this.enemySpawns.push(new THREE.Vector3(dx, terrainHeight(dx, dz), dz));
    }
  }

  // -------------------------------------------------------------- movement
  resolveMovement(pos, dx, dz, radius, feetY = 0) {
    pos.x += dx;
    pos.z += dz;
    let collided = false;
    for (let iter = 0; iter < 2; iter++) {
      for (const b of this.boxes) {
        if (!b.alive || b.maxY <= feetY + 0.12 || b.minY > feetY + 1.9) continue;
        const hit = circleBoxOverlap(pos.x, pos.z, radius, b);
        if (hit) {
          pos.x += hit.nx * (hit.depth + 0.001);
          pos.z += hit.nz * (hit.depth + 0.001);
          collided = true;
        }
      }
      for (const c of this.circles) {
        if (!c.alive || c.maxY <= feetY + 0.12 || c.minY > feetY + 1.9) continue;
        const dx2 = pos.x - c.x, dz2 = pos.z - c.z;
        const rr = radius + c.r;
        const d2 = dx2 * dx2 + dz2 * dz2;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 0.0001;
          const push = rr - d + 0.001;
          pos.x += (dx2 / d) * push;
          pos.z += (dz2 / d) * push;
          collided = true;
        }
      }
    }
    const r = Math.hypot(pos.x, pos.z);
    if (r > PLAY_RADIUS) {
      pos.x = (pos.x / r) * PLAY_RADIUS;
      pos.z = (pos.z / r) * PLAY_RADIUS;
      collided = true;
    }
    return collided;
  }

  // True if a point is clear of solid obstacles (used by AI steering)
  pointBlocked(x, z, radius = 0.5, feetY = 0) {
    for (const b of this.boxes) {
      if (!b.alive || b.maxY <= feetY + 0.12) continue;
      if (circleBoxOverlap(x, z, radius, b)) return true;
    }
    for (const c of this.circles) {
      if (!c.alive || c.maxY <= feetY + 0.12) continue;
      const rr = radius + c.r;
      if ((x - c.x) ** 2 + (z - c.z) ** 2 < rr * rr) return true;
    }
    return false;
  }

  // -------------------------------------------------------------- raycasts
  /**
   * Full hitscan against all solids, destructible barrels and terrain.
   * opts.skipBarrels, opts.ignoreCollider (function), opts.maxDist
   */
  raycast(origin, dir, maxDist = 90, opts = {}) {
    let bestT = maxDist;
    let hitCol = null;
    let hitNormal = null;
    for (const b of this.boxes) {
      if (!b.alive || b.ignoreRay) continue;
      if (opts.ignoreCollider && opts.ignoreCollider(b)) continue;
      const h = rayAABB(origin, dir, b, bestT);
      if (h && h.t < bestT) {
        bestT = h.t;
        hitCol = b;
        hitNormal = h.normal;
      }
    }
    for (const c of this.circles) {
      if (!c.alive || c.ignoreRay) continue;
      if (opts.skipBarrels && c.tag === 'barrel') continue;
      if (opts.ignoreCollider && opts.ignoreCollider(c)) continue;
      const h = rayCylinder(origin, dir, c, bestT);
      if (h && h.t < bestT) {
        bestT = h.t;
        hitCol = c;
        hitNormal = h.normal;
      }
    }
    // terrain marching (analytic on flat land; 0.7m steps on hills)
    const maxGround = Math.min(maxDist, 92);
    let step = 0.6;
    let prevT = 0.25;
    for (let t = 0.25; t <= maxGround; t += step) {
      const x = origin.x + dir.x * t, y = origin.y + dir.y * t, z = origin.z + dir.z * t;
      const gy = terrainHeight(x, z);
      if (y <= gy) {
        // binary refine between prevT and t
        let lo = prevT, hi = t;
        for (let k = 0; k < 5; k++) {
          const mid = (lo + hi) / 2;
          const mx = origin.x + dir.x * mid, my = origin.y + dir.y * mid, mz = origin.z + dir.z * mid;
          if (my <= terrainHeight(mx, mz)) hi = mid; else lo = mid;
        }
        if (hi < bestT) {
          bestT = hi;
          hitCol = null;
          hitNormal = terrainNormal(origin.x + dir.x * hi, origin.z + dir.z * hi);
          hitCol = { type: 'ground', tag: 'ground', alive: true };
          hitNormal = hitNormal.clone();
        }
        break;
      }
      prevT = t;
    }
    if (!hitCol) {
      return { hit: false, t: maxDist, point: new THREE.Vector3().copy(origin).addScaledVector(dir, maxDist), normal: new THREE.Vector3(0, 1, 0), collider: null, type: 'none' };
    }
    const point = new THREE.Vector3().copy(origin).addScaledVector(dir, bestT);
    return {
      hit: true, t: bestT, point, normal: hitNormal || new THREE.Vector3(0, 1, 0), collider: hitCol,
      type: hitCol.tag === 'barrel' ? 'barrel' : hitCol.type === 'ground' ? 'ground' : 'world',
    };
  }

  /** Fast raycast used for camera clipping (boxes and thick pillars only). */
  raycastCamera(origin, dir, maxDist) {
    let bestT = maxDist;
    for (const b of this.boxes) {
      if (!b.alive || b.maxY - b.minY < 0.8) continue;
      const h = rayAABB(origin, dir, b, bestT);
      if (h && h.t < bestT) bestT = h.t;
    }
    for (const c of this.circles) {
      if (!c.alive || c.maxY - c.minY < 1.1) continue;
      if (c.tag === 'lamp' || c.tag === 'flagpole' || c.tag === 'bollard' || c.tag === 'barrel' || c.tag === 'tree') continue;
      const h = rayCylinder(origin, dir, c, bestT);
      if (h && h.t < bestT) bestT = h.t;
    }
    return bestT;
  }

  /** Line of sight check between two world points. */
  hasLineOfSight(from, to) {
    const dir = this._tmpA.subVectors(to, from);
    const dist = dir.length();
    if (dist < 0.01) return true;
    dir.divideScalar(dist);
    const hit = this.raycast(from, dir, dist - 0.15, { skipBarrels: true });
    return !hit.hit || hit.collider?.type === 'ground' && false;
  }

  destroyBarrel(collider) {
    if (!collider || collider.exploded) return;
    collider.exploded = true;
    collider.alive = false;
    if (collider.group) collider.group.visible = false;
  }

  resetBarrels() {
    for (const b of this.barrels) {
      b.alive = true;
      b.exploded = false;
      b.hp = b.maxHp;
      if (b.group) b.group.visible = true;
    }
  }

  // -------------------------------------------------------------- per-frame
  update(dt, time) {
    if (this.water) this.water.material.uniforms.uTime.value = time;

    // clouds drift slowly
    for (const c of this.clouds.clouds) {
      c.rotation.y += c.userData.orbitSpeed * dt;
      c.position.y = c.userData.baseY + Math.sin(time * 0.11 + c.userData.phase) * 1.6;
    }
    // floating islands bob
    for (const isl of this.floatingIslands) {
      isl.position.y = isl.userData.baseY + Math.sin(time * 0.18 + isl.userData.phase) * 2.2;
      isl.rotation.y += isl.userData.rotSpeed * dt;
    }
    // dropship patrol
    if (this.dropship) {
      const a = time * 0.075 + 0.6;
      const R = 39;
      this.dropship.position.set(Math.cos(a) * R, 22.5 + Math.sin(time * 0.5) * 0.8, Math.sin(a) * R - 6);
      this.dropship.rotation.y = Math.PI - a;
      this.dropship.rotation.z = Math.sin(time * 0.35) * 0.05;
      this.dropship.rotation.x = 0.04 + Math.sin(time * 0.3) * 0.025;
    }
    // zero core
    const core = this.core;
    if (core) {
      core.crystal.position.y = this._coreBaseY + Math.sin(time * 1.7) * 0.14;
      core.crystal.rotation.y = time * 0.9;
      core.ringA.rotation.z = time * 0.8;
      core.ringA.rotation.y = time * 0.55;
      core.ringB.rotation.y = -time * 0.65;
      core.ringB.rotation.x = 0.35 + Math.sin(time * 0.7) * 0.25;
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.1);
      core.coreMat.emissiveIntensity = 2.2 + pulse * 1.3;
      core.halo.scale.setScalar(1 + pulse * 0.12);
      core.halo.material.opacity = 0.26 + pulse * 0.15;
      core.beam.material.opacity = 0.09 + pulse * 0.05;
      core.light.intensity = 14 + pulse * 8;
    }
    // radar & searchlight
    if (this.hq?.radar) this.hq.radar.rotation.y = time * 0.65;
    if (this.tower?.lightPivot) {
      this.tower.lightPivot.rotation.y = Math.sin(time * 0.42) * 0.75;
      this.tower.lightPivot.rotation.x = 0.2 + Math.sin(time * 0.31) * 0.08;
    }
    // landing pad light chase
    const lights = this._padLights;
    for (let i = 0; i < lights.length; i++) {
      const s = 0.8 + 0.3 * Math.sin(time * 3.2 - i * 0.7);
      lights[i].scale.y = s;
    }
    // flags wave
    for (const f of this.flags) {
      const p = f.mesh.geometry.attributes.position;
      const base = f.base;
      for (let i = 0; i < p.count; i++) {
        const bx = base[i * 3], by = base[i * 3 + 1];
        const k = bx / f.width;
        const wave = Math.sin(time * 3.6 - bx * 2.7 + f.phase) * f.amp * k
          + Math.sin(time * 6.4 - bx * 5.2 + by * 2.0 + f.phase) * 0.055 * k;
        p.setZ(i, wave - k * k * 0.12);
      }
      p.needsUpdate = true;
      f.mesh.geometry.computeVertexNormals();
    }
    // barrel warning beacons
    for (const b of this.barrels) {
      if (b.alive && b.beacon) b.beacon.scale.y = 0.8 + 0.5 * Math.sin(time * 5 + b.x);
    }
  }
}
