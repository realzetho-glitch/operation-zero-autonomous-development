import * as THREE from 'three';
import { rbox, starTexture } from './utils.js';
import { PALETTES } from './config.js';

// ---------------------------------------------------------------------------
// OPERATION ZERO — chunky, toy-like hero weapons.
// Every weapon points toward -Z with its origin at the trigger grip so it can
// be attached to character anchors or the first-person overlay rig.
// ---------------------------------------------------------------------------

function std(color, roughness = 0.5, metalness = 0.35, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}
function glow(color, intensity = 2.4) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.28, metalness: 0.1, toneMapped: false });
}

const WG = {};
function initWG() {
  if (WG.cyl) return;
  WG.cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  WG.cylLo = new THREE.CylinderGeometry(1, 1, 1, 8);
  WG.ball = new THREE.SphereGeometry(1, 14, 10);
  WG.torus = new THREE.TorusGeometry(1, 0.13, 8, 18);
  WG.cone = new THREE.ConeGeometry(1, 1, 8);
  WG.box = new THREE.BoxGeometry(1, 1, 1);
}

function wp(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], cast = true) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = cast;
  parent.add(mesh);
  return mesh;
}
const ZAXIS = [Math.PI / 2, 0, 0];

function baseMats(style) {
  const styles = {
    rifle: {
      body: 0x243444, steel: 0x91a6bb, dark: 0x121a24, panel: 0x1d777f, cream: 0xf2ead9,
      accent: 0xff8b2e, glow: 0x58f5ff, grip: 0x18222e,
    },
    shotgun: {
      body: 0x1d2b3a, steel: 0xa5b3c0, dark: 0x111821, panel: 0x116c7a, cream: 0xf1e7d2,
      accent: 0xffa02e, glow: 0x5cf5ff, grip: 0x2a3340,
    },
    smg: {
      body: 0x273a4c, steel: 0xc7d3df, dark: 0x121922, panel: 0x0f8896, cream: 0xf6f0e4,
      accent: 0xffb02e, glow: 0x56f4ff, grip: 0x1a4c5e,
    },
    trooper: {
      body: 0x34245e, steel: 0x9a93bd, dark: 0x15111f, panel: 0x573d9c, cream: 0xd9d1ef,
      accent: 0xc9ee4a, glow: 0xc28cff, grip: 0x1c1730,
    },
    grunt: {
      body: 0x3a242c, steel: 0x898390, dark: 0x171116, panel: 0x8d2633, cream: 0x4f2e36,
      accent: 0xff8a36, glow: 0xff7a33, grip: 0x20171c,
    },
    heavy: {
      body: 0x2e3038, steel: 0x979ca8, dark: 0x15161b, panel: 0xd39324, cream: 0xe2b357,
      accent: 0xff5a2b, glow: 0xffb347, grip: 0x1e2026,
    },
    boss: {
      body: 0x1a1225, steel: 0xa593c4, dark: 0x0b0811, panel: 0x3a2358, cream: 0x5a3a7e,
      accent: 0xc35cff, glow: 0xe070ff, grip: 0x120c1c,
    },
  };
  const s = styles[style] || styles.rifle;
  return {
    body: std(s.body, 0.42, 0.62),
    steel: std(s.steel, 0.3, 0.85),
    dark: std(s.dark, 0.62, 0.4),
    panel: std(s.panel, 0.48, 0.38),
    cream: std(s.cream, 0.52, 0.15),
    accent: std(s.accent, 0.42, 0.3),
    glow: glow(s.glow, 2.6),
    grip: std(s.grip, 0.78, 0.12),
    glass: std(s.glow, 0.1, 0.2, { transparent: true, opacity: 0.32, emissive: s.glow, emissiveIntensity: 0.8 }),
    lens: glow(s.accent, 1.6),
  };
}

