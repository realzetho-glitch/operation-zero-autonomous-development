import * as THREE from 'three';
import { rbox, canvasTexture, labelTexture, hazardTexture, TAU, clamp } from '../utils.js';

// ---------------------------------------------------------------------------
// Hero structures: landing pad, Zero Core, Command HQ, barracks, armory hangar,
// watchtower, shipping containers, fuel silos and comms relay.
// ---------------------------------------------------------------------------

function mesh(parent, geo, mat, x = 0, y = 0, z = 0, rot = [0, 0, 0], cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

function planeLabel(parent, text, opts, x, y, z, w, h, rot = [0, 0, 0], extra = {}) {
  const tex = labelTexture(text, { width: opts.width || 1024, height: opts.height || 256, ...opts });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, ...extra });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(m);
  return m;
}

function hazardStrip(parent, w, d, mat) {
  return mesh(parent, new THREE.PlaneGeometry(w, d), mat, 0, 0, 0, [0, 0, 0], false, false);
}

// ---------------------------------------------------------------------------
export function createLandingPad(w) {
  const g = new THREE.Group();
  g.name = 'landing-pad';
  g.position.set(0, 0, 13.5);
  const { mats } = w;

  mesh(g, new THREE.CylinderGeometry(5.05, 5.15, 0.08, 48), mats.concreteDark, 0, 0.015, 0, [0, 0, 0], true, true);
  const padTex = canvasTexture(1024, 1024, (ctx, S) => {
    const c = S / 2;
    ctx.fillStyle = '#283b4c';
    ctx.fillRect(0, 0, S, S);
    // subtle panel grid
    ctx.strokeStyle = 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath(); ctx.moveTo((i / 8) * S, 0); ctx.lineTo((i / 8) * S, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (i / 8) * S); ctx.lineTo(S, (i / 8) * S); ctx.stroke();
    }
    // outer hazard ring
    ctx.strokeStyle = '#ffb233';
    ctx.lineWidth = 46;
    ctx.beginPath(); ctx.arc(c, c, 452, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#1c2733';
    ctx.lineWidth = 46;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      ctx.beginPath(); ctx.arc(c, c, 452, a, a + 0.065); ctx.stroke();
    }
    // inner cyan line
    ctx.strokeStyle = '#58ecff';
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(c, c, 390, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 4;
    ctx.setLineDash([28, 22]);
    ctx.beginPath(); ctx.arc(c, c, 336, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    // center hexagon emblem
    ctx.fillStyle = '#334b60';
    ctx.strokeStyle = '#f4eedf';
    ctx.lineWidth = 22;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      ctx.lineTo(c + Math.cos(a) * 260, c + Math.sin(a) * 260);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f4eedf';
    ctx.font = '900 330px "Barlow Condensed","Arial Narrow",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Z', c, c + 12);
    // stencil text
    ctx.font = '700 60px "Rajdhani","Arial",sans-serif';
    ctx.fillStyle = '#f4eedf';
    ctx.fillText('LZ-01  //  ZERO STATION', c, c - 322);
    ctx.fillStyle = '#ffb233';
    ctx.font = '700 42px "Rajdhani","Arial",sans-serif';
    ctx.fillText('OPERATION ZERO', c, c + 345);
    // corner chevrons
    ctx.strokeStyle = '#58ecff';
    ctx.lineWidth = 14;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const cx = c + Math.cos(a) * 300, cy = c + Math.sin(a) * 300;
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(a + Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(-26, 16); ctx.lineTo(0, -14); ctx.lineTo(26, 16); ctx.stroke();
      ctx.restore();
    }
  }, { anisotropy: 8 });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(4.95, 64), new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.8, metalness: 0.05 }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.057;
  disc.receiveShadow = true;
  g.add(disc);
  mesh(g, new THREE.TorusGeometry(4.97, 0.065, 6, 72), mats.orange, 0, 0.06, 0, [Math.PI / 2, 0, 0], false, false);

  // edge guide lights
  const lights = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.26;
    const lm = mesh(g, rbox(0.36, 0.07, 0.13, 0.03), i % 3 === 0 ? mats.glowOrange : mats.glow, Math.cos(a) * 4.72, 0.085, Math.sin(a) * 4.72, [0, -a + Math.PI / 2, 0], false, false);
    lights.push(lm);
  }
  // 4 beacon bollards
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const x = Math.cos(a) * 4.45, z = Math.sin(a) * 4.45;
    mesh(g, rbox(0.34, 0.14, 0.34, 0.05), mats.dark, x, 0.07, z);
    mesh(g, new THREE.CylinderGeometry(0.075, 0.1, 0.9, 10), mats.metal, x, 0.55, z);
    mesh(g, rbox(0.2, 0.18, 0.2, 0.05), mats.teal, x, 0.98, z);
    const cap = mesh(g, rbox(0.15, 0.08, 0.15, 0.03), mats.glow, x, 1.1, z, [0, 0, 0], false, false);
    lights.push(cap);
    w.addCircle(x, 13.5 + z, 0.2, 1.2, 0, { tag: 'bollard' });
  }
  w.group.add(g);
  return { group: g, lights };
}

