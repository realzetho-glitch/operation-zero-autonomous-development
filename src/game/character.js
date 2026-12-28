import * as THREE from 'three';
import { PALETTES, ENEMY_TYPES } from './config.js';
import { rbox, clamp, lerp, damp, smoothstep, TAU } from './utils.js';

// ---------------------------------------------------------------------------
// OPERATION ZERO — procedural stylized hero & enemy rigs
// Every character is assembled from smooth, chunky, toy-like shapes with a
// fully code-driven animation rig (idle / walk / run / jump / aim / fire / reload).
// ---------------------------------------------------------------------------

function std(color, roughness = 0.72, metalness = 0.05, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function glowMat(color, intensity = 2.2) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.3,
    metalness: 0.1,
    toneMapped: false,
  });
}

function makeMaterials(p) {
  const m = {
    primary: std(p.primary, 0.62, 0.08),
    primaryDark: std(p.primaryDark, 0.66, 0.08),
    secondary: std(p.secondary, 0.58, 0.12),
    accent: std(p.accent, 0.55, 0.12),
    dark: std(p.dark, 0.7, 0.15),
    pants: std(p.pants, 0.78, 0.03),
    boots: std(p.boots, 0.62, 0.1),
    skin: std(p.skin, 0.78, 0.0),
    skinShade: std(new THREE.Color(p.skin).multiplyScalar(0.78).getHex(), 0.8, 0.0),
    hair: std(p.hair, 0.82, 0.0),
    hairHi: std(new THREE.Color(p.hair).lerp(new THREE.Color(0xffffff), 0.14).getHex(), 0.8, 0.0),
    metal: std(p.metal, 0.34, 0.72),
    rubber: std(0x13161d, 0.88, 0.02),
    glow: glowMat(p.glow, 2.4),
    glass: new THREE.MeshStandardMaterial({
      color: p.glass, emissive: p.glass, emissiveIntensity: 1.25, roughness: 0.18,
      metalness: 0.35, transparent: true, opacity: 0.9,
    }),
    eyeWhite: std(0xf8f3e8, 0.35, 0, { emissive: 0x554433, emissiveIntensity: 0.15 }),
    eyeDark: std(0x17141a, 0.25, 0.1),
    mouth: std(0x6e3f38, 0.8, 0),
  };
  m.all = Object.values(m).filter((x) => x && x.isMaterial);
  return m;
}

function add(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], cast = true) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = cast;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

// Shared low-overhead primitive geometries (scaled per mesh)
const G = {};
function initGeos() {
  if (G.ball) return;
  G.ball = new THREE.SphereGeometry(1, 16, 12);
  G.ballLo = new THREE.SphereGeometry(1, 10, 8);
  G.cyl = new THREE.CylinderGeometry(1, 1, 1, 12);
  G.cylLo = new THREE.CylinderGeometry(1, 1, 1, 8);
  G.cylOpen = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
  G.cone = new THREE.ConeGeometry(1, 1, 10);
  G.coneLo = new THREE.ConeGeometry(1, 1, 6);
  G.ico = new THREE.IcosahedronGeometry(1, 0);
  G.torus = new THREE.TorusGeometry(1, 0.16, 8, 18);
  G.halfBall = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
}

function buildLeg(side, r) {
  const { mats, parts, cfg } = r;
  const { hips } = parts;
  const hip = new THREE.Group();
  hip.position.set(side * 0.145, -0.02, 0);
  hips.add(hip);
  const thighW = 0.21 * cfg.bulk;
  const calfW = 0.185 * cfg.bulk;
  add(hip, rbox(thighW, 0.45, 0.23 * cfg.bulk, 0.09), mats.pants, [0, -0.21, 0]);
  // thigh utility strap & armor plate
  add(hip, rbox(thighW + 0.025, 0.075, 0.245 * cfg.bulk, 0.03), mats.dark, [0, -0.22, 0], [0, 0, 0], [1, 1, 1], false);
  add(hip, rbox(thighW * 0.82, 0.2, 0.055, 0.025), mats.accent, [side * 0.035, -0.19, -0.115 * cfg.bulk]);
  add(hip, rbox(0.085, 0.14, 0.19 * cfg.bulk, 0.035), mats.secondary, [side * (thighW * 0.52), -0.22, 0.02]);

  const knee = new THREE.Group();
  knee.position.set(0, -0.44, 0);
  hip.add(knee);
  add(knee, rbox(calfW, 0.22, 0.2 * cfg.bulk, 0.075), mats.pants, [0, -0.02, 0]);
  // chunky knee pad
  add(knee, rbox(calfW + 0.035, 0.17, 0.11, 0.065), mats.secondary, [0, 0.0, -0.095 * cfg.bulk]);
  add(knee, rbox(calfW * 0.55, 0.07, 0.05, 0.02), mats.accent, [0, 0.01, -0.15 * cfg.bulk]);
  // shin / boot shaft
  add(knee, rbox(calfW * 0.9, 0.28, 0.19 * cfg.bulk, 0.07), mats.boots, [0, -0.27, 0.01]);
  add(knee, rbox(0.055, 0.22, 0.05, 0.02), mats.accent, [side * 0.055, -0.26, -0.09]);

  const boot = new THREE.Group();
  boot.position.set(0, -0.46, 0);
  knee.add(boot);
  add(boot, rbox(0.225 * cfg.bulk, 0.17, 0.39, 0.075), mats.boots, [0, 0.0, -0.07]);
  add(boot, rbox(0.24 * cfg.bulk, 0.065, 0.41, 0.025), mats.dark, [0, -0.078, -0.07]);
  add(boot, rbox(0.2 * cfg.bulk, 0.085, 0.14, 0.035), mats.secondary, [0, 0.04, -0.22]);
  add(boot, rbox(0.23 * cfg.bulk, 0.045, 0.06, 0.015), mats.accent, [0, 0.045, -0.015]);

  if (side > 0) {
    parts.legR = hip;
    parts.kneeR = knee;
    parts.bootR = boot;
  } else {
    parts.legL = hip;
    parts.kneeL = knee;
    parts.bootL = boot;
  }
}

function buildArm(side, r) {
  const { mats, parts, cfg } = r;
  const { torso } = parts;
  const shoulder = new THREE.Group();
  shoulder.position.set(side * 0.37 * cfg.bulk, 0.51, 0);
  torso.add(shoulder);

  // Pauldron — slightly oversized for a heroic silhouette
  const pw = 0.235 * cfg.bulk;
  add(shoulder, rbox(pw, 0.2, 0.27 * cfg.bulk, 0.095), mats.primary, [side * 0.025, 0.055, 0]);
  add(shoulder, rbox(pw * 0.86, 0.075, 0.24 * cfg.bulk, 0.035), mats.secondary, [side * 0.04, 0.155, 0]);
  add(shoulder, rbox(0.065, 0.1, 0.2 * cfg.bulk, 0.025), mats.accent, [side * (pw * 0.52), 0.06, 0]);
  // upper arm
  add(shoulder, rbox(0.17 * cfg.bulk, 0.32, 0.185 * cfg.bulk, 0.075), mats.primaryDark, [0, -0.16, 0]);

  const elbow = new THREE.Group();
  elbow.position.set(0, -0.32, 0);
  shoulder.add(elbow);
  add(elbow, rbox(0.17 * cfg.bulk, 0.1, 0.185 * cfg.bulk, 0.045), mats.accent, [0, 0.0, 0]);
  add(elbow, rbox(0.15 * cfg.bulk, 0.28, 0.16 * cfg.bulk, 0.065), mats.primary, [0, -0.15, 0]);
  add(elbow, rbox(0.165 * cfg.bulk, 0.075, 0.17 * cfg.bulk, 0.03), mats.dark, [0, -0.255, 0]);
  // glove — slightly oversized stylized fist
  const hand = new THREE.Group();
  hand.position.set(0, -0.32, 0);
  elbow.add(hand);
  add(hand, rbox(0.155, 0.15, 0.17, 0.06), mats.dark, [0, 0, -0.015]);
  add(hand, rbox(0.07, 0.1, 0.12, 0.035), mats.accent, [side * -0.085, 0.03, -0.04], [0, 0, side * 0.25]);
  add(hand, rbox(0.07, 0.085, 0.11, 0.03), mats.secondary, [side * -0.06, -0.075, -0.07], [0.5, 0, 0]);

  if (side > 0) {
    parts.armR = shoulder;
    parts.elbowR = elbow;
    parts.handR = hand;
  } else {
    parts.armL = shoulder;
    parts.elbowL = elbow;
    parts.handL = hand;
  }
}