// ---------------------------------------------------------------------------
// VANGUARD AR
// ---------------------------------------------------------------------------
function buildRifle(style = 'rifle') {
  initWG();
  const m = baseMats(style);
  const g = new THREE.Group();
  const add = (...a) => (a[0] && a[0].isObject3D ? wp(...a) : wp(g, ...a));

  // receiver + bright upper shell
  add(rbox(0.14, 0.17, 0.44, 0.045), m.body, [0, 0.05, -0.12]);
  add(rbox(0.125, 0.085, 0.4, 0.035), m.panel, [0, 0.15, -0.13]);
  add(rbox(0.15, 0.05, 0.2, 0.02), m.steel, [0, 0.005, -0.06]);
  add(rbox(0.03, 0.08, 0.22, 0.015), m.cream, [0.072, 0.065, -0.17]);
  add(rbox(0.03, 0.08, 0.22, 0.015), m.cream, [-0.072, 0.065, -0.17]);
  add(rbox(0.02, 0.026, 0.13, 0.01), m.accent, [0.076, 0.135, -0.02], [0, 0, 0], [1, 1, 1], false);
  add(rbox(0.02, 0.06, 0.025, 0.01), m.glow, [-0.08, 0.1, -0.2], [0, 0, 0], [1, 1, 1], false);
  // ejection port & charging handle
  add(rbox(0.02, 0.05, 0.1, 0.01), m.dark, [0.078, 0.12, -0.05], [0, 0, 0], [1, 1, 1], false);
  add(Gcyl(0.026, 0.11), m.steel, [0.095, 0.115, -0.02], [0, 0, 0]);
  add(Gball(0.032), m.accent, [0.1, 0.115, 0.035], [0, 0, 0], [1, 1, 1], false);

  // handguard with cream plating and vent cut-outs
  add(rbox(0.14, 0.14, 0.36, 0.05), m.cream, [0, 0.085, -0.52]);
  add(rbox(0.155, 0.04, 0.3, 0.02), m.panel, [0, 0.12, -0.53]);
  add(rbox(0.09, 0.045, 0.3, 0.02), m.body, [0, 0.02, -0.52]);
  for (let i = 0; i < 3; i++) {
    add(rbox(0.165, 0.025, 0.055, 0.012), m.dark, [0, 0.07, -0.42 - i * 0.095], [0, 0, 0], [1, 1, 1], false);
    add(rbox(0.022, 0.035, 0.062, 0.01), m.glow, [0.08, 0.07, -0.42 - i * 0.095], [0, 0, 0], [1, 1, 1], false);
  }
  // barrel, gas block, muzzle brake
  add(Gcyl(0.032, 0.42), m.steel, [0, 0.095, -0.87], ZAXIS);
  add(rbox(0.075, 0.1, 0.07, 0.025), m.body, [0, 0.09, -0.7]);
  add(rbox(0.06, 0.045, 0.11, 0.02), m.dark, [0, 0.19, -0.66]);
  add(Gcyl(0.052, 0.13), m.dark, [0, 0.095, -1.06], ZAXIS);
  add(Gcyl(0.056, 0.03), m.accent, [0, 0.095, -1.03], ZAXIS);
  add(Gcyl(0.038, 0.02), m.glow, [0, 0.095, -1.13], ZAXIS, [1, 1, 1], false);
  // under-barrel laser unit
  add(rbox(0.07, 0.065, 0.16, 0.025), m.dark, [0, 0.005, -0.7]);
  add(Gcyl(0.02, 0.04), m.glow, [0, 0.005, -0.795], ZAXIS, [1, 1, 1], false);

  // stock
  add(Gcyl(0.047, 0.28), m.body, [0, 0.115, 0.21], ZAXIS);
  add(rbox(0.115, 0.17, 0.24, 0.045), m.panel, [0, 0.04, 0.31]);
  add(rbox(0.1, 0.05, 0.2, 0.02), m.cream, [0, 0.135, 0.31]);
  add(rbox(0.13, 0.235, 0.055, 0.025), m.dark, [0, 0.015, 0.44]);
  add(rbox(0.135, 0.055, 0.04, 0.018), m.accent, [0, 0.015, 0.425]);
  add(rbox(0.02, 0.13, 0.045, 0.012), m.grip, [0.062, 0.03, 0.31], [0, 0, 0], [1, 1, 1], false);
  add(rbox(0.02, 0.13, 0.045, 0.012), m.grip, [-0.062, 0.03, 0.31], [0, 0, 0], [1, 1, 1], false);

  // curved banana magazine
  const mag = new THREE.Group();
  mag.position.set(0, -0.03, -0.13);
  add(mag, rbox(0.088, 0.27, 0.145, 0.035), m.accent, [0, -0.12, 0], [-0.2, 0, 0]);
  add(mag, rbox(0.095, 0.055, 0.15, 0.02), m.cream, [0, -0.215, -0.022], [-0.2, 0, 0]);
  add(mag, rbox(0.098, 0.035, 0.105, 0.015), m.dark, [0, -0.005, 0.015], [-0.2, 0, 0]);
  add(mag, rbox(0.02, 0.2, 0.035, 0.01), m.dark, [0.04, -0.12, 0], [-0.2, 0, 0], [1, 1, 1], false);
  g.add(mag);

  // grip & trigger guard
  add(rbox(0.088, 0.21, 0.115, 0.035), m.grip, [0, -0.105, 0.085], [0.3, 0, 0]);
  add(rbox(0.092, 0.045, 0.13, 0.018), m.accent, [0, -0.205, 0.115], [0.3, 0, 0]);
  add(Gtorus(0.058, 0.01), m.steel, [0, -0.055, -0.018], [0, Math.PI / 2, 0], [0.8, 1.25, 0.6], false);
  add(rbox(0.018, 0.07, 0.022, 0.008), m.accent, [0, -0.04, -0.002], [0.35, 0, 0], [1, 1, 1], false);

  // top rail + holo sight
  add(rbox(0.05, 0.03, 0.44, 0.012), m.dark, [0, 0.2, -0.14]);
  for (let i = 0; i < 7; i++) {
    add(rbox(0.058, 0.012, 0.018, 0.004), m.steel, [0, 0.216, -0.31 + i * 0.052], [0, 0, 0], [1, 1, 1], false);
  }
  // holographic optic housing
  const sight = new THREE.Group();
  sight.position.set(0, 0.225, -0.14);
  add(sight, rbox(0.1, 0.035, 0.16, 0.015), m.body, [0, 0.018, 0]);
  add(sight, rbox(0.022, 0.085, 0.075, 0.009), m.body, [0.048, 0.075, 0]);
  add(sight, rbox(0.022, 0.085, 0.075, 0.009), m.body, [-0.048, 0.075, 0]);
  add(sight, rbox(0.12, 0.025, 0.085, 0.01), m.body, [0, 0.122, 0]);
  add(sight, rbox(0.078, 0.07, 0.008, 0.003), m.glass, [0, 0.075, -0.038], [-0.1, 0, 0], [1, 1, 1], false);
  add(Gball(0.013), m.glow, [0, 0.073, -0.046], [0, 0, 0], [1, 1, 1], false);
  add(rbox(0.02, 0.03, 0.05, 0.01), m.accent, [0.062, 0.035, 0], [0, 0, 0], [1, 1, 1], false);
  g.add(sight);
  // flip-up front sight
  add(rbox(0.045, 0.07, 0.045, 0.018), m.body, [0, 0.24, -0.66]);
  add(rbox(0.012, 0.035, 0.02, 0.006), m.glow, [0, 0.275, -0.66], [0, 0, 0], [1, 1, 1], false);

  g.userData = { id: 'rifle', muzzle: new THREE.Vector3(0, 0.095, -1.16), mag, pump: null, flashSize: 0.42 };
  return g;
}