// ---------------------------------------------------------------------------
export function createZeroCore(w) {
  const g = new THREE.Group();
  g.name = 'zero-core';
  g.position.set(0, 0, -1.5);
  const { mats } = w;
  // stepped plinth
  mesh(g, new THREE.CylinderGeometry(2.25, 2.45, 0.18, 32), mats.concrete, 0, 0.09, 0);
  mesh(g, new THREE.CylinderGeometry(1.95, 2.1, 0.2, 32), mats.concreteDark, 0, 0.28, 0);
  mesh(g, new THREE.CylinderGeometry(1.55, 1.75, 0.24, 32), mats.tealDark, 0, 0.5, 0);
  mesh(g, new THREE.TorusGeometry(1.7, 0.055, 6, 48), mats.glow, 0, 0.63, 0, [Math.PI / 2, 0, 0], false, false);
  mesh(g, new THREE.TorusGeometry(2.16, 0.045, 6, 48), mats.orange, 0, 0.19, 0, [Math.PI / 2, 0, 0], false, false);
  // hazard tiles around plinth
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    mesh(g, rbox(0.42, 0.05, 0.24, 0.02), i % 2 ? mats.orange : mats.cream, Math.cos(a) * 1.72, 0.65, Math.sin(a) * 1.72, [0, -a + Math.PI / 2, 0], false, false);
  }
  // reactor pedestal
  mesh(g, rbox(1.05, 0.45, 1.05, 0.12), mats.dark, 0, 0.82, 0);
  mesh(g, rbox(0.72, 0.6, 0.72, 0.1), mats.teal, 0, 1.25, 0);
  mesh(g, new THREE.CylinderGeometry(0.34, 0.46, 0.75, 8), mats.metal, 0, 1.78, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    mesh(g, rbox(0.26, 0.9, 0.24, 0.07), i % 2 ? mats.orange : mats.cream, Math.cos(a) * 0.8, 1.13, Math.sin(a) * 0.8, [0, -a, 0]);
    mesh(g, rbox(0.13, 0.55, 0.14, 0.04), mats.dark, Math.cos(a) * 0.81, 0.98, Math.sin(a) * 0.81, [0, -a, 0], false);
  }
  // glowing crystal core
  const crystal = new THREE.Group();
  crystal.position.y = 2.85;
  const coreMat = new THREE.MeshStandardMaterial({ color: 0x62f4ff, emissive: 0x22d9ff, emissiveIntensity: 2.6, roughness: 0.18, metalness: 0.15, toneMapped: false });
  const octa = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), coreMat);
  octa.scale.set(0.85, 1.35, 0.85);
  crystal.add(octa);
  const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.29, 0), new THREE.MeshBasicMaterial({ color: 0xfff6dc, toneMapped: false }));
  inner.scale.set(0.85, 1.35, 0.85);
  crystal.add(inner);
  g.add(crystal);
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 6, 40), mats.glowOrange);
  ringA.position.y = 2.85;
  ringA.rotation.x = Math.PI / 2.3;
  g.add(ringA);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.035, 6, 40), mats.glow);
  ringB.position.y = 2.85;
  ringB.rotation.x = 0.35;
  ringB.rotation.z = 0.4;
  g.add(ringB);
  // soft energy beam
  const beamMat = new THREE.MeshBasicMaterial({ color: 0x6af2ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 12, 16, 1, true), beamMat);
  beam.position.y = 8.2;
  g.add(beam);
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.05, 36), new THREE.MeshBasicMaterial({ color: 0x59efff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.67;
  g.add(halo);
  const light = new THREE.PointLight(0x55eaff, 18, 15, 1.7);
  light.position.set(0, 3.0, 0);
  g.add(light);
  // label plate
  planeLabel(g, 'ZERO CORE', { color: '#f4eedf', sub: 'REACTOR 01', subColor: '#ffb233', width: 768, height: 256 }, 0, 1.18, 0.535, 0.56, 0.19);
  w.addCircle(0, -1.5, 2.12, 3.0, 0, { tag: 'core' });
  w.group.add(g);
  return { group: g, crystal, ringA, ringB, beam, halo, light, coreMat };
}

// ---------------------------------------------------------------------------
export function createHQ(w) {
  const g = new THREE.Group();
  g.name = 'command-hq';
  g.position.set(0, 0, -16.6);
  const { mats } = w;
  const add = (geo, mat, x, y, z, rot = [0, 0, 0], cast = true, receive = true) => mesh(g, geo, mat, x, y, z, rot, cast, receive);

  // foundation + main hall
  add(rbox(12.8, 0.36, 7.1, 0.08), mats.concrete, 0, 0.18, 0);
  add(rbox(11.8, 4.25, 6.4, 0.12), mats.cream, 0, 2.47, 0);
  add(rbox(12.1, 1.05, 6.7, 0.1), mats.tealDark, 0, 0.86, 0);
  add(rbox(12.25, 0.38, 6.82, 0.07), mats.teal, 0, 4.52, 0);
  // corner & bay pilasters
  for (const x of [-5.88, -2.82, 2.82, 5.88]) {
    for (const z of [-3.18, 3.18]) {
      add(rbox(0.46, 4.15, 0.42, 0.07), mats.teal, x, 2.44, z);
      add(rbox(0.56, 0.32, 0.5, 0.06), mats.cream, x, 0.5, z);
    }
  }
  // hazard plinth strips
  const hzMat = new THREE.MeshBasicMaterial({ map: hazardTexture('#ffb12b', '#1b2532', 5), toneMapped: false });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.3), hzMat);
  strip.position.set(0, 0.98, 3.385);
  g.add(strip);

  // entrance
  add(rbox(2.75, 3.1, 0.36, 0.1), mats.orange, 0, 1.85, 3.2);
  add(rbox(2.2, 2.72, 0.22, 0.07), mats.dark, 0, 1.66, 3.3);
  for (const s of [-1, 1]) {
    add(rbox(0.92, 2.4, 0.14, 0.05), mats.blueGrey, s * 0.48, 1.66, 3.43);
    add(rbox(0.82, 1.0, 0.08, 0.04), mats.glass, s * 0.48, 2.2, 3.52, [0, 0, 0], false, false);
    add(rbox(0.06, 2.3, 0.08, 0.02), mats.metal, s * 0.84, 1.66, 3.52);
  }
  add(rbox(0.07, 2.1, 0.07, 0.025), mats.glow, 0, 1.66, 3.52, [0, 0, 0], false, false);
  // steps
  add(rbox(3.6, 0.16, 0.75, 0.04), mats.concrete, 0, 0.08, 3.75);
  add(rbox(2.9, 0.16, 0.55, 0.04), mats.concrete, 0, 0.24, 3.55);
  // canopy with supports & lights
  add(rbox(4.9, 0.2, 1.9, 0.07), mats.teal, 0, 3.5, 3.86);
  add(rbox(4.95, 0.15, 0.22, 0.055), mats.accent, 0, 3.56, 4.8);
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.075, 0.09, 3.12, 10), mats.orange, s * 2.25, 1.98, 4.6);
    add(rbox(0.26, 0.18, 0.26, 0.05), mats.dark, s * 2.25, 0.44, 4.6);
    add(rbox(0.8, 0.06, 0.22, 0.025), mats.glowWarm, s * 1.35, 3.385, 4.35, [0, 0, 0], false, false);
  }
  w.addCircle(2.25, -16.6 + 4.6, 0.16, 3.1, 0, { tag: 'hq' });
  w.addCircle(-2.25, -16.6 + 4.6, 0.16, 3.1, 0, { tag: 'hq' });

  // big glowing windows on the front
  for (const s of [-1, 1]) {
    const wx = s * 3.95;
    add(rbox(2.55, 1.72, 0.24, 0.08), mats.teal, wx, 2.62, 3.2);
    add(rbox(2.26, 1.43, 0.1, 0.04), mats.glass, wx, 2.62, 3.33, [0, 0, 0], false, false);
    add(rbox(0.08, 1.45, 0.12, 0.025), mats.dark, wx, 2.62, 3.39, [0, 0, 0], false, false);
    add(rbox(2.28, 0.08, 0.12, 0.025), mats.dark, wx, 2.62, 3.39, [0, 0, 0], false, false);
    add(rbox(2.56, 0.15, 0.34, 0.04), mats.cream, wx, 1.72, 3.31);
    // silhouette consoles inside
    add(rbox(0.55, 0.35, 0.06, 0.03), mats.dark, wx - 0.45, 2.4, 3.36, [0, 0, 0], false, false);
    add(rbox(0.3, 0.16, 0.05, 0.02), mats.glowWarm, wx + 0.42, 2.34, 3.37, [0, 0, 0], false, false);
  }
  // side window bands
  for (const s of [-1, 1]) {
    for (const z of [-1.7, 0.1, 1.8]) {
      add(rbox(0.14, 1.0, 1.35, 0.06), mats.teal, s * 5.9, 2.8, z);
      add(rbox(0.1, 0.78, 1.1, 0.035), mats.glass, s * 5.96, 2.8, z, [0, 0, 0], false, false);
    }
  }

  // roof + fascia + signage
  add(rbox(12.9, 0.34, 7.5, 0.09), mats.roofTeal, 0, 4.78, -0.05);
  add(rbox(13.0, 0.18, 0.25, 0.055), mats.accent, 0, 4.84, 3.68);
  add(rbox(5.4, 1.02, 0.26, 0.08), mats.tealDark, 0, 5.38, 3.55);
  const sign = planeLabel(g, 'ZERO COMMAND', { color: '#f6f1e4', sub: 'SECTOR 07  //  OPERATIONS', subColor: '#62edff', width: 1536, height: 384, letterSpacing: 5 }, 0, 5.38, 3.69, 5.05, 1.0);
  add(rbox(0.16, 0.72, 0.3, 0.04), mats.orange, -2.72, 5.38, 3.64);
  add(rbox(0.16, 0.72, 0.3, 0.04), mats.orange, 2.72, 5.38, 3.64);

  // upper command bridge
  add(rbox(4.9, 1.9, 3.5, 0.14), mats.cream, -2.7, 5.86, -0.7);
  add(rbox(5.2, 0.26, 3.85, 0.08), mats.teal, -2.7, 6.88, -0.7);
  add(rbox(4.0, 0.7, 0.2, 0.06), mats.tealDark, -2.7, 6.0, 1.05);
  add(rbox(3.7, 0.5, 0.07, 0.03), mats.glass, -2.7, 6.0, 1.17, [0, 0, 0], false, false);
  add(rbox(0.09, 0.52, 0.09, 0.03), mats.dark, -3.5, 6.0, 1.22, [0, 0, 0], false, false);
  add(rbox(0.09, 0.52, 0.09, 0.03), mats.dark, -2.7, 6.0, 1.22, [0, 0, 0], false, false);
  add(rbox(0.09, 0.52, 0.09, 0.03), mats.dark, -1.9, 6.0, 1.22, [0, 0, 0], false, false);
  add(rbox(0.5, 0.32, 0.7, 0.07), mats.metal, -4.0, 7.18, -0.6);
  add(rbox(0.5, 0.32, 0.7, 0.07), mats.metal, -1.45, 7.18, -1.3);
  // satellite mast
  add(new THREE.CylinderGeometry(0.07, 0.11, 3.1, 10), mats.metal, -4.35, 8.5, -1.3);
  add(rbox(1.3, 0.08, 0.08, 0.03), mats.dark, -4.35, 9.1, -1.3);
  add(rbox(0.95, 0.07, 0.07, 0.03), mats.dark, -4.35, 8.55, -1.3);
  add(rbox(0.26, 0.2, 0.26, 0.05), mats.accent, -4.35, 9.0, -1.0);
  const beacon = add(new THREE.SphereGeometry(0.11, 10, 8), mats.glowRed, -4.35, 10.12, -1.3, [0, 0, 0], false, false);

  // radar dish (animated)
  const radar = new THREE.Group();
  radar.position.set(3.3, 5.55, -0.7);
  const post = mesh(radar, new THREE.CylinderGeometry(0.22, 0.3, 0.85, 10), mats.dark, 0, 0.42, 0);
  mesh(radar, new THREE.CylinderGeometry(0.09, 0.12, 0.95, 8), mats.metal, 0, 1.1, 0);
  const tilt = new THREE.Group();
  tilt.position.set(0, 1.5, 0);
  const dish = mesh(tilt, new THREE.ConeGeometry(1.22, 0.52, 20, 1, true), mats.cream, 0, 0, 0, [-1.02, 0, 0]);
  dish.material = mats.dishMat;
  dish.castShadow = true;
  mesh(tilt, new THREE.CylinderGeometry(0.035, 0.035, 1.35, 6), mats.metal, 0, 0.22, -0.72, [-1.02, 0, 0]);
  mesh(tilt, new THREE.SphereGeometry(0.11, 8, 6), mats.accent, 0, 0.62, -1.18, [0, 0, 0], false, false);
  mesh(tilt, new THREE.TorusGeometry(1.2, 0.055, 6, 24), mats.orange, 0, -0.03, -0.02, [Math.PI / 2 - 1.02, 0, 0]);
  radar.add(tilt);
  g.add(radar);

  // HVAC + vents + pipes
  add(rbox(1.25, 0.75, 0.95, 0.1), mats.metal, 2.3, 5.33, 1.7);
  for (let i = 0; i < 4; i++) add(rbox(1.0, 0.055, 0.05, 0.02), mats.dark, 2.3, 5.12 + i * 0.13, 2.19, [0, 0, 0], false, false);
  add(rbox(0.95, 0.6, 0.8, 0.08), mats.metal, 4.3, 5.26, -1.9);
  add(new THREE.CylinderGeometry(0.16, 0.16, 3.6, 10), mats.orange, 6.05, 2.9, -0.5);
  add(new THREE.CylinderGeometry(0.12, 0.12, 3.2, 10), mats.metal, 6.09, 2.7, 0.08);
  add(rbox(0.22, 0.28, 0.55, 0.05), mats.dark, 6.0, 1.3, -0.2);

  w.addBox(0, -16.6, 12.9, 6.9, 5.9, 0, { tag: 'hq' });
  // canopy struts at front already added as circles above relative to g origin
  w.group.add(g);
  return { group: g, radar, beacon };
}