function buildFace(r) {
  const { mats, parts } = r;
  const head = parts.head;
  // sculpted rounded head
  add(head, rbox(0.335, 0.37, 0.335, 0.14), mats.skin, [0, 0.055, 0]);
  add(head, rbox(0.23, 0.13, 0.24, 0.065), mats.skin, [0, -0.075, -0.045]); // jaw
  add(head, G.ball, mats.skin, [0, 0.04, -0.165], [0, 0, 0], [0.052, 0.062, 0.06]); // nose
  add(head, G.ball, mats.skin, [0.18, 0.065, 0.015], [0, 0, 0], [0.045, 0.075, 0.04]); // ears
  add(head, G.ball, mats.skin, [-0.18, 0.065, 0.015], [0, 0, 0], [0.045, 0.075, 0.04]);
  // friendly stylized eyes
  for (const s of [-1, 1]) {
    add(head, G.ball, mats.eyeWhite, [s * 0.077, 0.085, -0.162], [0, 0, s * -0.08], [0.062, 0.045, 0.028], false);
    add(head, G.ball, mats.eyeDark, [s * 0.073, 0.087, -0.182], [0, 0, 0], [0.029, 0.034, 0.016], false);
    add(head, G.ball, mats.eyeWhite, [s * 0.062, 0.1, -0.194], [0, 0, 0], [0.009, 0.009, 0.006], false);
    // eyebrows — confident slant
    add(head, rbox(0.092, 0.026, 0.032, 0.012), mats.hair, [s * 0.077, 0.143, -0.166], [0, 0, s * -0.16], [1, 1, 1], false);
  }
  add(head, rbox(0.08, 0.022, 0.028, 0.01), mats.mouth, [0, -0.064, -0.166], [0.08, 0, 0], [1, 1, 1], false);
  add(head, rbox(0.1, 0.025, 0.04, 0.01), mats.skinShade, [0, -0.03, -0.17], [0.05, 0, 0], [1, 1, 0.5], false); // upper lip shadow
}

function buildVanguard(r) {
  const { mats, parts } = r;
  const { torso, head, hips, armR, armL, body } = parts;
  // --- signature swept quiff hair (stylized, sculpted from soft volumes) ---
  add(head, G.ball, mats.hair, [0, 0.17, 0.03], [0, 0, 0], [0.185, 0.15, 0.19]);
  add(head, rbox(0.345, 0.14, 0.16, 0.055), mats.hair, [0, 0.13, 0.105]);
  add(head, rbox(0.05, 0.14, 0.12, 0.02), mats.hair, [0.165, 0.065, 0.02]);
  add(head, rbox(0.05, 0.14, 0.12, 0.02), mats.hair, [-0.165, 0.065, 0.02]);
  // quiff: big front swoop + secondary locks
  add(head, G.ball, mats.hairHi, [0.015, 0.275, -0.085], [-0.32, 0, -0.12], [0.19, 0.115, 0.19]);
  add(head, G.ball, mats.hair, [-0.085, 0.265, -0.045], [-0.15, 0.2, 0.42], [0.115, 0.1, 0.16]);
  add(head, G.ball, mats.hairHi, [0.095, 0.25, -0.05], [-0.2, -0.1, -0.35], [0.105, 0.09, 0.15]);
  add(head, G.cone, mats.hair, [0.075, 0.285, -0.185], [-0.95, 0.15, -0.32], [0.075, 0.19, 0.075]);
  add(head, G.cone, mats.hairHi, [-0.06, 0.295, -0.165], [-0.95, 0.1, 0.28], [0.065, 0.17, 0.065]);

  // --- tactical headset with boom mic & glowing antenna tip ---
  add(head, G.cyl, mats.dark, [0.19, 0.07, 0.02], [0, 0, Math.PI / 2], [0.085, 0.065, 0.085]);
  add(head, G.torus, mats.accent, [0.224, 0.07, 0.02], [0, Math.PI / 2, 0], [0.075, 0.075, 0.075], false);
  add(head, G.ball, mats.glow, [0.228, 0.07, 0.02], [0, 0, 0], [0.032, 0.032, 0.032], false);
  add(head, rbox(0.028, 0.028, 0.2, 0.01), mats.dark, [0.17, -0.02, -0.09], [0, -0.35, 0]);
  add(head, rbox(0.028, 0.028, 0.11, 0.01), mats.dark, [0.105, -0.055, -0.185], [0, 0.55, 0]);
  add(head, G.ball, mats.accent, [0.065, -0.065, -0.22], [0, 0, 0], [0.035, 0.03, 0.035], false);
  add(head, G.cyl, mats.metal, [0.2, 0.23, 0.09], [0.1, 0, -0.08], [0.012, 0.2, 0.012], false);
  add(head, G.ball, mats.glow, [0.208, 0.335, 0.1], [0, 0, 0], [0.022, 0.022, 0.022], false);

  // --- scarf / neck gaiter with flowing tail ---
  add(torso, G.torus, mats.accent, [0, 0.6, -0.01], [Math.PI / 2, 0, 0], [0.185, 0.17, 0.26]);
  const scarfTail = add(torso, rbox(0.17, 0.42, 0.045, 0.025), mats.accent, [-0.12, 0.39, 0.25], [0.25, 0.1, 0.12]);
  add(scarfTail, rbox(0.17, 0.04, 0.05, 0.015), mats.secondary, [0, -0.19, 0], [0, 0, 0], [1, 1, 1], false);
  add(scarfTail, rbox(0.17, 0.04, 0.05, 0.015), mats.secondary, [0, -0.11, 0], [0, 0, 0], [1, 0.7, 1], false);
  parts.scarfTail = scarfTail;

  // --- hero chest rig ---
  add(torso, rbox(0.5, 0.34, 0.14, 0.075), mats.secondary, [0, 0.36, -0.155]);
  add(torso, rbox(0.15, 0.31, 0.05, 0.025), mats.primary, [0, 0.36, -0.218]);
  add(torso, G.cyl, mats.metal, [0, 0.45, -0.23], [Math.PI / 2, 0, 0], [0.055, 0.035, 0.055]);
  add(torso, G.ball, mats.glow, [0, 0.45, -0.25], [0, 0, 0], [0.035, 0.035, 0.02], false);
  add(torso, rbox(0.1, 0.1, 0.035, 0.02), mats.accent, [-0.165, 0.36, -0.228], [0, 0, 0], [1, 1, 1], false);
  // crossed straps
  add(torso, rbox(0.07, 0.6, 0.04, 0.02), mats.dark, [0.07, 0.34, -0.21], [0, 0, -0.58], [1, 1, 1], false);
  add(torso, rbox(0.06, 0.6, 0.04, 0.02), mats.accent, [-0.02, 0.34, -0.215], [0, 0, 0.55], [1, 1, 1], false);
  // belt gear
  add(hips, rbox(0.5, 0.085, 0.34, 0.04), mats.dark, [0, 0.13, 0]);
  add(hips, rbox(0.13, 0.11, 0.06, 0.03), mats.metal, [0, 0.13, -0.18], [0, 0, 0], [1, 1, 1], false);
  add(hips, G.ball, mats.glow, [0, 0.13, -0.215], [0, 0, 0], [0.03, 0.03, 0.015], false);
  for (const s of [-1, 1]) {
    add(hips, rbox(0.13, 0.16, 0.11, 0.035), mats.secondary, [s * 0.2, 0.03, -0.13]);
    add(hips, rbox(0.11, 0.15, 0.1, 0.035), mats.accent, [s * 0.25, 0.02, 0.07]);
  }
  // side thigh holster
  add(parts.legR, rbox(0.12, 0.25, 0.17, 0.04), mats.dark, [0.135, -0.24, 0.0]);
  add(parts.legR, rbox(0.07, 0.12, 0.09, 0.025), mats.metal, [0.17, -0.19, -0.02]);

  // --- backpack: field pack, rolled mat, energy cell ---
  const pack = new THREE.Group();
  pack.position.set(0, 0.35, 0.235);
  torso.add(pack);
  add(pack, rbox(0.42, 0.45, 0.22, 0.085), mats.primaryDark, [0, 0, 0]);
  add(pack, rbox(0.38, 0.16, 0.08, 0.04), mats.primary, [0, -0.06, -0.12]);
  add(pack, rbox(0.36, 0.12, 0.15, 0.055), mats.secondary, [0, 0.255, 0.0]);
  add(pack, G.cyl, mats.dark, [0, 0.33, 0.0], [0, 0, Math.PI / 2], [0.065, 0.38, 0.065]);
  add(pack, rbox(0.34, 0.06, 0.18, 0.025), mats.accent, [0, 0.3, 0.0]);
  add(pack, G.cyl, mats.metal, [0.205, 0.02, 0.03], [0, 0, 0], [0.06, 0.3, 0.06]);
  add(pack, G.cyl, mats.dark, [0.205, 0.18, 0.03], [0, 0, 0], [0.07, 0.05, 0.07]);
  add(pack, rbox(0.038, 0.2, 0.04, 0.015), mats.glow, [0.207, 0.0, 0.072], [0, 0, 0], [1, 1, 1], false);
  add(pack, rbox(0.13, 0.17, 0.1, 0.04), mats.secondary, [-0.17, -0.1, 0.085]);

  // --- asymmetric shoulder armor: vanguard emblem on left, orange plate on right ---
  add(armR, rbox(0.12, 0.036, 0.24, 0.018), mats.accent, [0.075, 0.19, 0], [0, 0, -0.15], [1, 1, 1], false);
  add(armR, G.ball, mats.glow, [0.09, 0.17, -0.13], [0, 0, 0], [0.03, 0.03, 0.02], false);
  add(armL, rbox(0.16, 0.11, 0.04, 0.02), mats.secondary, [-0.02, 0.04, -0.145], [0, 0, 0], [1, 1, 1], false);
  add(armL, rbox(0.1, 0.025, 0.02, 0.008), mats.glow, [-0.02, 0.04, -0.17], [0, 0, 0.78], [1, 1, 1], false);
  add(armL, rbox(0.1, 0.025, 0.02, 0.008), mats.glow, [-0.02, 0.04, -0.17], [0, 0, -0.78], [1, 1, 1], false);

  // glowing teal boot soles trim + hip plate
  add(parts.legR, rbox(0.07, 0.1, 0.04, 0.02), mats.glow, [0.09, -0.05, -0.125], [0, 0, 0], [1, 1, 1], false);
  add(parts.legL, rbox(0.07, 0.1, 0.04, 0.02), mats.glow, [-0.09, -0.05, -0.125], [0, 0, 0], [1, 1, 1], false);

  // chest rank bars
  add(torso, rbox(0.09, 0.025, 0.035, 0.01), mats.accent, [0.13, 0.31, -0.237], [0, 0, 0], [1, 1, 1], false);
  add(torso, rbox(0.065, 0.025, 0.035, 0.01), mats.accent, [0.117, 0.28, -0.237], [0, 0, 0], [1, 1, 1], false);
}