// ---------------------------------------------------------------------------
// BREACHER 12
// ---------------------------------------------------------------------------
function buildShotgun(style = 'shotgun') {
  initWG();
  const m = baseMats(style);
  const g = new THREE.Group();
  const add = (...a) => (a[0] && a[0].isObject3D ? wp(...a) : wp(g, ...a));

  // receiver
  add(rbox(0.15, 0.17, 0.37, 0.05), m.body, [0, 0.055, -0.06]);
  add(rbox(0.13, 0.08, 0.27, 0.03), m.panel, [0, 0.15, -0.07]);
  add(rbox(0.03, 0.09, 0.24, 0.018), m.cream, [0.078, 0.06, -0.07]);
  add(rbox(0.03, 0.09, 0.24, 0.018), m.cream, [-0.078, 0.06, -0.07]);
  add(rbox(0.022, 0.04, 0.12, 0.01), m.accent, [0.082, 0.13, 0.0]);
  // twin tubes: heavy barrel over magazine tube
  add(Gcyl(0.055, 0.68), m.steel, [0, 0.115, -0.57], ZAXIS);
  add(Gcyl(0.042, 0.56), m.dark, [0, 0.035, -0.5], ZAXIS);
  add(rbox(0.07, 0.07, 0.25, 0.025), m.panel, [0, 0.12, -0.36]);
  // muzzle assembly
  add(Gcyl(0.064, 0.07), m.dark, [0, 0.115, -0.9], ZAXIS);
  add(Gcyl(0.068, 0.03), m.accent, [0, 0.115, -0.875], ZAXIS);
  add(Gcyl(0.045, 0.02), m.dark, [0, 0.115, -0.94], ZAXIS, [1, 1, 1], false);
  add(rbox(0.09, 0.14, 0.05, 0.025), m.body, [0, 0.08, -0.76]);
  add(Gball(0.027), m.glow, [0, 0.165, -0.765], [0, 0, 0], [1, 1, 1], false);
  // underbarrel light
  add(rbox(0.075, 0.07, 0.15, 0.03), m.body, [0, -0.01, -0.66]);
  add(Gcyl(0.034, 0.035), m.cream, [0, -0.01, -0.745], ZAXIS);
  add(Gcyl(0.026, 0.012), m.glow, [0, -0.01, -0.765], ZAXIS, [1, 1, 1], false);

  // sliding pump fore-end
  const pump = new THREE.Group();
  pump.position.set(0, 0.035, -0.45);
  add(pump, rbox(0.16, 0.145, 0.3, 0.06), m.cream, [0, 0, 0]);
  for (let i = 0; i < 4; i++) {
    add(pump, rbox(0.17, 0.155, 0.028, 0.012), m.accent, [0, 0, -0.105 + i * 0.07], [0, 0, 0], [1, 1, 1], false);
  }
  add(pump, rbox(0.05, 0.05, 0.32, 0.02), m.dark, [0, 0.06, 0.02], [0, 0, 0], [1, 1, 1], false);
  add(pump, rbox(0.05, 0.035, 0.2, 0.015), m.steel, [0.055, 0.02, 0.17], [0, 0, 0], [1, 1, 1], false);
  add(pump, rbox(0.05, 0.035, 0.2, 0.015), m.steel, [-0.055, 0.02, 0.17], [0, 0, 0], [1, 1, 1], false);
  g.add(pump);

  // classic stock with cheek pad
  add(rbox(0.12, 0.19, 0.4, 0.055), m.accent, [0, -0.005, 0.28], [-0.16, 0, 0]);
  add(rbox(0.125, 0.075, 0.36, 0.035), m.body, [0, 0.075, 0.26], [-0.16, 0, 0]);
  add(rbox(0.105, 0.055, 0.23, 0.025), m.cream, [0, 0.13, 0.25], [-0.16, 0, 0]);
  add(rbox(0.135, 0.235, 0.06, 0.03), m.dark, [0, -0.06, 0.455], [-0.08, 0, 0]);
  add(Gcyl(0.035, 0.25), m.body, [0, 0.115, 0.19], ZAXIS);
  // stock stripe
  add(rbox(0.127, 0.04, 0.12, 0.018), m.cream, [0, -0.035, 0.27], [-0.16, 0, 0.0], [1, 1, 1], false);

  // grip and trigger guard
  add(rbox(0.09, 0.19, 0.12, 0.04), m.grip, [0, -0.095, 0.075], [0.38, 0, 0]);
  add(rbox(0.096, 0.04, 0.13, 0.018), m.panel, [0, -0.185, 0.11], [0.38, 0, 0]);
  add(Gtorus(0.058, 0.012), m.steel, [0, -0.05, -0.025], [0, Math.PI / 2, 0], [0.8, 1.3, 0.6], false);
  add(rbox(0.02, 0.065, 0.025, 0.008), m.accent, [0, -0.04, -0.006], [0.35, 0, 0], [1, 1, 1], false);

  // side saddle shell holder (6 brass shells)
  for (let i = 0; i < 5; i++) {
    const z = 0.06 - i * 0.075;
    add(Gcyl(0.027, 0.11), m.cream, [-0.094, 0.075, z], [0, 0, 0], [1, 1, 1], false);
    add(Gcyl(0.03, 0.03), m.lens, [-0.094, 0.14, z], [0, 0, 0], [1, 1, 1], false);
    add(Gcyl(0.03, 0.025), m.steel, [-0.094, 0.018, z], [0, 0, 0], [1, 1, 1], false);
  }
  add(rbox(0.03, 0.08, 0.42, 0.02), m.body, [-0.101, 0.08, -0.075], [0, 0, 0], [1, 1, 1], false);

  // ghost-ring rear sight + glowing front bead
  add(rbox(0.07, 0.04, 0.08, 0.02), m.dark, [0, 0.22, 0.02]);
  add(Gtorus(0.036, 0.012), m.steel, [0, 0.265, 0.02], [0, 0, 0], [1, 1, 0.6], false);
  add(rbox(0.016, 0.035, 0.03, 0.008), m.accent, [0, 0.17, 0.02], [0, 0, 0], [1, 1, 1], false);

  g.userData = { id: 'shotgun', muzzle: new THREE.Vector3(0, 0.115, -0.965), mag: null, pump, flashSize: 0.62 };
  return g;
}

