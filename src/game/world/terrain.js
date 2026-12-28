import * as THREE from 'three';
import { lerp, smoothstep, TAU, rbox, rand } from '../utils.js';

// ---------------------------------------------------------------------------
// Terrain, ocean, sky dome, clouds & floating islands
// ---------------------------------------------------------------------------

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

/** Shared ground height function. The central compound is perfectly flat. */
export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  if (r < 27) return 0;
  const n = Math.sin(x * 0.16 + 1.2) * Math.cos(z * 0.13 - 0.5) * 0.55
    + Math.sin(x * 0.31 + z * 0.27) * 0.22
    + (vnoise(x * 0.12 + 10, z * 0.12 + 4) - 0.5) * 0.7;
  const rim = smoothstep(27, 40, r) * (1 - smoothstep(45, 52, r));
  const ang = Math.atan2(z, x);
  const hill = 1.05 + 0.45 * Math.sin(ang * 3.0 + 0.7) + 0.3 * Math.sin(ang * 5.0 - 1.1);
  const drop = smoothstep(46.5, 64, r);
  return smoothstep(27, 33, r) * n * 0.9 + rim * Math.max(0.2, hill) * 1.5 - drop * 10.5;
}

export function terrainNormal(x, z, out = new THREE.Vector3()) {
  const e = 0.35;
  const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return out.set(-hx, 2 * e, -hz).normalize();
}

// Dirt lane network: [ax, az, bx, bz, width]
export const PATH_SEGMENTS = [
  [0, 5, 0, 27, 2.7],
  [-15, -11, -31, -25, 2.1],
  [-34, -28, -43, -36, 2.0],
  [15, -11, 31, -25, 2.1],
  [34, -29, 43, -36, 2.0],
  [-21, -2, -40, -1, 1.9],
  [22, -4, 41, -5, 1.9],
  [-12, 25, -24, 33, 1.8],
  [12, 25, 24, 33, 1.8],
  [0, -19, 0, -41, 2.0],
];