function buildGrunt(r) {
  const { mats, parts } = r;
  const { torso, head, hips, armR, armL } = parts;
  // domed war helmet
  add(head, G.ball, mats.primary, [0, 0.17, 0.02], [0, 0, 0], [0.21, 0.2, 0.215]);
  add(head, rbox(0.4, 0.09, 0.17, 0.04), mats.primaryDark, [0, 0.115, -0.125]);
  add(head, rbox(0.06, 0.2, 0.12, 0.025), mats.primaryDark, [0.195, 0.04, 0.02]);
  add(head, rbox(0.06, 0.2, 0.12, 0.025), mats.primaryDark, [-0.195, 0.04, 0.02]);
  // war paint & angry glowing eye slits behind a dark visor plate
  add(head, rbox(0.3, 0.1, 0.065, 0.03), mats.dark, [0, 0.065, -0.168]);
  add(head, rbox(0.115, 0.036, 0.03, 0.012), mats.glow, [0.074, 0.07, -0.205], [0, 0, -0.24], [1, 1, 1], false);
  add(head, rbox(0.115, 0.036, 0.03, 0.012), mats.glow, [-0.074, 0.07, -0.205], [0, 0, 0.24], [1, 1, 1], false);
  // armored respirator
  add(head, rbox(0.25, 0.13, 0.13, 0.05), mats.primaryDark, [0, -0.055, -0.155]);
  for (const s of [-1, 1]) {
    add(head, G.cyl, mats.metal, [s * 0.085, -0.085, -0.2], [0.35, 0, s * 0.25], [0.047, 0.09, 0.047]);
    add(head, G.cyl, mats.dark, [s * 0.085, -0.102, -0.228], [0.35, 0, s * 0.25], [0.052, 0.025, 0.052], false);
  }
  add(head, rbox(0.07, 0.085, 0.07, 0.025), mats.metal, [0, -0.045, -0.225]);
  add(head, rbox(0.04, 0.04, 0.025, 0.01), mats.glow, [0, -0.045, -0.263], [0, 0, 0], [1, 1, 1], false);
  // swept-back mohawk crest of blades
  const crest = [0.36, 0.33, 0.28, 0.22];
  for (let i = 0; i < 4; i++) {
    add(head, G.coneLo, i % 2 ? mats.accent : mats.primaryDark, [0, 0.34 - i * 0.025, 0.09 - i * 0.085], [-0.35 - i * 0.09, 0, 0], [0.055, crest[i], 0.07]);
  }
  // warpaint stripe & helmet rivets
  add(head, rbox(0.045, 0.24, 0.03, 0.012), mats.accent, [-0.14, 0.15, -0.15], [0.25, 0, 0.15], [1, 1, 1], false);
  add(head, G.ball, mats.metal, [0.18, 0.2, -0.06], [0, 0, 0], [0.025, 0.025, 0.025], false);
  // spiked right pauldron
  add(armR, G.cone, mats.metal, [0.11, 0.22, -0.03], [0, 0, -0.35], [0.065, 0.25, 0.065]);
  add(armR, G.cone, mats.metal, [0.13, 0.19, 0.08], [-0.3, 0, -0.55], [0.055, 0.2, 0.055]);
  add(armR, rbox(0.27, 0.1, 0.29, 0.04), mats.primaryDark, [0.03, 0.14, 0]);
  add(armL, rbox(0.08, 0.19, 0.23, 0.03), mats.primaryDark, [-0.085, 0.09, 0]);
  // scrap chest armor & crossed bandolier
  add(torso, rbox(0.58, 0.2, 0.08, 0.03), mats.primaryDark, [0, 0.4, -0.18]);
  add(torso, rbox(0.36, 0.11, 0.06, 0.025), mats.metal, [0.02, 0.43, -0.21]);
  add(torso, rbox(0.06, 0.62, 0.045, 0.02), mats.dark, [-0.09, 0.33, -0.21], [0, 0, -0.62]);
  for (let i = 0; i < 5; i++) {
    add(torso, G.cyl, mats.accent, [0.14 - i * 0.07, 0.51 - i * 0.085, -0.24], [0, 0, i * 0.2], [0.025, 0.085, 0.025], false);
    add(torso, G.coneLo, mats.metal, [0.14 - i * 0.07, 0.56 - i * 0.085, -0.24], [0, 0, i * 0.2], [0.024, 0.05, 0.024], false);
  }
  // battle skirt / tabard
  add(hips, rbox(0.24, 0.34, 0.045, 0.02), mats.primary, [0, -0.13, -0.175], [0.08, 0, 0]);
  add(hips, rbox(0.27, 0.32, 0.05, 0.02), mats.primaryDark, [0, -0.12, 0.18], [-0.12, 0, 0]);
  add(hips, rbox(0.26, 0.05, 0.055, 0.015), mats.accent, [0, -0.28, 0.195], [-0.12, 0, 0], [1, 1, 1], false);
  add(hips, G.ball, mats.metal, [0, 0.13, -0.19], [0, 0, 0], [0.075, 0.075, 0.04]);
  add(hips, rbox(0.15, 0.05, 0.04, 0.015), mats.glow, [0, 0.13, -0.225], [0, 0, 0], [1, 1, 1], false);
  // backpack with trophy skull-ish orb
  add(torso, rbox(0.34, 0.32, 0.2, 0.07), mats.primaryDark, [0, 0.34, 0.24]);
  add(torso, G.ball, mats.metal, [0.13, 0.5, 0.26], [0, 0, 0], [0.09, 0.1, 0.09]);
  add(torso, rbox(0.24, 0.05, 0.06, 0.02), mats.accent, [0, 0.33, 0.35]);
}