// ---------------------------------------------------------------------------
// VIPER SMG
// ---------------------------------------------------------------------------
function buildSmg(style = 'smg') {
  initWG();
  const m = baseMats(style);
  const g = new THREE.Group();
  const add = (...a) => (a[0] && a[0].isObject3D ? wp(...a) : wp(g, ...a));

  // chunky cream shell
  add(rbox(0.14, 0.19, 0.38, 0.055), m.cream, [0, 0.06, -0.07]);
  add(rbox(0.13, 0.08, 0.31, 0.035), m.panel, [0, 0.16, -0.08]);
  add(rbox(0.15, 0.055, 0.24, 0.022), m.body, [0, 0.02, -0.06]);
  add(rbox(0.032, 0.1, 0.2, 0.02), m.dark, [0.075, 0.09, -0.08]);
  add(rbox(0.032, 0.1, 0.2, 0.02), m.dark, [-0.075, 0.09, -0.08]);
  add(rbox(0.02, 0.035, 0.16, 0.012), m.glow, [0.092, 0.115, -0.08], [0, 0, 0], [1, 1, 1], false);
  add(rbox(0.02, 0.05, 0.1, 0.012), m.accent, [0.092, 0.05, -0.05], [0, 0, 0], [1, 1, 1], false);
  add(rbox(0.02, 0.035, 0.16, 0.012), m.glow, [-0.092, 0.115, -0.08], [0, 0, 0], [1, 1, 1], false);
  // vented barrel shroud + suppressor
  add(rbox(0.135, 0.135, 0.22, 0.045), m.panel, [0, 0.085, -0.35]);
  for (let i = 0; i < 3; i++) {
    add(rbox(0.145, 0.03, 0.04, 0.012), m.dark, [0, 0.085, -0.285 - i * 0.065], [0, 0, 0], [1, 1, 1], false);
  }
  add(Gcyl(0.043, 0.32), m.dark, [0, 0.085, -0.57], ZAXIS);
  add(Gcyl(0.049, 0.05), m.accent, [0, 0.085, -0.5], ZAXIS);
  add(Gcyl(0.049, 0.035), m.steel, [0, 0.085, -0.69], ZAXIS);
  add(Gcyl(0.031, 0.02), m.glow, [0, 0.085, -0.72], ZAXIS, [1, 1, 1], false);
  // angled foregrip
  add(rbox(0.08, 0.17, 0.1, 0.035), m.grip, [0, -0.025, -0.35], [-0.42, 0, 0]);
  add(rbox(0.085, 0.04, 0.105, 0.018), m.accent, [0, -0.09, -0.385], [-0.42, 0, 0]);
  // skeleton stock
  add(Gcyl(0.038, 0.23), m.steel, [0, 0.13, 0.24], ZAXIS);
  add(Gcyl(0.03, 0.2), m.body, [0, 0.03, 0.23], [Math.PI / 2, 0, 0]);
  add(rbox(0.1, 0.21, 0.055, 0.025), m.dark, [0, 0.075, 0.37]);
  add(rbox(0.105, 0.06, 0.04, 0.016), m.accent, [0, 0.075, 0.36]);
  // long extended magazine with energy window
  const mag = new THREE.Group();
  mag.position.set(0, -0.03, -0.06);
  add(mag, rbox(0.08, 0.36, 0.135, 0.032), m.dark, [0, -0.155, 0], [-0.08, 0, 0]);
  add(mag, rbox(0.086, 0.07, 0.142, 0.025), m.accent, [0, -0.315, 0.012], [-0.08, 0, 0]);
  add(mag, rbox(0.086, 0.1, 0.142, 0.025), m.panel, [0, -0.03, 0], [-0.08, 0, 0]);
  add(mag, rbox(0.02, 0.19, 0.04, 0.01), m.glow, [0.043, -0.15, 0.004], [-0.08, 0, 0], [1, 1, 1], false);
  add(mag, rbox(0.02, 0.19, 0.04, 0.01), m.glow, [-0.043, -0.15, 0.004], [-0.08, 0, 0], [1, 1, 1], false);
  g.add(mag);

  // pistol grip
  add(rbox(0.09, 0.21, 0.12, 0.04), m.grip, [0, -0.105, 0.105], [0.32, 0, 0]);
  add(rbox(0.095, 0.04, 0.13, 0.018), m.accent, [0, -0.205, 0.14], [0.32, 0, 0]);
  add(Gtorus(0.056, 0.012), m.steel, [0, -0.05, 0.025], [0, Math.PI / 2, 0], [0.8, 1.3, 0.6], false);

  // top rail + optic
  add(rbox(0.055, 0.03, 0.34, 0.012), m.dark, [0, 0.21, -0.07]);
  const sight = new THREE.Group();
  sight.position.set(0, 0.235, -0.08);
  add(sight, rbox(0.095, 0.032, 0.15, 0.014), m.body, [0, 0.012, 0]);
  add(sight, rbox(0.02, 0.075, 0.07, 0.008), m.body, [0.046, 0.062, 0]);
  add(sight, rbox(0.02, 0.075, 0.07, 0.008), m.body, [-0.046, 0.062, 0]);
  add(sight, rbox(0.112, 0.024, 0.08, 0.01), m.body, [0, 0.102, 0]);
  add(sight, rbox(0.074, 0.06, 0.008, 0.003), m.glass, [0, 0.062, -0.035], [-0.1, 0, 0], [1, 1, 1], false);
  add(Gball(0.012), m.glow, [0, 0.06, -0.043], [0, 0, 0], [1, 1, 1], false);
  g.add(sight);
  add(rbox(0.04, 0.055, 0.035, 0.014), m.body, [0, 0.235, -0.34]);
  add(rbox(0.012, 0.03, 0.02, 0.006), m.glow, [0, 0.265, -0.34], [0, 0, 0], [1, 1, 1], false);

  // side flashlight + sling ring
  add(rbox(0.055, 0.06, 0.16, 0.025), m.body, [0.09, 0.02, -0.31]);
  add(Gcyl(0.026, 0.03), m.lens, [0.09, 0.02, -0.4], ZAXIS, [1, 1, 1], false);

  g.userData = { id: 'smg', muzzle: new THREE.Vector3(0, 0.085, -0.745), mag, pump: null, flashSize: 0.36 };
  return g;
}