function distToSeg(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const wx = px - ax, wz = pz - az;
  const l2 = vx * vx + vz * vz;
  const t = clamp((wx * vx + wz * vz) / l2, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

export function pathFactor(x, z) {
  let best = 0;
  for (const [ax, az, bx, bz, w] of PATH_SEGMENTS) {
    const d = distToSeg(x, z, ax, az, bx, bz);
    const wobble = (vnoise(x * 0.35 + 7, z * 0.35 + 3) - 0.5) * 1.3;
    const f = 1 - smoothstep(w - 0.5, w + 1.0, d + wobble);
    if (f > best) best = f;
  }
  return best;
}

const C = (hex) => new THREE.Color(hex);
const COL = {
  grassDark: C(0x3f8b3d), grassLight: C(0x79c052), grassWarm: C(0x9fc958),
  dirt: C(0xc9a36c), dirtDark: C(0xa98152), sand: C(0xead7a4), wetSand: C(0xcbb988),
  deep: C(0x2c6e78), seabed: C(0x28525f),
};

export function groundColorAt(x, z, out = new THREE.Color()) {
  const r = Math.hypot(x, z);
  const n1 = vnoise(x * 0.085 + 1.3, z * 0.085 + 8.2);
  const n2 = vnoise(x * 0.27 + 5.1, z * 0.27 + 2.7);
  out.copy(COL.grassDark).lerp(COL.grassLight, smoothstep(0.25, 0.78, n1 * 0.72 + n2 * 0.28));
  out.lerp(COL.grassWarm, smoothstep(0.58, 0.9, vnoise(x * 0.06 + 9, z * 0.06 + 3)) * 0.5);
  // sun-bleached training field patches inside compound
  const inner = 1 - smoothstep(25.5, 28, r);
  out.lerp(COL.grassLight, inner * 0.12);
  // dirt paths
  const p = pathFactor(x, z);
  if (p > 0.01) {
    const edge = vnoise(x * 0.6, z * 0.6);
    const dirt = new THREE.Color().copy(COL.dirt).lerp(COL.dirtDark, edge * 0.35);
    out.lerp(dirt, p * 0.92);
  }
  // beach & shoreline
  const sandEdge = smoothstep(44.2, 48.0, r + (n2 - 0.5) * 1.6);
  out.lerp(COL.sand, sandEdge);
  out.lerp(COL.wetSand, smoothstep(48.5, 51.5, r));
  out.lerp(COL.seabed, smoothstep(49, 58, r + (n1 - 0.5) * 2));
  return out;
}

export function createTerrain(scene) {
  const RINGS = 58, SEGS = 112, MAX_R = 68;
  const verts = [], cols = [], idx = [];
  const tmp = new THREE.Color();
  for (let i = 0; i <= RINGS; i++) {
    const r = (i / RINGS) * MAX_R;
    for (let j = 0; j < SEGS; j++) {
      const a = (j / SEGS) * TAU;
      const wob = 1 + 0.025 * Math.sin(a * 5 + 1) + 0.018 * Math.sin(a * 9 + 2);
      const x = Math.cos(a) * r * wob;
      const z = Math.sin(a) * r * wob;
      const rr = Math.hypot(x, z);
      let y = terrainHeight(x, z);
      if (rr > 46) y -= Math.pow(smoothstep(46, 68, rr), 2) * 3.2;
      verts.push(x, y, z);
      groundColorAt(x, z, tmp);
      cols.push(tmp.r, tmp.g, tmp.b);
    }
  }
  for (let i = 0; i < RINGS; i++) {
    for (let j = 0; j < SEGS; j++) {
      const a = i * SEGS + j;
      const b = i * SEGS + ((j + 1) % SEGS);
      const c = (i + 1) * SEGS + j;
      const d = (i + 1) * SEGS + ((j + 1) % SEGS);
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.name = 'island-terrain';
  scene.add(mesh);
  return mesh;
}

export function createWater(scene) {
  const geo = new THREE.CircleGeometry(260, 96);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(0x1978a8) },
      uShallow: { value: new THREE.Color(0x41d6d6) },
      uHorizon: { value: new THREE.Color(0xbfeeff) },
    },
    vertexShader: /* glsl */`
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uHorizon;
      varying vec3 vWorld;
      float wave(vec2 p, float t) {
        return sin(p.x * 0.22 + t * 0.9) * 0.5 + sin(p.y * 0.31 - t * 0.7) * 0.35 + sin((p.x + p.y) * 0.13 + t * 0.45) * 0.35;
      }
      void main() {
        vec2 p = vWorld.xz;
        float r = length(p);
        float w = wave(p, uTime) * 0.5 + 0.5;
        vec3 col = mix(uDeep, uShallow, smoothstep(35.0, 95.0, r) * 0.55 + w * 0.28);
        // shoreline glow near island
        float shore = smoothstep(58.0, 46.0, r);
        col = mix(col, uShallow * 1.25, shore * (0.5 + 0.3 * sin(r * 1.6 - uTime * 2.2)));
        // stylized caustic streaks
        float c1 = sin(p.x * 0.62 + uTime * 0.8 + sin(p.y * 0.4) * 1.5);
        float c2 = sin(p.y * 0.72 - uTime * 0.6 + sin(p.x * 0.35) * 1.7);
        float streaks = smoothstep(0.86, 0.99, c1 * c2 * 0.5 + 0.5);
        col += vec3(0.75, 0.95, 1.0) * streaks * 0.22;
        float sparkle = smoothstep(0.93, 1.0, sin(p.x * 2.1 + uTime * 1.7) * sin(p.y * 2.4 - uTime * 1.3));
        col += vec3(1.0, 0.97, 0.86) * sparkle * 0.35;
        float fogAmt = smoothstep(70.0, 230.0, r);
        col = mix(col, uHorizon, fogAmt);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -2.35;
  mesh.name = 'ocean';
  scene.add(mesh);
  return mesh;
}

export function createSky(scene) {
  const sunDir = new THREE.Vector3(-0.5, 0.42, 0.56).normalize();
  const geo = new THREE.SphereGeometry(320, 40, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir },
      uTop: { value: new THREE.Color(0x1678dd) },
      uMid: { value: new THREE.Color(0x59b8f5) },
      uHorizon: { value: new THREE.Color(0xffeedb) },
      uSunColor: { value: new THREE.Color(0xfff3c9) },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uSunDir, uTop, uMid, uHorizon, uSunColor;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.15, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
        col = mix(col, uTop, smoothstep(0.2, 0.78, h));
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSunColor * pow(sd, 220.0) * 1.8;          // sun disc
        col += uSunColor * pow(sd, 14.0) * 0.34;          // warm halo
        col += vec3(1.0, 0.72, 0.45) * pow(sd, 4.0) * 0.12;
        // soft painterly bands near horizon
        col += vec3(1.0, 0.85, 0.72) * smoothstep(0.02, 0.0, abs(d.y - 0.06)) * 0.08;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    fog: false,
    toneMapped: false,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.name = 'sky';
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);
  return { sky, sunDir };
}

export function createClouds(scene) {
  const group = new THREE.Group();
  group.name = 'clouds';
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, emissive: 0xbfd8f2, emissiveIntensity: 0.35, fog: false });
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const rng = mulberry32(4411);
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Group();
    const a = (i / 14) * TAU + rng() * 0.4;
    const radius = 95 + rng() * 105;
    c.position.set(Math.cos(a) * radius, 44 + rng() * 34, Math.sin(a) * radius);
    const lobes = 4 + Math.floor(rng() * 3);
    for (let j = 0; j < lobes; j++) {
      const m = new THREE.Mesh(geo, mat);
      const s = 7 + rng() * 8;
      m.position.set((j - lobes / 2) * 7.5 + rng() * 3, rng() * 3.5, rng() * 6 - 3);
      m.scale.set(s * 1.25, s * (0.5 + rng() * 0.22), s * 0.8);
      c.add(m);
    }
    c.userData.orbitSpeed = (0.002 + rng() * 0.003) * (rng() > 0.5 ? 1 : -1);
    c.userData.baseY = c.position.y;
    c.userData.phase = rng() * TAU;
    group.add(c);
    clouds.push(c);
  }
  scene.add(group);
  return { group, clouds };
}

function createFloatingIsland(radius, seed, palette) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: palette.rock, roughness: 0.95, flatShading: true });
  const topMat = new THREE.MeshStandardMaterial({ color: palette.top, roughness: 0.95, flatShading: true });
  const leafMat = new THREE.MeshStandardMaterial({ color: palette.leaf, roughness: 0.9, flatShading: true });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6a4a35, roughness: 0.95 });
  // inverted craggy rock
  const rock = new THREE.Mesh(new THREE.ConeGeometry(radius, radius * 2.1, 9, 4), rockMat);
  rock.rotation.x = Math.PI;
  rock.position.y = -radius * 0.55;
  // distort vertices for a chunkier silhouette
  const pos = rock.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const k = 1 + (rng() - 0.5) * 0.32 * (1 - Math.abs(y) / (radius * 1.1));
    pos.setX(i, pos.getX(i) * k + (rng() - 0.5) * radius * 0.14);
    pos.setZ(i, pos.getZ(i) * k + (rng() - 0.5) * radius * 0.14);
  }
  rock.geometry.computeVertexNormals();
  g.add(rock);
  // grassy top
  const top = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.82, radius * 0.26, 10), topMat);
  top.position.y = radius * 0.1;
  g.add(top);
  // rocks & stylized trees
  for (let i = 0; i < 4; i++) {
    const tr = new THREE.Group();
    const h = radius * (0.45 + rng() * 0.3);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.035, radius * 0.06, h, 6), trunkMat);
    trunk.position.y = h / 2;
    tr.add(trunk);
    for (let j = 0; j < 3; j++) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * (0.2 - j * 0.035), 0), leafMat);
      leaf.position.set((rng() - 0.5) * radius * 0.15, h + j * radius * 0.11, (rng() - 0.5) * radius * 0.15);
      leaf.scale.y = 0.8;
      tr.add(leaf);
    }
    const a = rng() * TAU, rr = radius * (0.2 + rng() * 0.4);
    tr.position.set(Math.cos(a) * rr, radius * 0.2, Math.sin(a) * rr);
    g.add(tr);
  }
  // waterfall ribbon (emissive cyan plane)
  const fall = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 0.22, radius * 2.6, 1, 6),
    new THREE.MeshBasicMaterial({ color: 0xa8efff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
  );
  fall.position.set(radius * 0.25, -radius * 1.0, radius * 0.72);
  fall.rotation.x = 0.14;
  g.add(fall);
  const foam = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * 0.28, 1), new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
  foam.position.set(radius * 0.25, radius * 0.05, radius * 0.62);
  foam.scale.set(1.5, 0.35, 0.9);
  g.add(foam);
  return g;
}

export function createFloatingIslands(scene) {
  const islands = [];
  const defs = [
    { pos: [-118, 34, -86], r: 15, seed: 31, palette: { rock: 0x8b7a72, top: 0x67b957, leaf: 0x3e9b4a } },
    { pos: [104, 44, -118], r: 11, seed: 77, palette: { rock: 0x7e8b93, top: 0x77c265, leaf: 0x4aa45a } },
    { pos: [138, 30, 52], r: 18, seed: 12, palette: { rock: 0x8f7c6e, top: 0x82bb5d, leaf: 0xf0a23c } },
    { pos: [-146, 28, 66], r: 13, seed: 52, palette: { rock: 0x7f7a87, top: 0x62b55e, leaf: 0x3b9f68 } },
    { pos: [-42, 58, -166], r: 20, seed: 88, palette: { rock: 0x998377, top: 0x7dc266, leaf: 0x55a24e } },
    { pos: [28, 48, 158], r: 16, seed: 64, palette: { rock: 0x7e7f90, top: 0x8ac75f, leaf: 0xf2a23f } },
  ];
  defs.forEach((d, i) => {
    const isl = createFloatingIsland(d.r, d.seed, d.palette);
    isl.position.set(...d.pos);
    isl.rotation.y = i * 1.1;
    isl.userData = { baseY: d.pos[1], phase: i * 1.7, rotSpeed: (i % 2 ? 1 : -1) * 0.006 };
    scene.add(isl);
    islands.push(isl);
  });
  return islands;
}

export function makeDropship() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x33465b, roughness: 0.5, metalness: 0.45 });
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x1d877f, roughness: 0.52, metalness: 0.25 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf1e8d6, roughness: 0.55, metalness: 0.1 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xff8b2e, roughness: 0.48, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x121a25, roughness: 0.6, metalness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x55dcff, emissive: 0x2bb7e8, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.3 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x7bf4ff, toneMapped: false });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
    g.add(m); return m;
  };
  // fuselage (forward = -Z, but dropship orbits and faces tangent)
  add(rbox(3.2, 1.25, 5.2, 0.35), bodyMat, 0, 0, 0);
  add(rbox(2.6, 0.85, 2.0, 0.32), panelMat, 0, 0.62, -0.2);
  add(rbox(2.2, 0.55, 1.6, 0.26), creamMat, 0, 0.75, 1.3);
  add(rbox(2.1, 0.62, 1.4, 0.25), glassMat, 0, 0.28, -2.55);
  add(rbox(2.5, 0.25, 0.7, 0.1), orangeMat, 0, -0.12, -2.95);
  // cockpit lower jaw
  add(rbox(2.2, 0.6, 1.1, 0.22), panelMat, 0, -0.42, -2.35);
  // wings
  add(rbox(7.6, 0.22, 1.8, 0.09), bodyMat, 0, 0.3, 0.6);
  add(rbox(7.2, 0.1, 0.55, 0.04), orangeMat, 0, 0.42, 1.05);
  for (const s of [-1, 1]) {
    add(rbox(1.7, 1.15, 2.6, 0.3), panelMat, s * 2.35, 0.22, 0.45, 0, 0, s * -0.06);
    add(rbox(0.68, 0.68, 1.9, 0.22), darkMat, s * 2.65, 0.15, 0.1);
    add(rbox(0.55, 0.16, 1.4, 0.07), glowMat, s * 2.65, 0.54, 0.1);
    // engine pods & turbines
    add(new THREE.CylinderGeometry(0.48, 0.52, 1.7, 12), darkMat, s * 2.1, 0.0, 1.45, Math.PI / 2, 0, 0);
    add(new THREE.CylinderGeometry(0.38, 0.42, 0.2, 12), glowMat, s * 2.1, 0.0, 2.32, Math.PI / 2, 0, 0);
    add(new THREE.CylinderGeometry(0.56, 0.45, 0.35, 12), creamMat, s * 2.1, 0.0, 0.55, Math.PI / 2, 0, 0);
    // vertical stabilizers
    add(rbox(0.18, 0.95, 1.15, 0.08), bodyMat, s * 1.2, 0.82, 1.85, 0.28, 0, s * -0.28);
    add(rbox(0.22, 0.28, 0.5, 0.05), orangeMat, s * 1.37, 1.18, 2.02, 0.28, 0, s * -0.28);
  }
  // tail boom & vertical fin
  add(rbox(1.4, 0.85, 1.6, 0.25), darkMat, 0, 0.1, 2.8);
  add(rbox(0.16, 1.35, 1.2, 0.07), bodyMat, 0, 0.85, 3.15, 0.35, 0, 0);
  add(rbox(0.2, 0.32, 0.6, 0.06), glowMat, 0, 1.36, 3.33, 0.35, 0, 0);
  // under-slung cargo pod + skids
  add(rbox(1.6, 0.7, 2.6, 0.2), orangeMat, 0, -0.82, 0.25);
  add(rbox(1.68, 0.26, 0.5, 0.09), creamMat, 0, -0.82, 0.25);
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.07, 0.07, 3.9, 6), darkMat, s * 1.15, -1.12, 0.1, Math.PI / 2, 0, 0);
    add(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 6), darkMat, s * 1.15, -0.82, -1.1);
    add(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 6), darkMat, s * 1.15, -0.82, 1.1);
  }
  g.scale.setScalar(1.22);
  return g;
}