function buildTrooper(r) {
  const { mats, parts } = r;
  const { torso, head, hips, armR, armL } = parts;
  // sleek alien-tech helmet
  add(head, rbox(0.37, 0.34, 0.37, 0.15), mats.primary, [0, 0.125, 0]);
  add(head, rbox(0.31, 0.15, 0.1, 0.045), mats.secondary, [0, 0.075, -0.155]);
  add(head, rbox(0.25, 0.06, 0.035, 0.02), mats.glow, [0, 0.085, -0.21], [0, 0, 0], [1, 1, 1], false);
  add(head, rbox(0.08, 0.045, 0.03, 0.015), mats.secondary, [-0.075, 0.088, -0.225], [0, 0, 0], [1, 1, 1], false);
  add(head, rbox(0.085, 0.17, 0.1, 0.04), mats.primaryDark, [0.175, 0.03, -0.07]);
  add(head, rbox(0.085, 0.17, 0.1, 0.04), mats.primaryDark, [-0.175, 0.03, -0.07]);
  add(head, rbox(0.16, 0.105, 0.15, 0.045), mats.dark, [0, -0.045, -0.12]);
  for (const s of [-1, 1]) {
    add(head, rbox(0.035, 0.08, 0.04, 0.012), mats.accent, [s * 0.052, -0.045, -0.2], [0, 0, 0], [1, 1, 1], false);
    add(head, G.cyl, mats.metal, [s * 0.19, 0.04, -0.02], [0, 0, Math.PI / 2], [0.045, 0.035, 0.045], false);
  }
  // tall crest fin
  add(head, rbox(0.055, 0.24, 0.36, 0.035), mats.accent, [0, 0.34, 0.03], [0.12, 0, 0]);
  add(head, rbox(0.07, 0.12, 0.14, 0.035), mats.primaryDark, [0, 0.29, -0.16], [0.45, 0, 0]);
  add(head, rbox(0.035, 0.14, 0.035, 0.015), mats.glow, [0, 0.365, 0.06], [0.12, 0, 0], [1, 1, 1], false);
  // side antenna
  add(head, G.cyl, mats.dark, [-0.2, 0.23, 0.08], [0.1, 0, 0.12], [0.015, 0.27, 0.015], false);
  add(head, G.ball, mats.glow, [-0.218, 0.36, 0.095], [0, 0, 0], [0.03, 0.03, 0.03], false);

  // high collar cowl
  add(torso, G.torus, mats.primaryDark, [0, 0.59, 0], [Math.PI / 2, 0, 0], [0.2, 0.19, 0.26]);
  add(torso, rbox(0.34, 0.18, 0.14, 0.05), mats.primaryDark, [0, 0.55, 0.1]);
  // sleek chest armor with glowing core
  add(torso, rbox(0.5, 0.32, 0.14, 0.08), mats.primaryDark, [0, 0.37, -0.155]);
  add(torso, G.torus, mats.accent, [0, 0.36, -0.235], [0, 0, 0], [0.1, 0.1, 0.08]);
  add(torso, G.ball, mats.glow, [0, 0.36, -0.225], [0, 0, 0], [0.07, 0.07, 0.05], false);
  add(torso, rbox(0.07, 0.52, 0.04, 0.02), mats.accent, [0.17, 0.37, -0.23], [0, 0, 0.1], [1, 1, 1], false);
  add(torso, rbox(0.05, 0.45, 0.04, 0.018), mats.glow, [-0.19, 0.34, -0.19], [0, 0, -0.16], [1, 1, 1], false);
  // armored shoulders with lime trim
  add(armR, rbox(0.28, 0.085, 0.3, 0.045), mats.primaryDark, [0.03, 0.155, 0]);
  add(armR, rbox(0.07, 0.17, 0.26, 0.025), mats.accent, [0.155, 0.09, 0]);
  add(armL, rbox(0.28, 0.085, 0.3, 0.045), mats.primaryDark, [-0.03, 0.155, 0]);
  add(armL, rbox(0.07, 0.17, 0.26, 0.025), mats.accent, [-0.155, 0.09, 0]);
  add(armR, rbox(0.07, 0.08, 0.045, 0.02), mats.glow, [0.02, 0.15, -0.17], [0, 0, 0], [1, 1, 1], false);

  // long coat tails / waist wraps
  const tailR = add(hips, rbox(0.2, 0.58, 0.055, 0.03), mats.primary, [0.12, -0.27, 0.18], [0.14, 0, 0.08]);
  const tailL = add(hips, rbox(0.2, 0.62, 0.055, 0.03), mats.primaryDark, [-0.12, -0.29, 0.18], [0.17, 0, -0.08]);
  add(tailR, rbox(0.2, 0.055, 0.06, 0.02), mats.accent, [0, -0.27, 0], [0, 0, 0], [1, 1, 1], false);
  add(tailL, rbox(0.2, 0.055, 0.06, 0.02), mats.accent, [0, -0.28, 0], [0, 0, 0], [1, 1, 1], false);
  parts.tails = [tailR, tailL];
  add(hips, rbox(0.24, 0.24, 0.055, 0.025), mats.primaryDark, [0, -0.13, -0.175], [0.06, 0, 0]);
  add(hips, rbox(0.5, 0.085, 0.34, 0.04), mats.dark, [0, 0.13, 0]);
  add(hips, G.ball, mats.glow, [0, 0.13, -0.19], [0, 0, 0], [0.045, 0.045, 0.025], false);
  // slim energy pack
  add(torso, rbox(0.36, 0.42, 0.19, 0.07), mats.primaryDark, [0, 0.36, 0.235]);
  add(torso, G.cyl, mats.accent, [0, 0.55, 0.245], [0, 0, Math.PI / 2], [0.055, 0.42, 0.055]);
  for (const s of [-1, 1]) {
    add(torso, rbox(0.035, 0.24, 0.035, 0.015), mats.glow, [s * 0.12, 0.33, 0.34], [0, 0, 0], [1, 1, 1], false);
  }
}