// ---------------------------------------------------------------------------
// MARKSMAN RIFLE (trooper)
// ---------------------------------------------------------------------------
function buildMarksman(style = 'trooper') {
  initWG();
  const m = baseMats(style);
  const g = new THREE.Group();
  const add = (...a) => (a[0] && a[0].isObject3D ? wp(...a) : wp(g, ...a));
  add(rbox(0.12, 0.15, 0.46, 0.04), m.body, [0, 0.05, -0.12]);
  add(rbox(0.11, 0.075, 0.42, 0.03), m.panel, [0, 0.145, -0.13]);
  add(rbox(0.03, 0.075, 0.24, 0.02), m.cream, [0.066, 0.07, -0.2]);
  add(rbox(0.03, 0.075, 0.24, 0.02), m.cream, [-0.066, 0.07, -0.2]);
  add(rbox(0.13, 0.115, 0.38, 0.045), m.cream, [0, 0.08, -0.52]);
  for (let i = 0; i < 3; i++) add(rbox(0.14, 0.03, 0.04, 0.01), m.accent, [0, 0.08, -0.41 - i * 0.1], [0, 0, 0], [1, 1, 1], false);
  add(Gcyl(0.027, 0.62), m.steel, [0, 0.09, -0.99], ZAXIS);
  add(Gcyl(0.047, 0.14), m.dark, [0, 0.09, -1.3], ZAXIS);
  add(Gcyl(0.052, 0.03), m.accent, [0, 0.09, -1.255], ZAXIS);
  add(Gcyl(0.032, 0.02), m.glow, [0, 0.09, -1.38], ZAXIS, [1, 1, 1], false);
  // long scope
  const scope = new THREE.Group();
  scope.position.set(0, 0.235, -0.14);
  add(scope, Gcyl(0.045, 0.36), m.dark, [0, 0.02, 0], ZAXIS);
  add(scope, Gcyl(0.058, 0.07), m.panel, [0, 0.02, -0.19], ZAXIS);
  add(scope, Gcyl(0.058, 0.07), m.panel, [0, 0.02, 0.18], ZAXIS);
  add(scope, Gcyl(0.047, 0.012), m.glow, [0, 0.02, -0.23], ZAXIS, [1, 1, 1], false);
  add(scope, Gcyl(0.047, 0.012), m.lens, [0, 0.02, 0.222], ZAXIS, [1, 1, 1], false);
  add(Gcyl(0.02, 0.04), m.steel, [0, 0.075, 0], [0, 0, 0]);
  add(rbox(0.075, 0.05, 0.04, 0.015), m.dark, [0, -0.035, -0.08]);
  add(rbox(0.075, 0.05, 0.04, 0.015), m.dark, [0, -0.035, 0.08]);
  g.add(scope);
  // stock & grip
  add(rbox(0.1, 0.18, 0.32, 0.045), m.panel, [0, 0.04, 0.27]);
  add(rbox(0.09, 0.055, 0.22, 0.02), m.cream, [0, 0.135, 0.26]);
  add(rbox(0.12, 0.23, 0.055, 0.03), m.dark, [0, 0.01, 0.43]);
  add(rbox(0.13, 0.045, 0.04, 0.015), m.accent, [0, 0.0, 0.415]);
  add(rbox(0.08, 0.19, 0.105, 0.035), m.grip, [0, -0.1, 0.08], [0.3, 0, 0]);
  const mag = new THREE.Group();
  mag.position.set(0, -0.03, -0.13);
  add(mag, rbox(0.08, 0.22, 0.13, 0.03), m.accent, [0, -0.1, 0], [-0.12, 0, 0]);
  add(mag, rbox(0.088, 0.035, 0.14, 0.015), m.dark, [0, -0.2, 0.012], [-0.12, 0, 0]);
  g.add(mag);
  add(rbox(0.02, 0.04, 0.16, 0.01), m.glow, [0.066, 0.12, -0.05], [0, 0, 0], [1, 1, 1], false);
  g.userData = { id: 'marksman', muzzle: new THREE.Vector3(0, 0.09, -1.41), mag, pump: null, flashSize: 0.5 };
  return g;
}