// ---------------------------------------------------------------------------
function prismGeometry(width, height, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createBarracks(w) {
  const g = new THREE.Group();
  g.name = 'barracks';
  g.position.set(-17, 0, -4.6);
  const { mats } = w;
  const add = (geo, mat, x, y, z, rot = [0, 0, 0], cast = true, receive = true) => mesh(g, geo, mat, x, y, z, rot, cast, receive);

  add(rbox(8.1, 0.3, 5.5, 0.07), mats.concrete, 0, 0.15, 0);
  add(rbox(7.4, 3.05, 4.9, 0.1), mats.cream, 0, 1.8, 0);
  add(rbox(7.55, 0.75, 5.05, 0.08), mats.tealDark, 0, 0.68, 0);
  // gable ends
  add(prismGeometry(7.4, 1.68, 0.24), mats.cream, 0, 3.3, 2.33);
  add(prismGeometry(7.4, 1.68, 0.24), mats.cream, 0, 3.3, -2.33);
  add(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 14), mats.teal, 0, 4.05, 2.44, [Math.PI / 2, 0, 0]);
  add(new THREE.TorusGeometry(0.36, 0.06, 6, 16), mats.orange, 0, 4.05, 2.6, [0, 0, 0]);
  // gabled roof slabs
  add(rbox(4.3, 0.26, 5.75, 0.07), mats.roofTeal, -1.88, 4.28, 0, [0, 0, 0.42]);
  add(rbox(4.3, 0.26, 5.75, 0.07), mats.roofTeal, 1.88, 4.28, 0, [0, 0, -0.42]);
  add(rbox(0.3, 0.22, 5.85, 0.08), mats.orange, 0, 5.16, 0);
  for (const s of [-1, 1]) {
    add(rbox(0.16, 0.3, 5.8, 0.04), mats.cream, s * 3.92, 3.42, 0);
  }
  // chimney / vent
  add(rbox(0.65, 1.2, 0.65, 0.08), mats.metal, 2.45, 5.12, -1.2);
  add(rbox(0.78, 0.16, 0.78, 0.05), mats.dark, 2.45, 5.76, -1.2);
  add(rbox(0.8, 0.1, 0.8, 0.04), mats.dark, 2.45, 5.65, -1.2);

  // front door
  add(rbox(1.5, 2.35, 0.25, 0.08), mats.teal, -1.75, 1.52, 2.47);
  add(rbox(1.14, 2.08, 0.14, 0.06), mats.orange, -1.75, 1.42, 2.55);
  add(rbox(0.5, 0.56, 0.08, 0.03), mats.glass, -1.75, 1.86, 2.64, [0, 0, 0], false, false);
  add(rbox(0.05, 0.26, 0.08, 0.02), mats.cream, -1.38, 1.15, 2.67);
  add(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 8), mats.glow, -1.75, 2.86, 2.68, [Math.PI / 2, 0, 0], false, false);
  // warm windows
  for (const x of [0.5, 2.35]) {
    add(rbox(1.36, 1.3, 0.2, 0.06), mats.teal, x, 2.15, 2.47);
    add(rbox(1.12, 1.06, 0.08, 0.035), mats.glassWarm, x, 2.15, 2.57, [0, 0, 0], false, false);
    add(rbox(0.07, 1.07, 0.1, 0.02), mats.dark, x, 2.15, 2.62, [0, 0, 0], false, false);
    add(rbox(1.14, 0.07, 0.1, 0.02), mats.dark, x, 2.15, 2.62, [0, 0, 0], false, false);
    add(rbox(1.45, 0.12, 0.26, 0.035), mats.cream, x, 1.46, 2.56);
  }
  // porch roof + lanterns
  add(rbox(2.25, 0.16, 1.15, 0.06), mats.orange, -1.75, 2.95, 3.15);
  add(rbox(0.1, 2.5, 0.1, 0.03), mats.dark, -0.78, 1.68, 3.58);
  add(rbox(0.1, 2.5, 0.1, 0.03), mats.dark, -2.72, 1.68, 3.58);
  for (const s of [-1, 1]) add(rbox(0.12, 0.16, 0.12, 0.04), mats.glowWarm, -1.75 + s * 0.78, 2.72, 2.7, [0, 0, 0], false, false);
  // side windows (rotated)
  for (const z of [-1.2, 1.1]) {
    for (const s of [-1, 1]) {
      add(rbox(0.18, 1.2, 1.3, 0.06), mats.teal, s * 3.7, 2.15, z);
      add(rbox(0.08, 0.98, 1.06, 0.035), z === 1.1 ? mats.glassWarm : mats.glass, s * 3.8, 2.15, z, [0, 0, 0], false, false);
      add(rbox(0.1, 1.0, 0.07, 0.02), mats.dark, s * 3.84, 2.15, z, [0, 0, 0], false, false);
    }
  }
  // side gear: AC unit + downpipe
  add(rbox(0.55, 0.85, 1.1, 0.08), mats.metal, -3.86, 1.15, -0.6);
  for (let i = 0; i < 3; i++) add(rbox(0.04, 0.65, 0.08, 0.02), mats.dark, -4.15, 1.15, -0.9 + i * 0.28, [0, 0, 0], false, false);
  add(new THREE.CylinderGeometry(0.075, 0.075, 3.9, 8), mats.metal, 3.72, 2.1, 2.25);
  // sign on facade
  add(rbox(2.0, 0.42, 0.12, 0.05), mats.tealDark, 1.3, 3.25, 2.5);
  planeLabel(g, 'BARRACKS 02', { color: '#f6f1e4', width: 1024, height: 200, letterSpacing: 3 }, 1.3, 3.25, 2.57, 1.86, 0.36);

  w.addBox(-17, -4.6, 8.1, 5.55, 5.1, 0, { tag: 'barracks' });
  w.addCircle(-17 + 0.78, -4.6 + 3.58, 0.1, 2.9, 0, { tag: 'barracks' });
  w.addCircle(-17 - 2.72, -4.6 + 3.58, 0.1, 2.9, 0, { tag: 'barracks' });
  w.group.add(g);
  return { group: g };
}

