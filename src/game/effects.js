import * as THREE from 'three';
import { dotTexture, smokeTexture, ringTexture, bulletHoleTexture, rand, clamp, lerp, TAU } from './utils.js';

// ---------------------------------------------------------------------------
// Pooled visual effects: sparks, smoke, tracers, shockwave rings, debris,
// bullet decals and dynamic muzzle lighting. All pools are pre-allocated so
// heavy firefights never trigger GC hitches.
// ---------------------------------------------------------------------------

class ParticlePool {
  constructor(scene, max, texture, additive) {
    this.max = max;
    this.cursor = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.colEnd = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.size1 = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.alpha0 = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.gravity = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.spin = new Float32Array(max);
    this.alive = new Uint8Array(max);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('palpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 200);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: texture },
        uScale: { value: 900 },
      },
      vertexShader: /* glsl */`
        attribute vec3 pcolor;
        attribute float psize;
        attribute float palpha;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = pcolor;
          vAlpha = palpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(240.0, psize * uScale / max(0.25, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D map;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 t = texture2D(map, gl_PointCoord);
          float a = t.a * vAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vColor * t.rgb, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 8 : 6;
    scene.add(this.points);
  }

  spawn(o) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = o.x; this.pos[i3 + 1] = o.y; this.pos[i3 + 2] = o.z;
    this.vel[i3] = o.vx || 0; this.vel[i3 + 1] = o.vy || 0; this.vel[i3 + 2] = o.vz || 0;
    const c = o.color;
    this.col[i3] = c[0]; this.col[i3 + 1] = c[1]; this.col[i3 + 2] = c[2];
    const ce = o.colorEnd || c;
    this.colEnd[i3] = ce[0]; this.colEnd[i3 + 1] = ce[1]; this.colEnd[i3 + 2] = ce[2];
    this.size0[i] = o.size0 ?? 0.1;
    this.size1[i] = o.size1 ?? this.size0[i];
    this.size[i] = this.size0[i];
    this.alpha0[i] = o.alpha ?? 1;
    this.alpha[i] = this.alpha0[i];
    this.life[i] = o.life ?? 0.5;
    this.maxLife[i] = this.life[i];
    this.gravity[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.alive[i] = 1;
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (!this.alive[i]) {
        // keep alpha zero after death once
        if (this.alpha[i] !== 0) { this.alpha[i] = 0; this.size[i] = 0; any = true; }
        continue;
      }
      any = true;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) {
        this.alive[i] = 0;
        this.alpha[i] = 0;
        this.size[i] = 0;
        continue;
      }
      const k = 1 - this.life[i] / this.maxLife[i];
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= d; this.vel[i3 + 2] *= d;
      this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.gravity[i] * dt;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = lerp(this.size0[i], this.size1[i], k);
      // quick fade in, smooth fade out
      const fadeIn = clamp(k / 0.08, 0, 1);
      const fadeOut = 1 - Math.pow(k, 2.2);
      this.alpha[i] = this.alpha0[i] * fadeIn * fadeOut;
      this.col[i3] = lerp(this.col[i3], this.colEnd[i3], Math.min(1, dt * 2.2));
      this.col[i3 + 1] = lerp(this.col[i3 + 1], this.colEnd[i3 + 1], Math.min(1, dt * 2.2));
      this.col[i3 + 2] = lerp(this.col[i3 + 2], this.colEnd[i3 + 2], Math.min(1, dt * 2.2));
    }
    if (any) {
      const g = this.points.geometry;
      g.attributes.position.needsUpdate = true;
      g.attributes.pcolor.needsUpdate = true;
      g.attributes.psize.needsUpdate = true;
      g.attributes.palpha.needsUpdate = true;
    }
  }
}

function hexToRgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

export class FXManager {
  constructor(scene) {
    this.scene = scene;
    this.sparks = new ParticlePool(scene, 520, dotTexture(), true);
    this.smoke = new ParticlePool(scene, 220, smokeTexture(), false);
    this.groundHeight = () => 0;
    this.shakeCamera = null;

    // tracers
    this.tracers = [];
    const tgeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    tgeo.translate(0, 0.5, 0); // pivot at start so scale.y = length
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(tgeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 7;
      scene.add(mesh);
      this.tracers.push({ mesh, mat, life: 0, maxLife: 0.001, width: 0.03 });
    }
    this.tracerCursor = 0;

    // shockwave rings
    this.rings = [];
    const rgeo = new THREE.RingGeometry(0.82, 1, 48);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffc66a, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(rgeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      scene.add(mesh);
      this.rings.push({ mesh, mat, life: 0, maxLife: 1, r0: 1, r1: 2 });
    }
    this.ringCursor = 0;

    // debris chunks
    this.debris = [];
    const dgeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 40; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.1 });
      const mesh = new THREE.Mesh(dgeo, mat);
      mesh.visible = false;
      mesh.castShadow = false;
      scene.add(mesh);
      this.debris.push({ mesh, mat, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, life: 0, max: 1, size: 0.1, floor: 0, bounced: false });
    }
    this.debrisCursor = 0;

    // bullet decals
    this.holes = [];
    const hgeo = new THREE.PlaneGeometry(0.24, 0.24);
    const htex = bulletHoleTexture();
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: htex, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });
      const mesh = new THREE.Mesh(hgeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.holes.push({ mesh, mat, life: 0 });
    }
    this.holeCursor = 0;

    // dynamic muzzle / explosion light
    this.light = new THREE.PointLight(0xffb45c, 0, 16, 1.8);
    this.light.position.set(0, 2, 0);
    scene.add(this.light);
    this.lightTime = 0;
    this.lightMax = 1;
    this.lightPeak = 0;

    // pick-up beacon ring meshes are handled by pickups in Game

    // shared ring texture for sprites not needed here
    this._tmpColor = new THREE.Color();
  }

  setViewInfo(drawingBufferHeight, fovDeg) {
    const factor = drawingBufferHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.sparks.material.uniforms.uScale.value = factor;
    this.smoke.material.uniforms.uScale.value = factor;
  }

  // -------------------------------------------------------------- primitives
  spark(x, y, z, opts = {}) {
    const c = opts.color || [1, 0.72, 0.28];
    const ce = opts.colorEnd || [1, 0.25, 0.05];
    this.sparks.spawn({
      x, y, z, vx: opts.vx ?? 0, vy: opts.vy ?? 0, vz: opts.vz ?? 0,
      color: c, colorEnd: ce, size0: opts.size0 ?? rand(0.04, 0.1), size1: opts.size1 ?? 0,
      alpha: opts.alpha ?? 1, life: opts.life ?? rand(0.18, 0.45), gravity: opts.gravity ?? 9, drag: opts.drag ?? 1.5,
    });
  }

  sparkBurst(pos, count = 8, opts = {}) {
    const color = hexToRgb(opts.color ?? 0xffb347);
    const colorEnd = hexToRgb(opts.colorEnd ?? 0xff4b1a);
    const speed = opts.speed ?? 4.5;
    const up = opts.up ?? 0.35;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const e = (Math.random() - 0.5) * 2;
      const sp = speed * rand(0.35, 1.15);
      const ce = Math.cos(a) * Math.sqrt(Math.max(0.05, 1 - e * e)) * sp;
      this.sparks.spawn({
        x: pos.x + rand(-0.05, 0.05), y: pos.y + rand(-0.05, 0.05), z: pos.z + rand(-0.05, 0.05),
        vx: ce + (opts.vx || 0), vy: Math.sin(a) * Math.sqrt(Math.max(0.05, 1 - e * e)) * sp * 0.6 + sp * up + (opts.vy || 0), vz: e * sp + (opts.vz || 0),
        color, colorEnd, size0: rand(0.045, 0.12) * (opts.size ?? 1), size1: 0.01 * (opts.size ?? 1),
        alpha: 1, life: rand(0.16, 0.48) * (opts.life ?? 1), gravity: opts.gravity ?? 11, drag: 1.8,
      });
    }
    // hot core flash sprite particle
    if (opts.flash !== false) {
      this.sparks.spawn({
        x: pos.x, y: pos.y, z: pos.z, vx: 0, vy: 0.15, vz: 0, color: [1, 0.92, 0.72], colorEnd: [1, 0.45, 0.15],
        size0: 0.28 * (opts.size ?? 1), size1: 0.85 * (opts.size ?? 1), alpha: 0.95, life: 0.12, gravity: 0, drag: 0,
      });
    }
  }

  smokePuff(pos, count = 5, opts = {}) {
    const c = hexToRgb(opts.color ?? 0xd9dde2);
    const ce = hexToRgb(opts.colorEnd ?? 0x8a8f99);
    const spread = opts.spread ?? 0.25;
    const size = opts.size ?? 0.55;
    for (let i = 0; i < count; i++) {
      this.smoke.spawn({
        x: pos.x + rand(-spread, spread), y: pos.y + rand(-spread * 0.4, spread), z: pos.z + rand(-spread, spread),
        vx: rand(-0.7, 0.7) * (opts.speed ?? 1) + (opts.vx || 0), vy: rand(0.35, 1.1) * (opts.speed ?? 1) + (opts.vy || 0), vz: rand(-0.7, 0.7) * (opts.speed ?? 1) + (opts.vz || 0),
        color: c, colorEnd: ce, size0: size * rand(0.45, 0.7), size1: size * rand(1.6, 2.5),
        alpha: opts.alpha ?? 0.5, life: rand(0.55, 1.15) * (opts.life ?? 1), gravity: opts.gravity ?? -0.35, drag: 1.3,
      });
    }
  }

  spawnTracer(from, to, color = 0xffd36b, width = 0.028, life = 0.085) {
    const tr = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    _v1.subVectors(to, from);
    const len = _v1.length();
    if (len < 0.1) return;
    _v1.divideScalar(len);
    tr.mesh.position.copy(from);
    tr.mesh.quaternion.setFromUnitVectors(_up, _v1);
    tr.mesh.scale.set(width, len, width);
    tr.mat.color.setHex(color);
    tr.mat.opacity = 0.95;
    tr.mesh.visible = true;
    tr.life = life;
    tr.maxLife = life;
    tr.maxLife = life;
    tr.width = width;
  }

  spawnRing(pos, opts = {}) {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.mesh.position.copy(pos);
    if (opts.normal) r.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), opts.normal);
    else r.mesh.rotation.set(-Math.PI / 2, 0, 0);
    r.mat.color.setHex(opts.color ?? 0xffc46b);
    r.mat.opacity = opts.opacity ?? 0.9;
    r.mesh.scale.setScalar(opts.r0 ?? 0.3);
    r.mesh.visible = true;
    r.life = r.maxLife = opts.life ?? 0.4;
    r.r0 = opts.r0 ?? 0.3;
    r.r1 = opts.r1 ?? 3.0;
    r.opacity0 = opts.opacity ?? 0.9;
  }

  spawnDebris(pos, colorHex, count = 8, power = 5, size = 0.1) {
    const color = new THREE.Color(colorHex);
    const floor = this.groundHeight(pos.x, pos.z) ?? 0;
    for (let i = 0; i < count; i++) {
      const d = this.debris[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;
      const a = Math.random() * TAU;
      const sp = power * rand(0.35, 1.1);
      d.mesh.position.set(pos.x + rand(-0.15, 0.15), pos.y + rand(0.0, 0.4), pos.z + rand(-0.15, 0.15));
      d.vx = Math.cos(a) * sp; d.vy = rand(0.5, 1.1) * power; d.vz = Math.sin(a) * sp;
      d.rx = rand(-8, 8); d.ry = rand(-8, 8); d.rz = rand(-8, 8);
      d.size = size * rand(0.5, 1.3);
      d.mesh.scale.set(d.size, d.size * rand(0.5, 1), d.size * rand(0.7, 1.2));
      d.mesh.rotation.set(rand(TAU), rand(TAU), rand(TAU));
      d.mat.color.copy(color).multiplyScalar(rand(0.75, 1.15));
      d.life = d.max = rand(0.8, 1.5);
      d.floor = floor;
      d.bounced = false;
      d.mesh.visible = true;
    }
  }

  spawnBulletHole(point, normal) {
    const h = this.holes[this.holeCursor];
    this.holeCursor = (this.holeCursor + 1) % this.holes.length;
    h.mesh.position.copy(point).addScaledVector(normal, 0.015);
    _v1.copy(point).add(normal);
    h.mesh.lookAt(_v1);
    h.mesh.rotateZ(rand(TAU));
    h.mesh.scale.setScalar(rand(0.75, 1.15));
    h.mesh.visible = true;
    h.mat.opacity = 0.9;
    h.life = 18;
  }

  flashLight(pos, intensity = 5, color = 0xffb45c, duration = 0.08) {
    this.light.position.copy(pos);
    this.light.color.setHex(color);
    this.light.intensity = intensity;
    this.lightPeak = intensity;
    this.lightTime = duration;
    this.lightMax = duration;
  }

  // -------------------------------------------------------------- gameplay FX
  muzzleSmoke(pos, dir, scale = 1) {
    this.smokePuff(pos, 2, { color: 0xc7cbd1, colorEnd: 0x7d8490, size: 0.3 * scale, life: 0.65, alpha: 0.28, vx: dir.x * 1.4, vy: 0.35, vz: dir.z * 1.4 });
  }

  impact(pos, normal, kind = 'world') {
    if (kind === 'enemy') {
      this.sparkBurst(pos, 9, { color: 0xffd36b, colorEnd: 0xff5a2b, speed: 5.2, size: 0.9 });
      this.smokePuff(pos, 2, { color: 0xffb37a, colorEnd: 0x6b3c38, size: 0.28, life: 0.5, alpha: 0.32, spread: 0.08 });
    } else if (kind === 'shield') {
      this.sparkBurst(pos, 12, { color: 0x9be9ff, colorEnd: 0x2f7dff, speed: 6.5, size: 0.85 });
      this.spawnRing(pos, { color: 0x73e7ff, normal: normal || _up, r0: 0.08, r1: 0.75, life: 0.28, opacity: 0.75 });
    } else {
      this.sparkBurst(pos, 5, { color: 0xffe3a2, colorEnd: 0xff8a33, speed: 3.4, size: 0.7, flash: false });
      this.smokePuff(pos, 2, { color: 0xd8d1c2, colorEnd: 0x8d877d, size: 0.32, life: 0.6, alpha: 0.34, spread: 0.08 });
    }
    if (normal && (kind === 'world' || kind === 'shield')) this.spawnBulletHole(pos, normal);
  }

  explosion(pos, radius = 4.5, color = 0xffa53a) {
    this.flashLight(_v1.copy(pos).setY(pos.y + 1), 28 * clamp(radius / 5.6, 0.35, 1.05), color, 0.2);
    const c = hexToRgb(color);
    const cEnd = hexToRgb(0xff3a1a);
    const k = clamp(radius / 5.6, 0.34, 1.05);
    // fireball core (scaled with blast radius so small plasma bursts do not blind the camera)
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * TAU;
      const sp = rand(2.5, 7.5) * (0.55 + k * 0.45);
      this.sparks.spawn({
        x: pos.x + rand(-0.2, 0.2), y: pos.y + rand(0.1, 0.8) * k, z: pos.z + rand(-0.2, 0.2),
        vx: Math.cos(a) * sp, vy: Math.abs(Math.sin(a)) * sp * 0.6 + rand(1, 4) * k, vz: Math.sin(a) * sp,
        color: i < 4 ? [1, 0.92, 0.74] : c, colorEnd: cEnd, size0: rand(0.45, 1.1) * k, size1: rand(0.2, 0.5) * k,
        alpha: 0.92, life: rand(0.28, 0.62), gravity: -2.5, drag: 2.4,
      });
    }
    this.sparkBurst(pos, Math.round(26 * k), { color, colorEnd: 0xff4a1a, speed: 11 * (0.6 + k * 0.4), size: 1.2 * k, gravity: 13, up: 0.45, flash: false });
    this.smokePuff(pos, 14, { color: 0x4e4d55, colorEnd: 0x1c1d24, size: 1.4 * (radius / 4), life: 1.5, alpha: 0.6, spread: 0.9, speed: 1.6, vy: 1.2 });
    this.spawnRing(new THREE.Vector3(pos.x, pos.y + 0.12, pos.z), { color, r0: 0.4 * k, r1: radius * 1.35, life: 0.55, opacity: 0.95 });
    this.spawnRing(new THREE.Vector3(pos.x, pos.y + 0.2, pos.z), { color: 0xffffff, r0: 0.2 * k, r1: radius * 0.8, life: 0.3, opacity: 0.6 });
    this.spawnDebris(pos, 0x3b3f47, 10, 8 * (0.55 + k * 0.45), 0.18 * (0.55 + k * 0.45));
    if (this.shakeCamera) this.shakeCamera(clamp(0.5 / Math.max(2, pos.distanceTo(this.playerPos || _v2.set(0, 1.6, 0))), 0, 1) * 0.8);
  }

  enemyDeath(pos, colorHex, big = false) {
    const c = hexToRgb(colorHex);
    this.sparkBurst(pos, big ? 30 : 16, { color: colorHex, colorEnd: 0xffffff, speed: big ? 9 : 6, size: big ? 1.3 : 0.95, gravity: 7, up: 0.55 });
    this.smokePuff(pos, big ? 10 : 5, { color: 0xbfc3cc, colorEnd: 0x565b68, size: big ? 1.2 : 0.7, life: 1.1, alpha: 0.45 });
    this.spawnDebris(_v1.copy(pos).setY(pos.y + 1), colorHex, big ? 16 : 8, big ? 7 : 5, big ? 0.17 : 0.11);
    this.spawnRing(_v1.copy(pos).setY(pos.y + 0.1), { color: colorHex, r0: 0.3, r1: big ? 4.5 : 2.3, life: 0.45, opacity: 0.8 });
    if (big) {
      this.spawnRing(_v1.copy(pos).setY(pos.y + 0.15), { color: 0xffffff, r0: 0.2, r1: 2.8, life: 0.28, opacity: 0.65 });
      this.flashLight(_v1.copy(pos).setY(pos.y + 1.2), 14, colorHex, 0.25);
    }
  }

  spawnDrop(pos, color = 0xff7a3d) {
    this.spawnRing(_v1.copy(pos).setY(pos.y + 0.08), { color, r0: 0.2, r1: 2.4, life: 0.65, opacity: 0.9 });
    this.spawnRing(_v1.copy(pos).setY(pos.y + 0.08), { color: 0xffffff, r0: 0.1, r1: 1.3, life: 0.4, opacity: 0.7 });
    const c = hexToRgb(color);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      this.sparks.spawn({
        x: pos.x + Math.cos(a) * 0.8, y: pos.y + 0.1, z: pos.z + Math.sin(a) * 0.8,
        vx: Math.cos(a) * 0.4, vy: rand(2.4, 4.8), vz: Math.sin(a) * 0.4, color: c, colorEnd: [1, 1, 1],
        size0: 0.16, size1: 0.02, alpha: 1, life: rand(0.35, 0.7), gravity: -3, drag: 1.2,
      });
    }
    this.smokePuff(pos, 5, { color: 0x5a5d68, colorEnd: 0x2c2e36, size: 0.8, life: 0.9, alpha: 0.4, spread: 0.6 });
  }

  pickupBurst(pos, color = 0x66f5ff) {
    this.sparkBurst(_v1.copy(pos).setY(pos.y + 0.5), 14, { color, colorEnd: 0xffffff, speed: 4, size: 0.8, gravity: 4, up: 0.6, flash: false });
    this.spawnRing(_v1.copy(pos).setY(pos.y + 0.1), { color, r0: 0.3, r1: 1.8, life: 0.4, opacity: 0.85 });
  }

  // -------------------------------------------------------------- update
  update(dt) {
    this.sparks.update(dt);
    this.smoke.update(dt);

    // tracers
    for (const tr of this.tracers) {
      if (!tr.mesh.visible) continue;
      tr.life -= dt;
      if (tr.life <= 0) { tr.mesh.visible = false; continue; }
      const k = tr.life / tr.maxLife;
      tr.mat.opacity = 0.95 * Math.pow(k, 0.6);
      tr.mesh.scale.x = tr.mesh.scale.z = tr.width * (0.45 + k * 0.7);
    }

    // rings
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.life -= dt;
      if (r.life <= 0) { r.mesh.visible = false; continue; }
      const k = 1 - r.life / r.maxLife;
      const e = 1 - Math.pow(1 - k, 3);
      r.mesh.scale.setScalar(lerp(r.r0, r.r1, e));
      r.mat.opacity = r.opacity0 * (1 - k) * (1 - k);
    }

    // debris
    for (const d of this.debris) {
      if (!d.mesh.visible) continue;
      d.life -= dt;
      if (d.life <= 0) { d.mesh.visible = false; continue; }
      d.vy -= 19 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      if (d.mesh.position.y < d.floor + d.size * 0.5) {
        d.mesh.position.y = d.floor + d.size * 0.5;
        if (!d.bounced) { d.vy = -d.vy * 0.35; d.vx *= 0.6; d.vz *= 0.6; d.bounced = true; }
        else { d.vy = 0; d.vx *= 0.8; d.vz *= 0.8; d.rx *= 0.7; d.ry *= 0.7; d.rz *= 0.7; }
      }
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.y += d.ry * dt;
      d.mesh.rotation.z += d.rz * dt;
      if (d.life < 0.3) {
        const s = d.size * clamp(d.life / 0.3, 0.01, 1);
        d.mesh.scale.setScalar(s);
      }
    }

    // decals
    for (const h of this.holes) {
      if (!h.mesh.visible) continue;
      h.life -= dt;
      if (h.life <= 0) { h.mesh.visible = false; continue; }
      if (h.life < 3) h.mat.opacity = 0.9 * (h.life / 3);
    }

    // dynamic light
    if (this.lightTime > 0) {
      this.lightTime -= dt;
      this.light.intensity = this.lightPeak * Math.max(0, this.lightTime / this.lightMax);
      if (this.lightTime <= 0) this.light.intensity = 0;
    }
  }

  reset() {
    for (const pool of [this.sparks, this.smoke]) {
      pool.alive.fill(0); pool.alpha.fill(0); pool.size.fill(0);
      pool.points.geometry.attributes.position.needsUpdate = true;
      pool.points.geometry.attributes.palpha.needsUpdate = true;
      pool.points.geometry.attributes.psize.needsUpdate = true;
    }
    for (const tr of this.tracers) { tr.mesh.visible = false; tr.life = 0; }
    for (const r of this.rings) { r.mesh.visible = false; r.life = 0; }
    for (const d of this.debris) { d.mesh.visible = false; d.life = 0; }
    for (const h of this.holes) { h.mesh.visible = false; h.life = 0; }
    this.light.intensity = 0;
    this.lightTime = 0;
  }
}