// ---------------------------------------------------------------------------
// JUGGERNAUT / WARDEN plasma cannon
// ---------------------------------------------------------------------------
function buildHeavyWeapon(style = 'heavy', boss = false) {
  initWG();
  const m = baseMats(style);
  const g = new THREE.Group();
  const add = (...a) => (a[0] && a[0].isObject3D ? wp(...a) : wp(g, ...a));
  const s = boss ? 1.16 : 1;
  // main housing
  add(rbox(0.28, 0.28, 0.56, 0.08), m.body, [0, 0.06, -0.12]);
  add(rbox(0.24, 0.1, 0.44, 0.045), m.panel, [0, 0.23, -0.14]);
  add(rbox(0.3, 0.08, 0.3, 0.035), m.accent, [0, 0.16, -0.22]);
  add(rbox(0.06, 0.19, 0.32, 0.025), m.accent, [0.155, 0.06, -0.2]);
  add(rbox(0.06, 0.19, 0.32, 0.025), m.accent, [-0.155, 0.06, -0.2]);
  // glowing energy core
  add(Gcyl(0.12, 0.32), m.dark, [0, 0.06, -0.3], ZAXIS);
  add(Gcyl(0.09, 0.34), m.glow, [0, 0.06, -0.3], ZAXIS, [1, 1, 1], false);
  for (let i = 0; i < 3; i++) {
    add(Gtorus(0.125, 0.13), i % 2 ? m.steel : m.accent, [0, 0.06, -0.2 - i * 0.11], [0, 0, 0], [1, 1, 1.1]);
  }
  // triple rotating barrels
  const barrels = [
    [0, 0.1, -0.68], [0.07, 0.02, -0.68], [-0.07, 0.02, -0.68],
  ];
  barrels.forEach(([x, y, z]) => {
    add(Gcyl(0.05, 0.55), m.steel, [x, y, z + 0.03], ZAXIS);
    add(Gcyl(0.065, 0.08), m.dark, [x, y, z - 0.25], ZAXIS);
    add(Gcyl(0.045, 0.02), m.glow, [x, y, z - 0.3], ZAXIS, [1, 1, 1], false);
  });
  add(rbox(0.25, 0.11, 0.12, 0.035), m.dark, [0, 0.06, -0.5]);
  add(Gcyl(0.15, 0.05), m.accent, [0, 0.06, -0.42], ZAXIS);
  // drum magazine
  add(Gcyl(0.17, 0.18), m.panel, [0, -0.13, -0.02], [0, 0, Math.PI / 2]);
  add(Gcyl(0.1, 0.2), m.dark, [0, -0.13, -0.02], [0, 0, Math.PI / 2]);
  add(Gcyl(0.06, 0.21), m.glow, [0, -0.13, -0.02], [0, 0, Math.PI / 2], [1, 1, 1], false);
  // top carry handle & rear vent box
  add(Gtorus(0.16, 0.065), m.steel, [0, 0.33, -0.06], [0, Math.PI / 2, 0], [0.55, 0.7, 0.8]);
  add(rbox(0.24, 0.2, 0.2, 0.055), m.panel, [0, 0.08, 0.25]);
  add(rbox(0.2, 0.06, 0.19, 0.02), m.dark, [0, 0.185, 0.25]);
  add(rbox(0.05, 0.07, 0.16, 0.02), m.glow, [0.12, 0.1, 0.25], [0, 0, 0], [1, 1, 1], false);
  add(rbox(0.2, 0.17, 0.11, 0.045), m.grip, [0, -0.09, 0.13], [0.3, 0, 0]);
  // front blades / horns for boss
  if (boss) {
    for (const sx of [-1, 1]) {
      add(Gcyl(0.055, 0.28), m.steel, [sx * 0.24, 0.16, -0.46], [0.18, 0, sx * -0.42]);
      add(WG.cone, m.accent, [sx * 0.31, 0.26, -0.53], [0.18, 0, sx * -0.42], [0.075, 0.3, 0.075]);
      add(Gcyl(0.045, 0.22), m.metal || m.steel, [sx * 0.2, 0.23, -0.1], [0.25, 0, sx * 0.55]);
    }
    add(WG.cone, m.accent, [0, 0.39, -0.2], [0.2, 0, 0], [0.065, 0.24, 0.065]);
  }
  g.scale.setScalar(s);
  g.userData = { id: boss ? 'boss' : 'heavy', muzzle: new THREE.Vector3(0, 0.07, -1.04), mag: null, pump: null, flashSize: boss ? 0.95 : 0.75 };
  return g;
}