// ---------------------------------------------------------------------------
export function createWarehouse(w) {
  const g = new THREE.Group();
  g.name = 'armory';
  g.position.set(17, 0, -6.2);
  const { mats } = w;
  const add = (geo, mat, x, y, z, rot = [0, 0, 0], cast = true, receive = true) => mesh(g, geo, mat, x, y, z, rot, cast, receive);

  add(rbox(9.5, 0.3, 7.2, 0.07), mats.concrete, 0, 0.15, 0);
  add(rbox(8.8, 4.15, 6.8, 0.12), mats.cream, 0, 2.37, 0);
  add(rbox(9.0, 1.05, 7.0, 0.08), mats.tealDark, 0, 0.84, 0);
  // curved hangar roof
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 9.25, 24, 1, false, 0, Math.PI), mats.roofTeal);
  roof.rotation.z = Math.PI / 2;
  roof.position.set(0, 4.42, 0);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);
  // decorative arched ribs
  for (const x of [-3.95, -2.0, 0, 2.0, 3.95]) {
    add(new THREE.TorusGeometry(3.62, 0.085, 6, 26, Math.PI), mats.cream, x, 4.42, 0, [0, Math.PI / 2, 0]);
    add(new THREE.TorusGeometry(3.62, 0.085, 6, 26, Math.PI), mats.dark, x, 4.42, 0, [0, Math.PI / 2, 0], false, false).scale.setScalar(1.01);
  }
  // roof cap / vent ridge
  add(rbox(9.3, 0.18, 0.7, 0.06), mats.cream, 0, 8.06, 0);
  add(rbox(1.2, 0.7, 1.3, 0.1), mats.metal, -2.6, 8.2, 0);
  for (let i = 0; i < 3; i++) add(rbox(1.05, 0.08, 1.15, 0.03), mats.dark, -2.6, 8.3 + i * 0.11, 0, [0, 0, 0], false, false);
  // corner pilasters & side stripes
  for (const x of [-4.35, 4.35]) {
    for (const z of [-3.35, 3.35]) add(rbox(0.42, 4.1, 0.42, 0.07), mats.teal, x, 2.38, z);
  }
  add(rbox(8.95, 0.34, 0.25, 0.06), mats.teal, 0, 4.38, 3.36);
  // massive roll-up door
  add(rbox(5.15, 3.35, 0.34, 0.09), mats.orange, 0, 2.0, 3.4);
  add(rbox(4.55, 2.82, 0.22, 0.05), mats.dark, 0, 1.92, 3.5);
  for (let i = 0; i < 7; i++) {
    add(rbox(4.45, 0.35, 0.14, 0.045), i % 2 ? mats.teal : mats.tealDark, 0, 0.68 + i * 0.395, 3.6);
    add(rbox(4.46, 0.03, 0.16, 0.012), mats.dark, 0, 0.88 + i * 0.395, 3.62, [0, 0, 0], false, false);
  }
  const hz = new THREE.Mesh(new THREE.PlaneGeometry(4.35, 0.26), new THREE.MeshBasicMaterial({ map: hazardTexture('#ffb12b', '#16212d', 5), toneMapped: false }));
  hz.position.set(0, 0.62, 3.68);
  g.add(hz);
  add(rbox(4.1, 0.14, 0.16, 0.04), mats.metal, 0, 2.66, 3.68);
  add(rbox(0.34, 0.14, 0.18, 0.04), mats.cream, 1.2, 1.45, 3.69);
  // amber warning lights
  for (const s of [-1, 1]) {
    add(rbox(0.34, 0.44, 0.28, 0.07), mats.dark, s * 2.85, 3.0, 3.48);
    add(rbox(0.21, 0.25, 0.12, 0.04), mats.glowWarm, s * 2.85, 3.0, 3.65, [0, 0, 0], false, false);
  }
  // sign
  add(rbox(4.45, 0.7, 0.2, 0.06), mats.tealDark, 0, 4.22, 3.47);
  planeLabel(g, 'ARMORY 03', { color: '#f6f1e4', sub: 'WEAPONS  //  LOGISTICS', subColor: '#ffb233', width: 1280, height: 300, letterSpacing: 4 }, 0, 4.22, 3.585, 4.1, 0.84);
  // side details: personnel door & windows
  for (const z of [-1.6, 0.6]) {
    add(rbox(0.2, 1.15, 1.3, 0.06), mats.teal, 4.45, 2.55, z);
    add(rbox(0.09, 0.92, 1.06, 0.035), mats.glass, 4.56, 2.55, z, [0, 0, 0], false, false);
  }
  add(rbox(0.2, 2.2, 1.05, 0.06), mats.teal, -4.45, 1.6, 1.7);
  add(rbox(0.1, 1.95, 0.82, 0.045), mats.orange, -4.56, 1.5, 1.7);
  add(new THREE.CylinderGeometry(0.13, 0.13, 4.5, 10), mats.metal, -4.57, 2.1, -2.6);
  add(new THREE.CylinderGeometry(0.16, 0.16, 4.1, 10), mats.orange, 4.58, 2.2, 2.7);
  // floodlights above door
  for (const s of [-1, 1]) {
    add(rbox(0.55, 0.25, 0.36, 0.06), mats.dark, s * 2.4, 4.02, 3.82);
    add(rbox(0.42, 0.16, 0.1, 0.04), mats.glowWarm, s * 2.4, 4.0, 4.01, [0, 0, 0], false, false);
  }

  w.addBox(17, -6.2, 9.5, 7.3, 6.6, 0, { tag: 'armory' });
  w.group.add(g);
  return { group: g };
}