function buildHeavy(r) {
  const { mats, parts } = r;
  const { torso, head, hips, armR, armL, legR, legL, kneeR, kneeL } = parts;
  // hunched fuel tanks & armored hump
  add(torso, rbox(0.56, 0.42, 0.26, 0.08), mats.primaryDark, [0, 0.38, 0.26]);
  for (const s of [-1, 1]) {
    add(torso, G.cyl, mats.metal, [s * 0.19, 0.42, 0.34], [0, 0, 0], [0.115, 0.5, 0.115]);
    add(torso, G.ball, mats.metal, [s * 0.19, 0.67, 0.34], [0, 0, 0], [0.115, 0.09, 0.115]);
    add(torso, G.cyl, mats.accent, [s * 0.19, 0.55, 0.34], [0, 0, 0], [0.12, 0.07, 0.12], false);
    add(torso, G.cyl, mats.dark, [s * 0.19, 0.76, 0.33], [0, 0, 0], [0.055, 0.08, 0.055]);
    add(torso, G.cyl, mats.accent, [s * 0.1, 0.7, 0.1], [0.85, 0, s * 0.3], [0.035, 0.34, 0.035], false);
  }
  // belly reactor
  add(torso, rbox(0.68, 0.3, 0.16, 0.08), mats.secondary, [0, 0.34, -0.165]);
  add(torso, G.cyl, mats.dark, [0, 0.36, -0.24], [Math.PI / 2, 0, 0], [0.16, 0.07, 0.16]);
  add(torso, G.cyl, mats.accent, [0, 0.36, -0.265], [Math.PI / 2, 0, 0], [0.12, 0.05, 0.12]);
  add(torso, G.ball, mats.glow, [0, 0.36, -0.295], [0, 0, 0], [0.085, 0.085, 0.035], false);
  add(torso, rbox(0.74, 0.09, 0.13, 0.035), mats.primary, [0, 0.47, -0.18]);
  add(torso, rbox(0.56, 0.1, 0.14, 0.035), mats.primary, [0, 0.21, -0.12]);
  // bolts
  for (const s of [-1, 1]) {
    add(torso, G.ball, mats.metal, [s * 0.27, 0.47, -0.245], [0, 0, 0], [0.035, 0.035, 0.025], false);
    add(torso, G.ball, mats.metal, [s * 0.27, 0.24, -0.245], [0, 0, 0], [0.035, 0.035, 0.025], false);
  }
  // tiny armoured helmet recessed in huge collar
  add(torso, rbox(0.46, 0.18, 0.36, 0.07), mats.primary, [0, 0.63, 0.03]);
  add(head, rbox(0.3, 0.27, 0.31, 0.12), mats.primaryDark, [0, 0.1, 0]);
  add(head, rbox(0.25, 0.075, 0.05, 0.025), mats.glow, [0, 0.105, -0.165], [0, 0, 0], [1, 1, 1], false);
  add(head, rbox(0.24, 0.04, 0.06, 0.02), mats.dark, [0, 0.15, -0.165], [0, 0, 0], [1, 1, 1], false);
  add(head, rbox(0.22, 0.09, 0.12, 0.04), mats.metal, [0, 0.0, -0.11]);
  for (const s of [-1, 1]) {
    add(head, rbox(0.07, 0.11, 0.12, 0.03), mats.metal, [s * 0.13, 0.07, -0.12]);
    add(head, G.cyl, mats.metal, [s * 0.1, -0.02, -0.19], [0.3, 0, 0], [0.035, 0.08, 0.035]);
  }
  // gigantic pauldrons with hazard plates
  for (const [arm, s] of [[armR, 1], [armL, -1]]) {
    add(arm, rbox(0.34, 0.27, 0.38, 0.1), mats.primary, [s * 0.045, 0.09, 0]);
    add(arm, rbox(0.3, 0.09, 0.35, 0.04), mats.secondary, [s * 0.06, 0.215, 0]);
    add(arm, rbox(0.09, 0.2, 0.33, 0.035), mats.accent, [s * 0.17, 0.08, 0]);
    add(arm, rbox(0.13, 0.05, 0.16, 0.02), mats.glow, [s * 0.1, 0.21, -0.11], [0, 0, 0], [1, 1, 1], false);
  }
  // extra forearm armor
  for (const elbow of [parts.elbowR, parts.elbowL]) {
    add(elbow, rbox(0.2, 0.2, 0.21, 0.07), mats.secondary, [0, -0.14, 0]);
    add(elbow, rbox(0.21, 0.06, 0.22, 0.025), mats.accent, [0, -0.22, 0]);
  }
  // heavy waist plates & thick thigh guards
  add(hips, rbox(0.62, 0.14, 0.4, 0.06), mats.dark, [0, 0.1, 0]);
  add(hips, rbox(0.26, 0.3, 0.06, 0.03), mats.primary, [0, -0.11, -0.18]);
  add(hips, rbox(0.14, 0.11, 0.05, 0.025), mats.glow, [0, -0.08, -0.225], [0, 0, 0], [1, 1, 1], false);
  for (const [leg, s] of [[legR, 1], [legL, -1]]) {
    add(leg, rbox(0.25, 0.26, 0.27, 0.08), mats.secondary, [s * 0.035, -0.2, 0]);
    add(leg, rbox(0.18, 0.085, 0.045, 0.02), mats.accent, [s * 0.04, -0.2, -0.14]);
    add(leg, rbox(0.25, 0.08, 0.27, 0.03), mats.dark, [s * 0.03, -0.32, 0]);
  }
  for (const knee of [kneeR, kneeL]) {
    add(knee, rbox(0.25, 0.2, 0.14, 0.07), mats.primary, [0, 0.0, -0.1]);
    add(knee, rbox(0.12, 0.12, 0.06, 0.03), mats.metal, [0, -0.01, -0.17]);
    add(knee, rbox(0.23, 0.2, 0.23, 0.07), mats.secondary, [0, -0.23, 0.0]);
  }
}

