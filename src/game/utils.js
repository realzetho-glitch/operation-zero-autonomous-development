import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (current, target, lambda, dt) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));
export const dampAngle = (current, target, lambda, dt) => {
  let d = ((target - current + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return current + d * (1 - Math.exp(-lambda * dt));
};
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const chance = (p) => Math.random() < p;
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const pad2 = (n) => String(Math.max(0, Math.floor(n))).padStart(2, '0');
export const formatTime = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
};

export function rbox(w, h, d, r = 0.08, seg = 2) {
  const radius = Math.min(r, Math.min(w, h, d) * 0.49);
  return new RoundedBoxGeometry(w, h, d, seg, radius);
}

// ---------------------------------------------------------------------------
// Canvas textures (all art is generated locally — zero external asset fetches)
// ---------------------------------------------------------------------------
export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  if (opts.wrap) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

const _texCache = new Map();
export function cachedTexture(key, w, h, draw, opts) {
  if (!_texCache.has(key)) _texCache.set(key, canvasTexture(w, h, draw, opts));
  return _texCache.get(key);
}

export function dotTexture() {
  return cachedTexture('dot', 64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function starTexture() {
  return cachedTexture('star', 128, 128, (ctx, w, h) => {
    ctx.translate(w / 2, h / 2);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,236,170,0.95)');
    g.addColorStop(0.55, 'rgba(255,150,40,0.45)');
    g.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const r = i % 2 === 0 ? (i % 4 === 0 ? 64 : 38) : 11;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,250,230,0.95)';
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, TAU);
    ctx.fill();
  });
}

export function ringTexture() {
  return cachedTexture('ring', 128, 128, (ctx, w, h) => {
    ctx.translate(w / 2, h / 2);
    const g = ctx.createRadialGradient(0, 0, 38, 0, 0, 62);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.86, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-64, -64, 128, 128);
  });
}

export function smokeTexture() {
  return cachedTexture('smoke', 128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function bulletHoleTexture() {
  return cachedTexture('hole', 64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(8,10,14,0.95)');
    g.addColorStop(0.28, 'rgba(15,18,24,0.85)');
    g.addColorStop(0.5, 'rgba(40,44,50,0.4)');
    g.addColorStop(1, 'rgba(60,60,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(20,22,28,0.6)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.4;
      ctx.beginPath();
      ctx.moveTo(32 + Math.cos(a) * 7, 32 + Math.sin(a) * 7);
      ctx.lineTo(32 + Math.cos(a) * 19, 32 + Math.sin(a) * 19);
      ctx.stroke();
    }
  });
}

export function hazardTexture(colorA = '#ffb229', colorB = '#1a2130', repeat = 4) {
  return cachedTexture(`hazard-${colorA}-${colorB}-${repeat}`, 256, 64, (ctx, w, h) => {
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = colorB;
    const step = w / repeat;
    for (let i = -2; i < repeat + 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, h);
      ctx.lineTo(i * step + step * 0.5, h);
      ctx.lineTo(i * step + step * 0.5 + h * 0.55, 0);
      ctx.lineTo(i * step + h * 0.55, 0);
      ctx.closePath();
      ctx.fill();
    }
  }, { wrap: true });
}

export function labelTexture(text, opts = {}) {
  const {
    color = '#f6f3e8', bg = 'rgba(0,0,0,0)', font = '900 120px "Barlow Condensed", "Arial Narrow", sans-serif',
    width = 1024, height = 256, letterSpacing = 4, sub = null, subColor = '#63f4ff', stroke = null,
  } = opts;
  return canvasTexture(width, height, (ctx, w, h) => {
    if (bg !== 'rgba(0,0,0,0)') {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font;
    ctx.letterSpacing = `${letterSpacing}px`;
    const mainY = sub ? h * 0.42 : h * 0.52;
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 8;
      ctx.strokeText(text, w / 2, mainY);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, mainY);
    if (sub) {
      ctx.font = `700 ${Math.round(height * 0.2)}px "Rajdhani", "Arial", sans-serif`;
      ctx.letterSpacing = '8px';
      ctx.fillStyle = subColor;
      ctx.fillText(sub, w / 2, h * 0.78);
    }
  });
}