// ---------------------------------------------------------------------------
export function createWatchtower(w) {
  const g = new THREE.Group();
  g.name = 'watchtower';
  const TX = 14.4, TZ = 10.6;
  g.position.set(TX, 0, TZ);
  const { mats } = w;
  const add = (geo, mat, x, y, z, rot = [0, 0, 0], cast = true, receive = true) => mesh(g, geo, mat, x, y, z, rot, cast, receive);

  add(rbox(3.2, 0.26, 3.2, 0.06), mats.concrete, 0, 0.13, 0);
  // four splayed legs + footings
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(rbox(0.42, 0.32, 0.42, 0.07), mats.concreteDark, sx * 1.26, 0.42, sz * 1.26);
      add(rbox(0.23, 4.1, 0.23, 0.055), mats.metal, sx * 1.15, 2.45, sz * 1.15, [sz * 0.045, 0, -sx * 0.045]);
      add(rbox(0.3, 0.1, 0.3, 0.035), mats.orange, sx * 1.2, 4.38, sz * 1.2);
    }
  }
  // cross braces
  for (const s of [-1, 1]) {
    add(rbox(2.75, 0.13, 0.1, 0.035), mats.dark, 0, 1.35, s * 1.2, [0, 0, 0.62]);
    add(rbox(2.75, 0.13, 0.1, 0.035), mats.dark, 0, 1.35, s * 1.2, [0, 0, -0.62]);
    add(rbox(2.75, 0.13, 0.1, 0.035), mats.dark, 0, 2.9, s * 1.2, [0, 0, -0.62]);
    add(rbox(0.1, 0.13, 2.75, 0.035), mats.dark, s * 1.2, 2.15, 0, [0.62, 0, 0]);
    add(rbox(0.1, 0.13, 2.75, 0.035), mats.dark, s * 1.2, 2.15, 0, [-0.62, 0, 0]);
  }
  add(rbox(2.5, 0.18, 2.5, 0.05), mats.dark, 0, 3.35, 0);
  // deck
  add(rbox(3.4, 0.24, 3.4, 0.07), mats.wood, 0, 4.55, 0);
  add(rbox(3.5, 0.12, 3.5, 0.04), mats.dark, 0, 4.4, 0);
  // railing posts
  for (const x of [-1.55, 1.55]) {
    for (const z of [-1.55, 1.55]) {
      add(rbox(0.14, 1.05, 0.14, 0.04), mats.teal, x, 5.15, z);
    }
  }
  add(rbox(3.2, 0.12, 0.12, 0.04), mats.teal, 0, 5.62, -1.55);
  add(rbox(0.12, 0.12, 3.2, 0.04), mats.teal, 1.55, 5.62, 0);
  add(rbox(0.12, 0.12, 3.2, 0.04), mats.teal, -1.55, 5.62, 0);
  add(rbox(3.2, 0.1, 0.1, 0.035), mats.metal, 0, 5.15, -1.55);
  add(rbox(0.1, 0.1, 3.2, 0.035), mats.metal, -1.55, 5.15, 0);
  // front shield (z+) with slit
  add(rbox(2.9, 0.95, 0.15, 0.05), mats.teal, 0, 5.2, 1.48);
  add(rbox(2.9, 0.16, 0.21, 0.05), mats.cream, 0, 5.72, 1.48);
  add(rbox(1.6, 0.17, 0.08, 0.03), mats.glassWarm, 0, 5.28, 1.57, [0, 0, 0], false, false);
  // roof canopy (pyramid) on corner posts
  for (const x of [-1.3, 1.3]) for (const z of [-1.3, 1.3]) add(rbox(0.13, 1.55, 0.13, 0.04), mats.tealDark, x, 5.4, z);
  add(new THREE.ConeGeometry(2.4, 0.95, 4), mats.roofTeal, 0, 6.65, 0, [0, Math.PI / 4, 0]);
  add(rbox(3.15, 0.17, 3.15, 0.06), mats.orange, 0, 6.17, 0);
  add(new THREE.SphereGeometry(0.1, 8, 6), mats.glowRed, 0, 7.24, 0, [0, 0, 0], false, false);
  add(new THREE.CylinderGeometry(0.035, 0.05, 0.75, 6), mats.metal, 0, 6.92, 0);
  // ladder on +X
  for (const z of [-0.33, 0.33]) {
    add(new THREE.CylinderGeometry(0.045, 0.045, 4.3, 6), mats.metal, 1.74, 2.42, z, [0, 0, -0.06]);
  }
  for (let i = 0; i < 10; i++) add(rbox(0.075, 0.06, 0.78, 0.025), mats.metal, 1.74 + Math.sin(0.06) * 0, 0.5 + i * 0.42, 0, [0, 0, 0], false, false);
  // searchlight on a rotating yoke
  const lightPivot = new THREE.Group();
  lightPivot.position.set(-0.72, 5.95, 0.95);
  const housing = mesh(lightPivot, rbox(0.56, 0.46, 0.72, 0.12), mats.dark, 0, 0, 0);
  mesh(lightPivot, new THREE.CylinderGeometry(0.22, 0.26, 0.18, 14), mats.metal, 0, -0.02, 0.4, [Math.PI / 2, 0, 0]);
  mesh(lightPivot, new THREE.CylinderGeometry(0.19, 0.19, 0.06, 14), mats.glowWarm, 0, -0.02, 0.5, [Math.PI / 2, 0, 0], false, false);
  mesh(lightPivot, rbox(0.14, 0.38, 0.14, 0.04), mats.metal, 0, -0.38, -0.05);
  mesh(lightPivot, rbox(0.7, 0.1, 0.16, 0.04), mats.metal, 0, -0.55, -0.05);
  g.add(lightPivot);

  w.addBox(TX, TZ, 2.95, 2.95, 6.8, 0, { tag: 'tower' });
  w.group.add(g);
  return { group: g, lightPivot };
}