// geometry helpers for cylinders/spheres/torus with exact dimensions
function Gcyl(r, h) { return new THREE.CylinderGeometry(r, r, h, 14); }
function Gball(r) { return new THREE.SphereGeometry(r, 14, 10); }
function Gtorus(r, tube) { return new THREE.TorusGeometry(r, tube, 8, 18); }

// ---------------------------------------------------------------------------
// Public weapon factory
// ---------------------------------------------------------------------------
export function buildWeaponModel(id = 'rifle', opts = {}) {
  let g;
  if (id === 'shotgun') g = buildShotgun(opts.style || 'shotgun');
  else if (id === 'smg') g = buildSmg(opts.style || 'smg');
  else if (id === 'marksman') g = buildMarksman(opts.style || 'trooper');
  else if (id === 'heavy') g = buildHeavyWeapon(opts.style || 'heavy', false);
  else if (id === 'boss') g = buildHeavyWeapon(opts.style || 'boss', true);
  else g = buildRifle(opts.style || 'rifle');
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !!opts.castShadow;
      o.receiveShadow = false;
    }
  });
  return g;
}

export function getEnemyWeapon(type) {
  if (type === 'trooper') return { model: buildWeaponModel('marksman'), muzzle: [0, 0.09, -1.41], scale: 0.8 };
  if (type === 'heavy') return { model: buildWeaponModel('heavy'), muzzle: [0, 0.07, -1.04], scale: 0.85 };
  if (type === 'boss') return { model: buildWeaponModel('boss'), muzzle: [0, 0.07, -1.04 * 1.16], scale: 0.88 };
  return { model: buildWeaponModel('smg', { style: 'grunt' }), muzzle: [0, 0.085, -0.745], scale: 0.9 };
}