function buildBoss(r) {
  const { mats, parts } = r;
  const { torso, head, hips, armR, armL, legR, legL, kneeR, kneeL } = parts;
  // crown of twisted horns
  add(head, rbox(0.34, 0.33, 0.36, 0.13), mats.secondary, [0, 0.11, 0]);
  add(head, rbox(0.39, 0.1, 0.39, 0.04), mats.metal, [0, 0.2, 0], [0.08, 0, 0]);
  add(head, rbox(0.3, 0.12, 0.12, 0.05), mats.primary, [0, 0.04, -0.155]);
  add(head, rbox(0.095, 0.032, 0.035, 0.012), mats.glow, [0.078, 0.09, -0.215], [0, 0, -0.3], [1, 1, 1], false);
  add(head, rbox(0.095, 0.032, 0.035, 0.012), mats.glow, [-0.078, 0.09, -0.215], [0, 0, 0.3], [1, 1, 1], false);
  add(head, rbox(0.28, 0.15, 0.14, 0.055), mats.primaryDark, [0, -0.055, -0.145]);
  for (const s of [-1, 1]) {
    add(head, rbox(0.035, 0.11, 0.035, 0.012), mats.glow, [s * 0.075, -0.055, -0.22], [0, 0, 0], [1, 1, 1], false);
    add(head, G.cyl, mats.metal, [s * 0.13, -0.06, -0.16], [0.4, 0, s * 0.35], [0.04, 0.11, 0.04]);
    // main horns: three tapering segments curving up and outward
    add(head, G.cyl, mats.metal, [s * 0.24, 0.3, 0.01], [0.05, 0, s * 0.55], [0.075, 0.25, 0.075]);
    add(head, G.cyl, mats.metal, [s * 0.36, 0.45, -0.01], [0.05, 0, s * 0.25], [0.055, 0.23, 0.055]);
    add(head, G.cone, mats.glow, [s * 0.39, 0.62, -0.03], [0.12, 0, s * -0.25], [0.052, 0.23, 0.052]);
    add(head, G.coneLo, mats.metal, [s * 0.16, 0.28, 0.04], [0.1, 0, s * 0.15], [0.045, 0.23, 0.045]);
  }
  add(head, G.cone, mats.glow, [0, 0.41, 0.04], [0.08, 0, 0], [0.055, 0.28, 0.055]);
  add(head, G.ball, mats.glow, [0, 0.23, -0.185], [0, 0, 0], [0.045, 0.06, 0.03], false);
  // spiked collar
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI - Math.PI / 2;
    add(torso, G.coneLo, mats.metal, [Math.cos(a) * 0.36, 0.63, 0.06 + Math.sin(a) * 0.3], [Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55], [0.065, 0.28, 0.065]);
  }
  add(torso, rbox(0.56, 0.2, 0.4, 0.09), mats.primaryDark, [0, 0.56, 0.04]);
  // obsidian cuirass + glowing core
  add(torso, rbox(0.68, 0.42, 0.18, 0.09), mats.secondary, [0, 0.37, -0.17]);
  add(torso, G.torus, mats.metal, [0, 0.38, -0.27], [0, 0, 0], [0.14, 0.14, 0.14]);
  add(torso, G.ball, mats.glow, [0, 0.38, -0.265], [0, 0, 0], [0.105, 0.105, 0.055], false);
  for (const s of [-1, 1]) {
    add(torso, rbox(0.075, 0.38, 0.07, 0.025), mats.metal, [s * 0.25, 0.36, -0.245], [0, 0, s * 0.16]);
    add(torso, rbox(0.035, 0.3, 0.035, 0.015), mats.glow, [s * 0.25, 0.36, -0.285], [0, 0, s * 0.16], [1, 1, 1], false);
  }
  add(torso, rbox(0.5, 0.1, 0.16, 0.04), mats.metal, [0, 0.18, -0.15]);
  // massive spiked pauldrons
  for (const [arm, s] of [[armR, 1], [armL, -1]]) {
    add(arm, rbox(0.38, 0.28, 0.42, 0.1), mats.primaryDark, [s * 0.05, 0.1, 0]);
    add(arm, rbox(0.34, 0.08, 0.4, 0.04), mats.metal, [s * 0.07, 0.23, 0]);
    add(arm, rbox(0.08, 0.24, 0.37, 0.03), mats.accent, [s * 0.21, 0.09, 0]);
    add(arm, G.cone, mats.metal, [s * 0.12, 0.38, -0.02], [0, 0, -s * 0.3], [0.085, 0.34, 0.085]);
    add(arm, G.cone, mats.metal, [s * 0.18, 0.3, 0.14], [-0.35, 0, -s * 0.55], [0.06, 0.26, 0.06]);
    add(arm, G.cone, mats.glow, [s * 0.14, 0.3, -0.16], [0.4, 0, -s * 0.4], [0.045, 0.2, 0.045]);
  }
  // armoured gauntlets
  for (const elbow of [parts.elbowR, parts.elbowL]) {
    add(elbow, rbox(0.2, 0.24, 0.22, 0.075), mats.secondary, [0, -0.14, 0]);
    add(elbow, rbox(0.21, 0.06, 0.23, 0.025), mats.metal, [0, -0.05, 0]);
    add(elbow, rbox(0.05, 0.16, 0.04, 0.015), mats.glow, [0, -0.14, -0.125], [0, 0, 0], [1, 1, 1], false);
  }
  // tattered cape strips that flow behind
  for (let i = 0; i < 3; i++) {
    const strip = add(torso, rbox(0.24, 1.0 - i * 0.12, 0.05, 0.025), i === 1 ? mats.primary : mats.primaryDark, [(i - 1) * 0.23, 0.04, 0.28 + Math.abs(i - 1) * 0.02], [0.16, 0, (i - 1) * -0.08]);
    add(strip, rbox(0.235, 0.06, 0.055, 0.02), mats.accent, [0, -(0.47 - i * 0.06), 0], [0, 0, 0], [1, 1, 1], false);
    add(strip, rbox(0.1, 0.16, 0.055, 0.02), mats.glow, [(i - 1) * 0.03, 0.05, 0.005], [0, 0, 0.3], [1, 1, 1], false);
  }
  // armoured tassets & boots
  add(hips, rbox(0.58, 0.14, 0.4, 0.06), mats.metal, [0, 0.11, 0]);
  add(hips, rbox(0.3, 0.4, 0.065, 0.03), mats.primaryDark, [0, -0.15, -0.19], [0.09, 0, 0]);
  add(hips, rbox(0.15, 0.3, 0.06, 0.03), mats.accent, [0, -0.16, -0.225], [0.09, 0, 0]);
  add(hips, G.ball, mats.glow, [0, 0.1, -0.215], [0, 0, 0], [0.07, 0.07, 0.035], false);
  for (const [leg, s] of [[legR, 1], [legL, -1]]) {
    add(leg, rbox(0.25, 0.28, 0.27, 0.08), mats.secondary, [s * 0.035, -0.2, 0]);
    add(leg, rbox(0.07, 0.22, 0.05, 0.02), mats.glow, [s * 0.11, -0.2, -0.13], [0, 0, 0], [1, 1, 1], false);
    add(leg, rbox(0.11, 0.1, 0.24, 0.035), mats.metal, [s * 0.16, -0.16, 0]);
  }
  for (const knee of [kneeR, kneeL]) {
    add(knee, rbox(0.24, 0.2, 0.14, 0.07), mats.primaryDark, [0, 0, -0.1]);
    add(knee, G.coneLo, mats.metal, [0, 0.03, -0.19], [-0.45, 0, 0], [0.07, 0.19, 0.07]);
  }
}