// ---------------------------------------------------------------------------
export function createContainer(w, x, z, rot = 0, color = 'teal', opts = {}) {
  const g = new THREE.Group();
  g.name = 'container';
  const W = 2.6, L = 6.4, H = 2.62;
  const yBase = opts.yBase || 0;
  g.position.set(x, yBase, z);
  g.rotation.y = rot;
  const { mats } = w;
  const bodyMat = color === 'orange' ? mats.orange : color === 'blue' ? mats.blueGrey : color === 'red' ? mats.red : mats.teal;
  const roofMat = color === 'orange' ? mats.orangeDark : color === 'red' ? mats.redDark : mats.tealDark;
  const add = (geo, mat, px, py, pz, r = [0, 0, 0], cast = true, receive = true) => mesh(g, geo, mat, px, py, pz, r, cast, receive);

  add(rbox(W - 0.12, H - 0.2, L - 0.12, 0.06), bodyMat, 0, H / 2, 0);
  add(rbox(W, 0.16, L, 0.035), roofMat, 0, H - 0.06, 0);
  add(rbox(W + 0.04, 0.2, L + 0.04, 0.04), mats.dark, 0, 0.1, 0);
  // corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(rbox(0.17, H, 0.17, 0.04), roofMat, sx * (W / 2 - 0.08), H / 2, sz * (L / 2 - 0.08));
  // corrugated ribs along sides
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 13; i++) {
      add(rbox(0.085, H - 0.42, 0.2, 0.025), roofMat, sx * (W / 2 - 0.035), H / 2, -L / 2 + 0.55 + i * 0.44, [0, 0, 0], false, false);
    }
  }
  // top rails
  for (const sx of [-1, 1]) add(rbox(0.12, 0.13, L, 0.035), mats.dark, sx * (W / 2 - 0.04), H - 0.14, 0);
  // door end (local +Z)
  add(rbox(W - 0.18, H - 0.34, 0.12, 0.035), roofMat, 0, H / 2, L / 2 - 0.02);
  add(rbox(0.06, H - 0.42, 0.16, 0.02), mats.dark, 0, H / 2, L / 2 + 0.045);
  for (const sx of [-0.62, 0.62]) {
    add(new THREE.CylinderGeometry(0.045, 0.045, H - 0.32, 8), mats.metal, sx, H / 2, L / 2 + 0.09, [0, 0, 0], false, false);
    for (let k = 0; k < 3; k++) add(rbox(0.3, 0.06, 0.07, 0.02), mats.metal, sx + (sx > 0 ? -0.13 : 0.13), 0.55 + k * 0.62, L / 2 + 0.12, [0, 0, 0], false, false);
    add(rbox(0.14, 0.18, 0.08, 0.03), mats.dark, sx, 1.28, L / 2 + 0.12, [0, 0, 0], false, false);
  }
  add(rbox(0.14, H - 0.3, 0.09, 0.03), mats.dark, 0, H / 2, L / 2 + 0.06);
  // livery labels
  const labelX = W / 2 + 0.05;
  for (const sx of [-1, 1]) {
    planeLabel(g, opts.label || 'ZERO LOGISTICS', { color: '#f5efdf', width: 1024, height: 180, letterSpacing: 4 }, sx * (W / 2 + 0.005), H * 0.64, -0.4, 3.4, 0.6, [0, sx * Math.PI / 2, 0]);
    const hz = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.24), new THREE.MeshBasicMaterial({ map: hazardTexture('#ffb12b', '#18232f', 6), toneMapped: false }));
    hz.position.set(sx * (W / 2 + 0.012), 0.42, -0.3);
    hz.rotation.y = sx * Math.PI / 2;
    g.add(hz);
    planeLabel(g, opts.code || 'ZR-4471', { color: '#ffb233', width: 512, height: 128, font: '700 100px "Barlow Condensed",sans-serif' }, sx * (W / 2 + 0.014), 1.35, 1.8, 1.0, 0.25, [0, sx * Math.PI / 2, 0], { opacity: 0.9 });
  }
  // roof hazard & corner castings
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(rbox(0.3, 0.18, 0.3, 0.04), mats.dark, sx * (W / 2 - 0.02), H - 0.02, sz * (L / 2 - 0.02));
  w.group.add(g);

  const hx = Math.abs(Math.cos(rot)) * W / 2 + Math.abs(Math.sin(rot)) * L / 2;
  const hz2 = Math.abs(Math.sin(rot)) * W / 2 + Math.abs(Math.cos(rot)) * L / 2;
  const topY = yBase + H;
  w.addBoxRaw({ x, z, halfX: hx, halfZ: hz2, minY: yBase, maxY: topY, tag: 'container' }, opts.collider !== false);
  return g;
}