// ---------------------------------------------------------------------------
// First-person overlay viewmodel (weapon + arms), rendered in its own scene
// ---------------------------------------------------------------------------
function viewMaterial(color, roughness = 0.65, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

export function createViewModel(weaponId) {
  const p = PALETTES.player;
  const root = new THREE.Group();
  root.name = `viewmodel-${weaponId}`;

  const weaponPivot = new THREE.Group();
  root.add(weaponPivot);

  const weapon = buildWeaponModel(weaponId);
  weaponPivot.add(weapon);

  // arms & gloves
  const sleeveMat = viewMaterial(p.primary, 0.68, 0.05);
  const sleeveDark = viewMaterial(p.primaryDark, 0.7, 0.05);
  const cuffMat = viewMaterial(p.cream || p.secondary, 0.62, 0.06);
  const gloveMat = viewMaterial(0x1b2432, 0.72, 0.08);
  const gloveAccent = viewMaterial(p.accent, 0.55, 0.1);
  const padMat = viewMaterial(p.secondary, 0.5, 0.15);

  const addArm = (parent, geo, mat, pos, rot = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    parent.add(mesh);
    return mesh;
  };

  // Right (trigger) hand — wraps grip; forearm recedes toward the bottom-right edge
  const rightArm = new THREE.Group();
  weaponPivot.add(rightArm);
  addArm(rightArm, rbox(0.105, 0.125, 0.145, 0.045), gloveMat, [-0.006, 0.135, 0.19], [0.3, 0, 0]);
  addArm(rightArm, rbox(0.045, 0.085, 0.1, 0.02), gloveAccent, [0.058, 0.12, 0.165], [0.3, 0, 0.1]);
  addArm(rightArm, rbox(0.035, 0.085, 0.09, 0.016), gloveMat, [-0.058, 0.105, 0.15], [0.45, 0, -0.15]);
  addArm(rightArm, rbox(0.12, 0.12, 0.12, 0.045), sleeveMat, [0.075, 0.185, 0.27], [0.52, 0.1, -0.25]);
  addArm(rightArm, rbox(0.135, 0.135, 0.42, 0.06), sleeveMat, [0.19, 0.2, 0.42], [0.3, 0.2, -0.62]);
  addArm(rightArm, rbox(0.142, 0.045, 0.16, 0.02), padMat, [0.13, 0.15, 0.33], [0.42, 0.16, -0.45]);

  // Left (support) hand — cradles the fore-end; sleeve drops toward bottom-left
  const leftArm = new THREE.Group();
  leftArm.name = 'leftArm';
  weaponPivot.add(leftArm);
  const supportZ = weaponId === 'shotgun' ? -0.4 : weaponId === 'smg' ? -0.34 : weaponId === 'rifle' ? -0.44 : -0.34;
  addArm(leftArm, rbox(0.115, 0.085, 0.17, 0.04), gloveMat, [0.005, -0.045, supportZ + 0.04], [-0.35, 0.12, 0.12]);
  addArm(leftArm, rbox(0.08, 0.03, 0.12, 0.014), gloveAccent, [0.005, -0.005, supportZ + 0.02], [-0.35, 0.12, 0.12]);
  addArm(leftArm, rbox(0.04, 0.055, 0.14, 0.02), gloveMat, [-0.052, 0.0, supportZ + 0.02], [-0.2, 0.15, 0.5]);
  addArm(leftArm, rbox(0.05, 0.045, 0.13, 0.02), gloveMat, [0.058, 0.0, supportZ + 0.02], [-0.2, -0.15, -0.65]);
  addArm(leftArm, rbox(0.115, 0.115, 0.12, 0.045), sleeveDark, [-0.035, -0.115, supportZ + 0.14], [-0.5, 0.25, 0.45]);
  addArm(leftArm, rbox(0.125, 0.125, 0.38, 0.055), sleeveDark, [-0.16, -0.25, supportZ + 0.31], [-0.48, 0.4, 0.7]);
  addArm(leftArm, rbox(0.05, 0.13, 0.14, 0.02), padMat, [-0.09, -0.185, supportZ + 0.2], [-0.48, 0.34, 0.6]);

  // Muzzle flash sprite (additive, hidden until firing)
  const flashTex = starTexture();
  const flashMat = new THREE.SpriteMaterial({
    map: flashTex, color: 0xffe2a0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0, toneMapped: false,
  });
  const muzzle = weapon.userData.muzzle.clone();
  const flash = new THREE.Sprite(flashMat);
  flash.position.copy(muzzle).add(new THREE.Vector3(0, 0, -0.06));
  flash.scale.setScalar(0.01);
  flash.renderOrder = 20;
  weaponPivot.add(flash);

  // smg/rifle weapon specific scaling for best screen framing
  const cfg = {
    rifle: { scale: 0.78, pos: [0.29, -0.27, -0.52] },
    shotgun: { scale: 0.8, pos: [0.29, -0.27, -0.5] },
    smg: { scale: 0.8, pos: [0.27, -0.25, -0.46] },
  }[weaponId] || { scale: 0.8, pos: [0.29, -0.27, -0.52] };
  weaponPivot.scale.setScalar(cfg.scale);

  return {
    id: weaponId,
    root,
    weaponPivot,
    weapon,
    rightArm,
    leftArm,
    mag: weapon.userData.mag,
    pump: weapon.userData.pump,
    muzzle,
    flash,
    flashMat,
    basePos: new THREE.Vector3(...cfg.pos),
    baseRot: new THREE.Euler(0.015, 0.035, 0),
    adsPos: new THREE.Vector3(
      weaponId === 'shotgun' ? 0.0 : 0.0,
      weaponId === 'shotgun' ? -0.212 : weaponId === 'smg' ? -0.238 : -0.234,
      weaponId === 'shotgun' ? -0.62 : weaponId === 'smg' ? -0.488 : -0.46,
    ),
    adsRot: new THREE.Euler(0, 0, 0),
    scale: cfg.scale,
    supportZ,
  };
}