// ---------------------------------------------------------------------------
// Intersection math (fast, allocation-light custom raycasts for gameplay)
// ---------------------------------------------------------------------------
const _normal = new THREE.Vector3();

/** Ray vs axis-aligned box. box: {minX,maxX,minY,maxY,minZ,maxZ}. Returns {t, normal} or null. */
export function rayAABB(origin, dir, box, maxDist = Infinity) {
  let tmin = 0;
  let tmax = maxDist;
  let hitAxis = -1;
  let hitSign = 0;
  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  const mn = [box.minX, box.minY, box.minZ];
  const mx = [box.maxX, box.maxY, box.maxZ];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      if (o[i] < mn[i] || o[i] > mx[i]) return null;
      continue;
    }
    let t1 = (mn[i] - o[i]) / d[i];
    let t2 = (mx[i] - o[i]) / d[i];
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      hitAxis = i;
      hitSign = sign;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (hitAxis === -1 || tmin <= 0.0001) return null;
  _normal.set(0, 0, 0);
  _normal.setComponent(hitAxis, hitSign);
  return { t: tmin, normal: _normal.clone() };
}

/** Ray vs sphere. Returns t (nearest positive) or -1. */
export function raySphere(origin, dir, center, radius) {
  const ox = origin.x - center.x;
  const oy = origin.y - center.y;
  const oz = origin.z - center.z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const s = Math.sqrt(disc);
  const t = -b - s;
  if (t > 0.001) return t;
  const t2 = -b + s;
  return t2 > 0.001 ? t2 : -1;
}

/** Ray vs vertical cylinder with Y bounds. Returns {t, normal} or null. */
export function rayCylinder(origin, dir, cyl, maxDist = Infinity) {
  const ox = origin.x - cyl.x;
  const oz = origin.z - cyl.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  let best = null;
  if (a > 1e-8) {
    const b = 2 * (ox * dir.x + oz * dir.z);
    const c = ox * ox + oz * oz - cyl.r * cyl.r;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      const t1 = (-b - s) / (2 * a);
      const t2 = (-b + s) / (2 * a);
      for (const t of [t1, t2]) {
        if (t > 0.0001 && t < maxDist) {
          const y = origin.y + dir.y * t;
          if (y >= cyl.minY && y <= cyl.maxY) {
            const nx = (origin.x + dir.x * t - cyl.x) / cyl.r;
            const nz = (origin.z + dir.z * t - cyl.z) / cyl.r;
            best = { t, normal: new THREE.Vector3(nx, 0, nz).normalize() };
            break;
          }
        }
      }
    }
  }
  // top cap
  if (Math.abs(dir.y) > 1e-8) {
    const t = (cyl.maxY - origin.y) / dir.y;
    if (t > 0.0001 && t < maxDist && (!best || t < best.t)) {
      const x = origin.x + dir.x * t - cyl.x;
      const z = origin.z + dir.z * t - cyl.z;
      if (x * x + z * z <= cyl.r * cyl.r) {
        best = { t, normal: new THREE.Vector3(0, 1, 0) };
      }
    }
  }
  return best;
}

/** Signed distance from a 2D point to the nearest point on an AABB footprint. */
export function circleBoxOverlap(px, pz, radius, b) {
  const nx = clamp(px, b.minX, b.maxX);
  const nz = clamp(pz, b.minZ, b.maxZ);
  const dx = px - nx;
  const dz = pz - nz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= radius * radius) return null;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    return { nx: dx / d, nz: dz / d, depth: radius - d };
  }
  // Center is inside the box: push out along the closest edge.
  const dl = px - b.minX;
  const dr = b.maxX - px;
  const dt = pz - b.minZ;
  const db = b.maxZ - pz;
  const m = Math.min(dl, dr, dt, db);
  if (m === dl) return { nx: -1, nz: 0, depth: dl + radius };
  if (m === dr) return { nx: 1, nz: 0, depth: dr + radius };
  if (m === dt) return { nx: 0, nz: -1, depth: dt + radius };
  return { nx: 0, nz: 1, depth: db + radius };
}

export function disposeObject(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else o.material.dispose();
    }
  });
}