// ---------------------------------------------------------------------------
export function createSilo(w, x, z, opts = {}) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const { mats } = w;
  const R = 1.55, H = 5.3;
  const add = (geo, mat, px, py, pz, r = [0, 0, 0]) => mesh(g, geo, mat, px, py, pz, r);
  add(new THREE.CylinderGeometry(R + 0.22, R + 0.3, 0.42, 22), mats.concrete, 0, 0.21, 0);
  add(new THREE.CylinderGeometry(R, R, H, 22), opts.color === 'teal' ? mats.teal : mats.cream, 0, H / 2 + 0.35, 0);
  add(new THREE.CylinderGeometry(R + 0.045, R + 0.045, 0.42, 22), mats.orange, 0, 1.0, 0);
  add(new THREE.CylinderGeometry(R + 0.04, R + 0.04, 0.32, 22), mats.tealDark, 0, 3.4, 0);
  add(new THREE.CylinderGeometry(R + 0.05, R + 0.05, 0.3, 22), mats.orange, 0, H - 0.15, 0);
  add(new THREE.SphereGeometry(R, 22, 10, 0, TAU, 0, Math.PI / 2), mats.roofTeal, 0, H + 0.35, 0);
  add(new THREE.CylinderGeometry(0.22, 0.28, 0.4, 10), mats.metal, 0, H + R + 0.32, 0);
  add(new THREE.SphereGeometry(0.11, 8, 6), mats.glowRed, 0, H + R + 0.6, 0, [0, 0, 0], false, false);
  // vertical seam & ladder rails
  add(rbox(0.08, H, 0.1, 0.03), mats.metal, R + 0.01, H / 2 + 0.35, 0);
  for (const zz of [-0.28, 0.28]) add(new THREE.CylinderGeometry(0.035, 0.035, H - 0.6, 6), mats.metal, R + 0.12, H / 2 + 0.35, zz, [0, 0, 0], false, false);
  for (let i = 0; i < 11; i++) add(rbox(0.07, 0.055, 0.6, 0.02), mats.metal, R + 0.11, 0.8 + i * 0.4, 0, [0, 0, 0], false, false);
  // emblem
  planeLabel(g, 'Z-01', { color: '#f6f1e4', width: 512, height: 256, font: '900 170px "Barlow Condensed",sans-serif' }, 0, 2.35, -R - 0.045, 1.5, 0.75, [0, Math.PI, 0]);
  w.group.add(g);
  w.addCircle(x, z, R + 0.08, H + 1.2, 0, { tag: 'silo' });
  return g;
}