// ---------------------------------------------------------------------------
// Rig factory
// ---------------------------------------------------------------------------
export function createCharacter({ variant = 'player', palette = null, scale = null, weaponModel = null, weaponMuzzle = null, showRing = true } = {}) {
  initGeos();
  const p = { ...PALETTES[variant] || PALETTES.grunt, ...(palette || {}) };
  const mats = makeMaterials(p);
  const enemyCfg = ENEMY_TYPES[variant];
  const cfg = {
    bulk: variant === 'heavy' ? 1.14 : variant === 'boss' ? 1.1 : 1.0,
    scale: scale ?? (variant === 'player' ? 0.96 : enemyCfg ? enemyCfg.scale : 1),
  };

  const root = new THREE.Group();
  root.name = `character-${variant}`;
  const model = new THREE.Group();
  root.add(model);
  const body = new THREE.Group();
  model.add(body);
  const hips = new THREE.Group();
  hips.position.set(0, 1.02, 0);
  body.add(hips);

  // pelvis
  add(hips, rbox(0.46 * cfg.bulk, 0.27, 0.3 * cfg.bulk, 0.11), mats.pants, [0, 0, 0]);
  add(hips, rbox(0.2, 0.16, 0.31 * cfg.bulk, 0.06), mats.dark, [0, 0.02, 0], [0, 0, 0], [1, 1, 1.005], false);

  const parts = { root, model, body, hips };
  const r = { variant, mats, cfg, parts };

  buildLeg(1, r);
  buildLeg(-1, r);

  const torso = new THREE.Group();
  torso.position.set(0, 0.06, 0);
  hips.add(torso);
  parts.torso = torso;
  add(torso, rbox(0.4 * cfg.bulk, 0.25, 0.26 * cfg.bulk, 0.1), mats.primaryDark, [0, 0.05, 0]);
  add(torso, rbox(0.3 * cfg.bulk, 0.16, 0.05, 0.025), mats.secondary, [0, 0.06, -0.135], [0, 0, 0], [1, 1, 1], false);
  add(torso, rbox(0.56 * cfg.bulk, 0.45, 0.33 * cfg.bulk, 0.14), mats.primary, [0, 0.33, 0]);
  add(torso, rbox(0.34, 0.1, 0.27 * cfg.bulk, 0.05), mats.primaryDark, [0, 0.55, 0.01]);
  add(torso, G.cyl, mats.skin, [0, 0.61, 0.01], [0, 0, 0], [0.105, 0.16, 0.105]);

  // default backpack
  add(torso, rbox(0.38, 0.36, 0.2, 0.07), mats.primaryDark, [0, 0.35, 0.225]);

  buildArm(1, r);
  buildArm(-1, r);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.64, 0);
  torso.add(headPivot);
  parts.headPivot = headPivot;
  const head = new THREE.Group();
  head.position.set(0, 0.135, 0);
  headPivot.add(head);
  parts.head = head;
  buildFace(r);

  if (variant === 'player') buildVanguard(r);
  else if (variant === 'grunt') buildGrunt(r);
  else if (variant === 'trooper') buildTrooper(r);
  else if (variant === 'heavy') buildHeavy(r);
  else if (variant === 'boss') buildBoss(r);

  // weapon anchor
  const weaponAnchor = new THREE.Group();
  torso.add(weaponAnchor);
  parts.weaponAnchor = weaponAnchor;
  const muzzleMarker = new THREE.Object3D();
  weaponAnchor.add(muzzleMarker);
  parts.muzzleMarker = muzzleMarker;

  // team indicator ring (billboard-ish ground ring, helps readability in TPS)
  let ring = null;
  if (showRing) {
    const ringColor = variant === 'player' ? 0x5ff6ff : variant === 'boss' ? 0xd35cff : 0xff6a3d;
    ring = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.64, 36),
      new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: variant === 'player' ? 0.55 : 0.42, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.045;
    ring.scale.setScalar(variant === 'boss' ? 1.35 : variant === 'heavy' ? 1.15 : 1);
    root.add(ring);
  }

  const anchorPresets = {
    player: { base: [0.17, 0.37, -0.38], aim: [0.17, 0.47, -0.38] },
    grunt: { base: [0.2, 0.36, -0.37], aim: [0.2, 0.45, -0.37] },
    trooper: { base: [0.19, 0.36, -0.39], aim: [0.19, 0.45, -0.39] },
    heavy: { base: [0.29, 0.34, -0.45], aim: [0.3, 0.42, -0.45] },
    boss: { base: [0.27, 0.42, -0.53], aim: [0.27, 0.5, -0.53] },
  }[variant] || { base: [0.18, 0.37, -0.38], aim: [0.18, 0.46, -0.38] };

  const rig = {
    variant,
    root,
    model,
    parts,
    mats,
    cfg,
    palette: p,
    ring,
    anchorBase: anchorPresets.base,
    anchorAim: anchorPresets.aim,
    anchor: weaponAnchor,
    muzzleMarker,
    // animation state
    phase: Math.random() * TAU,
    time: Math.random() * 20,
    moveBlend: 0,
    sprintBlend: 0,
    aimBlend: 0,
    airBlend: 0,
    fireKick: 0,
    flinch: 0,
    landBlend: 0,
    reloadBlend: 0,
    lookYaw: 0,
    dead: false,
    weaponId: null,
    hazmat: variant === 'grunt' || variant === 'heavy' ? 1 : 0,
  };
  root.scale.setScalar(cfg.scale);

  rig.setWeapon = (model, muzzle = null) => setWeapon(rig, model, muzzle);
  rig.update = (dt, anim) => updateCharacter(rig, dt, anim);
  rig.getMuzzleWorld = (out = new THREE.Vector3()) => muzzleMarker.getWorldPosition(out);
  rig.getHeadWorld = (out = new THREE.Vector3()) => {
    head.updateWorldMatrix(true, false);
    return out.set(0, 0.08, 0).applyMatrix4(head.matrixWorld);
  };
  rig.setOpacity = (opacity) => {
    for (const m of mats.all) {
      if (!m.userData.baseTransparent) {
        m.userData.baseTransparent = m.transparent;
        m.userData.baseOpacity = m.opacity;
      }
      m.transparent = opacity < 1 ? true : m.userData.baseTransparent;
      m.opacity = m.userData.baseOpacity * opacity;
    }
  };
  if (weaponModel) rig.setWeapon(weaponModel, weaponMuzzle);
  return rig;
}

function setWeapon(rig, model, muzzle = null) {
  const { weaponAnchor, muzzleMarker } = rig.parts;
  // remove previous weapon (ring and muzzle marker stay)
  for (const child of [...weaponAnchor.children]) {
    if (child !== muzzleMarker) weaponAnchor.remove(child);
  }
  if (model) {
    weaponAnchor.add(model);
    if (muzzle) muzzleMarker.position.set(muzzle[0], muzzle[1], muzzle[2]);
    else muzzleMarker.position.set(0, 0.1, -0.95);
  }
}