// ---------------------------------------------------------------------------
export function createCommsTower(w) {
  const g = new THREE.Group();
  g.name = 'comms-tower';
  g.position.set(-24.2, 0, -11.4);
  const { mats } = w;
  const add = (geo, mat, px, py, pz, r = [0, 0, 0], cast = true) => mesh(g, geo, mat, px, py, pz, r, cast, false);
  add(rbox(2.0, 0.3, 2.0, 0.07), mats.concrete, 0, 0.15, 0);
  add(rbox(1.5, 1.0, 1.5, 0.12), mats.tealDark, 0, 0.8, 0);
  add(rbox(1.6, 0.25, 1.6, 0.06), mats.orange, 0, 1.4, 0);
  // lattice mast
  const H = 11.5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.07, 0.11, H, 6), mats.metal, sx * 0.65, 1.4 + H / 2, sz * 0.65, [-sz * 0.05, 0, sx * 0.05]);
  }
  for (let i = 0; i < 6; i++) {
    const y = 2.2 + i * 1.75;
    const s = 1 - i * 0.045;
    add(rbox(1.35 * s, 0.08, 0.08, 0.02), mats.orange, 0, y, 0.65 * s, [0, 0, 0], false);
    add(rbox(1.35 * s, 0.08, 0.08, 0.02), mats.orange, 0, y, -0.65 * s, [0, 0, 0], false);
    add(rbox(0.08, 0.08, 1.35 * s, 0.02), mats.orange, 0.65 * s, y, 0, [0, 0, 0], false);
    add(rbox(0.08, 0.08, 1.35 * s, 0.02), mats.orange, -0.65 * s, y, 0, [0, 0, 0], false);
    add(rbox(1.55 * s, 0.06, 0.06, 0.02), mats.metal, 0, y + 0.8, 0.58 * s, [0, 0, 0.65], false);
    add(rbox(0.06, 0.06, 1.55 * s, 0.02), mats.metal, 0.58 * s, y + 0.8, 0, [0.65, 0, 0], false);
  }
  // microwave drums & antenna panels
  for (const [dx, dy, dz] of [[0, 7.0, 0.85], [0.82, 8.8, 0], [-0.82, 10.0, 0], [0, 6.2, -0.85]]) {
    add(new THREE.CylinderGeometry(0.52, 0.52, 0.26, 16), mats.cream, dx, 1.4 + dy, dz, [Math.PI / 2, dz === 0 ? Math.PI / 2 : 0, 0]);
    add(new THREE.CylinderGeometry(0.16, 0.16, 0.36, 8), mats.orange, dx, 1.4 + dy, dz, [Math.PI / 2, dz === 0 ? Math.PI / 2 : 0, 0], false);
  }
  // top antenna & beacon
  add(new THREE.CylinderGeometry(0.06, 0.08, 1.8, 8), mats.metal, 0, 1.4 + H + 0.7, 0);
  add(rbox(0.9, 0.07, 0.07, 0.025), mats.orange, 0, 1.4 + H + 0.5, 0);
  add(new THREE.SphereGeometry(0.16, 10, 8), mats.glowRed, 0, 1.4 + H + 1.65, 0, [0, 0, 0], false);
  w.addBoxRaw({ x: -24.2, z: -11.4, halfX: 1.1, halfZ: 1.1, minY: 0, maxY: 2.6, tag: 'comms' });
  w.group.add(g);
  return g;
}