// ---------------------------------------------------------------------------
// Full-body procedural animation
// ---------------------------------------------------------------------------
function updateCharacter(rig, dt, a = {}) {
  if (!rig.parts) return;
  dt = Math.min(dt, 0.05);
  const { parts } = rig;
  rig.time += dt;
  const t = rig.time;
  const speed = Math.max(0, a.speed || 0);
  const moving = clamp(speed / 3.2, 0, 1.3);
  const sprintTarget = clamp((speed - 6.0) / 2.4, 0, 1);
  rig.moveBlend = damp(rig.moveBlend, Math.min(1, moving), 10, dt);
  rig.sprintBlend = damp(rig.sprintBlend, sprintTarget, 7, dt);
  rig.aimBlend = damp(rig.aimBlend, a.aiming ? 1 : 0, 15, dt);
  rig.airBlend = damp(rig.airBlend, a.grounded === false ? 1 : 0, 11, dt);
  rig.reloadBlend = damp(rig.reloadBlend, a.reloading ? 1 : 0, 11, dt);
  rig.landBlend = damp(rig.landBlend, a.landed ? 1 : 0, 13, dt);
  rig.fireKick = damp(rig.fireKick, 0, 15, dt);
  rig.flinch = damp(rig.flinch, 0, 9, dt);
  if (a.fireImpulse) rig.fireKick = Math.min(1.25, rig.fireKick + a.fireImpulse);
  if (a.hitImpulse) rig.flinch = Math.min(1.6, rig.flinch + a.hitImpulse);

  const mv = rig.moveBlend;
  const sprint = rig.sprintBlend;
  const aim = rig.aimBlend;
  const air = rig.airBlend;
  const rel = rig.reloadBlend;
  const rt = clamp(a.reloadT ?? 0, 0, 1);
  const pitch = a.pitch || 0;
  const stride = lerp(0.7, 1.02, sprint) * mv;
  rig.phase += dt * (3.4 + Math.min(speed, 9.5) * 1.36) * (rig.phaseLocked ? 0 : 1);
  const ph = rig.phase;
  const s = Math.sin(ph);
  const c = Math.cos(ph);
  const gnd = 1 - air;

  // Breathing / idle life
  const breath = Math.sin(t * 1.7);
  const idleAmt = 1 - Math.min(1, mv + air);
  const idleSway = Math.sin(t * 0.72);

  // ------------------------------------------------------------------ LEGS
  // thigh rotation (+ = forward toward -Z). Knee flex is negative.
  const legAmpR = s * stride;
  const legAmpL = -s * stride;
  let thighR = legAmpR * gnd + air * 0.72 + air * (a.vy > 0 ? 0.12 : 0);
  let thighL = legAmpL * gnd - air * 0.28;
  let kneeR = (-Math.max(0, c) * stride * 1.35 - air * 1.1 - 0.05) * 1;
  let kneeL = (-Math.max(0, -c) * stride * 1.35 - air * 0.62 - 0.05) * 1;

  // subtle idle stance offsets
  thighR += 0.035 + idleAmt * 0.01;
  thighL -= 0.035;
  if (rig.variant === 'heavy' || rig.variant === 'boss') {
    thighR += 0.04; thighL -= 0.04;
    kneeR -= 0.12; kneeL -= 0.12;
  }

  parts.legR.rotation.x = thighR;
  parts.legL.rotation.x = thighL;
  parts.legR.rotation.z = -0.035 + air * 0.08;
  parts.legL.rotation.z = 0.035 - air * 0.08;
  parts.kneeR.rotation.x = kneeR;
  parts.kneeL.rotation.x = kneeL;
  parts.bootR.rotation.x = -(thighR + kneeR) * 0.42 - Math.max(0, -s) * stride * 0.25 * gnd;
  parts.bootL.rotation.x = -(thighL + kneeL) * 0.42 - Math.max(0, s) * stride * 0.25 * gnd;

  // ------------------------------------------------------------------ HIPS
  const bob = -Math.abs(s) * 0.05 * mv * gnd + 0.03 * mv * gnd;
  parts.hips.position.y = 1.02 + bob - rig.landBlend * 0.085 + air * 0.025 + idleAmt * breath * 0.004;
  parts.hips.position.x = c * 0.022 * mv * gnd + idleAmt * idleSway * 0.012;
  parts.hips.position.z = idleAmt * 0.008;
  parts.hips.rotation.y = s * 0.16 * mv * gnd;
  parts.hips.rotation.z = -c * 0.035 * mv * gnd + idleAmt * idleSway * 0.012;
  parts.hips.rotation.x = -sprint * mv * gnd * 0.06;

  // ------------------------------------------------------------------ TORSO
  const leanBase = -(0.055 + sprint * 0.17) * mv * gnd - aim * 0.028 + air * (a.vy > 0 ? 0.07 : -0.05) + rig.flinch * 0.2;
  parts.torso.position.y = 0.06 + idleAmt * breath * 0.0055 + rig.fireKick * -0.006;
  parts.torso.rotation.x = leanBase + idleAmt * breath * 0.012;
  parts.torso.rotation.y = -s * 0.19 * mv * gnd + aim * -0.1 + rig.flinch * 0.12 + idleAmt * idleSway * 0.025;
  parts.torso.rotation.z = c * 0.03 * mv * gnd + idleAmt * idleSway * -0.018 + rel * -0.04;

  // ------------------------------------------------------------------ HEAD
  const idleLook = Math.sin(t * 0.43 + 1.3) * 0.14 * idleAmt;
  parts.headPivot.rotation.x = pitch * 0.35 - leanBase * 0.55 - rig.flinch * 0.14;
  parts.headPivot.rotation.y = idleLook * 0.7 - parts.torso.rotation.y * 0.5 + (a.lookYaw || 0) * 0.25;
  parts.headPivot.rotation.z = -idleSway * 0.025 * idleAmt + aim * 0.06;

  // ------------------------------------------------------------------ ARMS
  // Two-handed weapon hold, with bob, inertial lag and reload choreography.
  const r = parts.armR;
  const l = parts.armL;
  const er = parts.elbowR;
  const el = parts.elbowL;
  const bobArm = c * 0.035 * mv * gnd;
  const rWiggle = rel * Math.sin(rt * Math.PI) * 0.16;

  // right (trigger) arm
  let rSx = 0.72 + aim * 0.13 + air * 0.15 - rel * 0.08 + rig.fireKick * 0.06;
  let rSy = -0.24 - aim * 0.05;
  let rSz = -0.26 - aim * 0.04;
  let rEx = 0.95 + aim * 0.12 + air * 0.1 - rel * 0.05;
  let rEz = 0.2;

  // left (support) arm
  let lSx = 1.02 + aim * 0.2 + air * 0.12 + rWiggle * 1.4;
  let lSy = 0.36 + aim * 0.06;
  let lSz = 0.55 + aim * 0.05 - rWiggle * 0.6;
  let lEx = 0.96 + aim * 0.16 + rel * (0.42 + 0.35 * Math.sin(rt * Math.PI * 2));
  let lEz = -0.38 - rel * 0.25 * Math.sin(rt * Math.PI);

  // idle: slight arm drop & breathing
  rSx += idleAmt * (breath * 0.012 - 0.02);
  lSx += idleAmt * (breath * 0.014 + 0.02);

  // run arm pump (small, since both hands hold the rifle)
  rSx += bobArm * 0.35;
  lSx += bobArm * 0.55;
  rSz += c * 0.025 * mv * gnd;
  lSz -= c * 0.025 * mv * gnd;
  // sprint lowers support arm slightly
  lSx -= sprint * 0.08 * mv * gnd;

  r.rotation.set(rSx, rSy, rSz);
  l.rotation.set(lSx, lSy, lSz);
  er.rotation.set(rEx, 0, rEz);
  el.rotation.set(lEx, 0, lEz);

  // tiny hand rotations
  parts.handR.rotation.set(0.2, 0.1, 0.1);
  parts.handL.rotation.set(rel * -0.35 + 0.1, -0.2, rel * 0.25);

  // ------------------------------------------------------------------ WEAPON ANCHOR
  const anchor = parts.weaponAnchor;
  const [bx, by, bz] = rig.anchorBase;
  const [ax, ay, az] = rig.anchorAim;
  const aimLerp = aim;
  let wx = lerp(bx, ax, aimLerp);
  let wy = lerp(by, ay, aimLerp) - sprint * 0.055 * mv * gnd + (bob - 0.01) * 0.45 * mv + idleAmt * breath * 0.008 - rel * 0.13;
  let wz = lerp(bz, az, aimLerp) + rig.fireKick * 0.105 + rel * 0.04;

  let wRx = pitch + rig.fireKick * 0.13 + aim * 0.02 - sprint * 0.26 * mv * gnd + air * 0.12 - 0.02 + idleAmt * Math.sin(t * 1.4) * 0.012;
  let wRy = 0.03 + sprint * 0.24 * mv * gnd - rel * (0.28 + 0.15 * Math.sin(rt * Math.PI)) - aim * 0.03;
  let wRz = rel * (-0.62 * Math.sin(Math.min(1, rt * 1.12) * Math.PI)) + sprint * 0.13 * mv * gnd + c * 0.025 * mv * gnd + idleAmt * Math.sin(t * 0.9) * 0.01;

  // reload pitch: dips weapon while swapping mags
  wRx += rel * (-0.36 + 0.1 * Math.sin(rt * Math.PI * 2));
  wy += rel * 0.03;

  anchor.position.set(wx, wy, wz);
  anchor.rotation.set(wRx, wRy, wRz);

  // ------------------------------------------------------------------ CLOTH
  if (parts.scarfTail) {
    parts.scarfTail.rotation.x = 0.25 + Math.sin(t * 3.2) * 0.1 + mv * 0.55 + air * 0.55 + sprint * 0.35;
    parts.scarfTail.rotation.z = 0.12 + Math.sin(t * 2.3 + 0.7) * 0.14 + c * 0.12 * mv;
  }
  if (parts.tails) {
    parts.tails[0].rotation.x = 0.14 + mv * 0.42 + air * 0.5 + Math.sin(t * 3.5) * 0.07 * (mv + 0.35);
    parts.tails[1].rotation.x = 0.17 + mv * 0.5 + air * 0.55 + Math.sin(t * 3.1 + 1.2) * 0.08 * (mv + 0.35);
    parts.tails[0].rotation.z = 0.08 + c * 0.08 * mv;
    parts.tails[1].rotation.z = -0.08 - c * 0.08 * mv;
  }
}

export function applyHitFlash(rig, color = 0xff5a3c, intensity = 0.6) {
  // Cheap feedback: scale-pulse is handled by enemy manager; optionally tweak emissive of primary mat
  if (!rig || !rig.mats) return;
  const m = rig.mats.primary;
  m.emissive.setHex(color);
  m.emissiveIntensity = intensity;
}
