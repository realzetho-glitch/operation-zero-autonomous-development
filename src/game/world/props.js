import * as THREE from 'three';
import { rbox, canvasTexture, labelTexture, hazardTexture, rand, TAU } from '../utils.js';

// ---------------------------------------------------------------------------
// Tactical props & set dressing: crates, sandbags, barriers, explosive fuel
// barrels, lamp posts, waving flags and the tactical sitrep board.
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

function rotFootprint(w, d, rot) {
  return {
    hx: Math.abs(Math.cos(rot)) * w / 2 + Math.abs(Math.sin(rot)) * d / 2,
    hz: Math.abs(Math.sin(rot)) * w / 2 + Math.abs(Math.cos(rot)) * d / 2,
  };
}

// ------------------------------------------------------------------ crates
function addCrateModel(parent, x, y, z, w, h, d, rot, style, mats) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rot;
  parent.add(g);
  const bodyMat = style === 'military' ? mats.crateTeal : style === 'orange' ? mats.crateOrange : style === 'dark' ? mats.crateDark : mats.crateWood;
  const trimMat = style === 'military' ? mats.cream : style === 'orange' ? mats.dark : style === 'dark' ? mats.metal : mats.crateWoodDark;
  const add = (geo, mat, px, py, pz, r = [0, 0, 0], cast = true) => mesh(g, geo, mat, px, py, pz, r, cast, true);
  add(rbox(w - 0.08, h - 0.08, d - 0.08, 0.07), bodyMat, 0, 0, 0);
  // heavy frame
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(rbox(0.12, h + 0.02, 0.12, 0.03), trimMat, sx * (w / 2 - 0.045), 0, sz * (d / 2 - 0.045));
  }
  for (const sy of [-1, 1]) {
    add(rbox(w + 0.01, 0.11, 0.105, 0.03), trimMat, 0, sy * (h / 2 - 0.04), d / 2 - 0.045);
    add(rbox(w + 0.01, 0.11, 0.105, 0.03), trimMat, 0, sy * (h / 2 - 0.04), -d / 2 + 0.045);
    add(rbox(0.105, 0.11, d + 0.01, 0.03), trimMat, w / 2 - 0.045, sy * (h / 2 - 0.04), 0);
    add(rbox(0.105, 0.11, d + 0.01, 0.03), trimMat, -w / 2 + 0.045, sy * (h / 2 - 0.04), 0);
  }
  // X-braces on both broad faces
  const diag = Math.hypot(w - 0.28, h - 0.28);
  const ang = Math.atan2(h - 0.28, w - 0.28);
  for (const sz of [-1, 1]) {
    for (const s of [-1, 1]) {
      add(rbox(diag, 0.095, 0.055, 0.022), trimMat, 0, 0, sz * (d / 2 - 0.015), [0, 0, s * ang], false);
    }
    // emblem plate
    add(rbox(0.42, 0.3, 0.05, 0.03), style === 'military' ? mats.orange : mats.tealDark, 0, 0.04, sz * (d / 2 + 0.02), [0, 0, 0], false);
    add(rbox(0.22, 0.055, 0.04, 0.015), mats.cream, 0, 0.09, sz * (d / 2 + 0.05), [0, 0, 0], false);
    add(rbox(0.22, 0.055, 0.04, 0.015), mats.cream, 0, -0.02, sz * (d / 2 + 0.05), [0, 0, 0], false);
  }
  // lid seam + corner bolts
  add(rbox(w - 0.16, 0.05, d - 0.04, 0.02), trimMat, 0, h / 2 - 0.13, 0, [0, 0, 0], false);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(new THREE.SphereGeometry(0.035, 6, 5), mats.metal, sx * (w / 2 - 0.045), h / 2 + 0.012, sz * (d / 2 - 0.045), [0, 0, 0], false);
  }
  return g;
}

export function createCrateStack(w, x, z, opts = {}) {
  const { rot = 0, style = 'wood', top = null, collider = true, s = 1, yBase = 0 } = opts;
  const parent = new THREE.Group();
  parent.name = 'crate-stack';
  w.group.add(parent);
  const ww = 1.34 * s, hh = 1.14 * s, dd = 1.24 * s;
  addCrateModel(parent, x, yBase + hh / 2, z, ww, hh, dd, rot, style, w.mats);
  let topH = 0;
  if (top) {
    const tw = 0.92 * s, th = 0.76 * s, td = 0.9 * s;
    addCrateModel(parent, x + Math.cos(rot) * 0.05, yBase + hh + th / 2, z + Math.sin(rot) * 0.05, tw, th, td, rot + (top === 'turn' ? 0.32 : 0), top === 'military' ? 'military' : top === 'orange' ? 'orange' : 'wood', w.mats);
    topH = th;
  }
  if (collider) {
    const fp = rotFootprint(ww + 0.05, dd + 0.05, rot);
    w.addBoxRaw({ x, z, halfX: fp.hx, halfZ: fp.hz, minY: yBase, maxY: yBase + hh + topH, tag: 'crate' });
  }
  return parent;
}

// ------------------------------------------------------------------ sandbags
export function createSandbags(w, x, z, opts = {}) {
  const { rot = 0, count = 6, layers = 3 } = opts;
  const g = new THREE.Group();
  g.name = 'sandbag-wall';
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  w.group.add(g);
  const step = 0.66;
  for (let l = 0; l < layers; l++) {
    const n = count - l;
    for (let i = 0; i < n; i++) {
      const bag = mesh(
        g, rbox(0.7, 0.34 - l * 0.015, 0.42, 0.17, 3),
        (i + l) % 3 === 0 ? w.mats.sandDark : i % 2 ? w.mats.sand : w.mats.sandLight,
        (i - (n - 1) / 2) * step + (l % 2 ? 0.08 : -0.04), 0.17 + l * 0.31, (i % 2 ? 1 : -1) * 0.035 + (l % 2 ? 0.04 : -0.04),
        [0.02 * (i % 2 ? 1 : -1), (i * 0.7 + l) % 0.35 - 0.17, 0.04 * (i % 2 ? 1 : -1)]
      );
      // stitched seams for extra detail
      for (const sx of [-1, 1]) {
        mesh(g, rbox(0.045, 0.28, 0.44, 0.02), w.mats.sandDark, bag.position.x + sx * 0.31, bag.position.y, bag.position.z, [0, 0, 0], false, false);
      }
    }
  }
  if (opts.barricade) {
    mesh(g, rbox(count * step + 0.4, 0.07, 0.1, 0.03), w.mats.crateWoodDark, 0, 1.12, -0.22, [0, 0, 0]);
    mesh(g, rbox(0.06, 1.2, 0.06, 0.02), w.mats.crateWoodDark, (count * step) / 2 + 0.1, 0.58, -0.22);
    mesh(g, rbox(0.06, 1.2, 0.06, 0.02), w.mats.crateWoodDark, -(count * step) / 2 - 0.1, 0.58, -0.22);
  }
  const fw = count * step + 0.15, fd = 0.78;
  const fp = rotFootprint(fw, fd, rot);
  w.addBoxRaw({ x, z, halfX: fp.hx, halfZ: fp.hz, minY: 0, maxY: layers * 0.31 + 0.1, tag: 'sandbags' });
  return g;
}

// ------------------------------------------------------------------ concrete barrier
export function createBarrier(w, x, z, rot = 0, opts = {}) {
  const g = new THREE.Group();
  g.name = 'jersey-barrier';
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  w.group.add(g);
  mesh(g, rbox(2.6, 0.26, 0.82, 0.07), w.mats.concreteDark, 0, 0.13, 0);
  mesh(g, rbox(2.4, 0.72, 0.58, 0.1), w.mats.concrete, 0, 0.6, 0);
  mesh(g, rbox(2.48, 0.3, 0.36, 0.09), w.mats.concreteLight, 0, 1.0, 0);
  mesh(g, rbox(2.2, 0.09, 0.4, 0.03), w.mats.dark, 0, 1.17, 0, [0, 0, 0], false);
  // reflective hazard patches on both faces
  const hzMat = new THREE.MeshBasicMaterial({ map: hazardTexture(opts.color || '#ff9b2e', '#222c38', 4), toneMapped: false });
  for (const s of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.22), hzMat);
    strip.position.set(0, 0.7, s * 0.3);
    if (s < 0) strip.rotation.y = Math.PI;
    g.add(strip);
  }
  // lifting eyes
  for (const sx of [-1, 1]) mesh(g, new THREE.TorusGeometry(0.09, 0.03, 6, 10, Math.PI), w.mats.metal, sx * 0.7, 1.21, 0, [0, 0, 0], false, false);
  const fp = rotFootprint(2.65, 0.86, rot);
  w.addBoxRaw({ x, z, halfX: fp.hx, halfZ: fp.hz, minY: 0, maxY: 1.22, tag: 'barrier' });
  return g;
}

// ------------------------------------------------------------------ explosive barrels
export function createBarrel(w, x, z) {
  const g = new THREE.Group();
  g.name = 'fuel-barrel';
  const y0 = w.heightAt(x, z);
  g.position.set(x, y0, z);
  w.group.add(g);
  const { mats } = w;
  mesh(g, new THREE.CylinderGeometry(0.44, 0.46, 1.12, 18), mats.barrelRed, 0, 0.6, 0);
  mesh(g, new THREE.CylinderGeometry(0.49, 0.49, 0.09, 18), mats.dark, 0, 0.06, 0);
  mesh(g, new THREE.CylinderGeometry(0.49, 0.49, 0.1, 18), mats.dark, 0, 1.15, 0);
  mesh(g, new THREE.CylinderGeometry(0.47, 0.47, 0.055, 18), mats.barrelRedDark, 0, 0.43, 0);
  mesh(g, new THREE.CylinderGeometry(0.47, 0.47, 0.055, 18), mats.barrelRedDark, 0, 0.83, 0);
  mesh(g, new THREE.CylinderGeometry(0.475, 0.475, 0.24, 18), mats.cream, 0, 0.63, 0, [0, 0, 0], false);
  mesh(g, new THREE.CylinderGeometry(0.39, 0.39, 0.04, 16), mats.metal, 0, 1.19, 0, [0, 0, 0], false);
  mesh(g, new THREE.CylinderGeometry(0.075, 0.075, 0.055, 10), mats.dark, 0.17, 1.215, -0.08, [0, 0, 0], false);
  // hazard label + warning triangle
  const label = canvasTexture(256, 256, (ctx, S) => {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#ffcf3a';
    ctx.beginPath(); ctx.moveTo(S / 2, 22); ctx.lineTo(S - 20, S - 28); ctx.lineTo(20, S - 28); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#1a1c22'; ctx.lineWidth = 16; ctx.stroke();
    ctx.fillStyle = '#1a1c22';
    ctx.beginPath(); ctx.moveTo(S / 2, 76); ctx.lineTo(S / 2 + 38, 176); ctx.lineTo(S / 2 - 38, 176); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffcf3a';
    ctx.beginPath(); ctx.moveTo(S / 2, 102); ctx.lineTo(S / 2 + 18, 158); ctx.lineTo(S / 2 - 18, 158); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1a1c22'; ctx.fillRect(S / 2 - 9, 120, 18, 22); ctx.beginPath(); ctx.arc(S / 2, 154, 9, 0, TAU); ctx.fill();
  });
  const lm = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.38), new THREE.MeshBasicMaterial({ map: label, transparent: true, toneMapped: false }));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.6;
    const m = lm.clone();
    m.position.set(Math.sin(a) * 0.472, 0.63, Math.cos(a) * 0.472);
    m.rotation.y = a;
    g.add(m);
  }
  // small status beacon
  const beacon = mesh(g, rbox(0.12, 0.06, 0.12, 0.025), mats.glowOrange, 0, 1.25, 0.12, [0, 0, 0], false, false);

  const col = w.addCircle(x, z, 0.5, 1.26, y0, { tag: 'barrel', barrel: true });
  col.hp = 40;
  col.maxHp = 40;
  col.group = g;
  col.beacon = beacon;
  col.baseY = y0;
  col.alive = true;
  w.barrels.push(col);
  return g;
}

// ------------------------------------------------------------------ lamp posts
export function createLampPost(w, x, z, rot = 0) {
  const g = new THREE.Group();
  g.name = 'lamp-post';
  const y0 = w.heightAt(x, z);
  g.position.set(x, y0, z);
  g.rotation.y = rot;
  w.group.add(g);
  const { mats } = w;
  mesh(g, rbox(0.46, 0.22, 0.46, 0.07), mats.concrete, 0, 0.11, 0);
  mesh(g, rbox(0.32, 0.36, 0.32, 0.06), mats.dark, 0, 0.38, 0);
  mesh(g, new THREE.CylinderGeometry(0.065, 0.095, 4.4, 10), mats.metal, 0, 2.6, 0);
  mesh(g, rbox(0.3, 0.22, 0.3, 0.05), mats.orange, 0, 1.0, 0);
  // curved arm made of two segments
  mesh(g, rbox(1.35, 0.09, 0.09, 0.035), mats.metal, 0.6, 4.82, 0, [0, 0, 0.12]);
  mesh(g, rbox(0.1, 0.5, 0.1, 0.035), mats.dark, 0.0, 4.9, 0, [0, 0, -0.55]);
  // lamp head
  mesh(g, rbox(0.78, 0.16, 0.36, 0.07), mats.dark, 1.28, 4.75, 0, [0, 0, 0.06]);
  mesh(g, rbox(0.6, 0.06, 0.25, 0.025), mats.glowWarm, 1.3, 4.655, 0, [0, 0, 0.06], false, false);
  mesh(g, rbox(0.22, 0.07, 0.28, 0.02), mats.accent, 1.55, 4.83, 0, [0, 0, 0.06], false, false);
  // hanging banner
  mesh(g, rbox(0.07, 0.62, 0.42, 0.025), mats.teal, 0.05, 3.65, 0.27, [0, 0, 0], false, false);
  mesh(g, rbox(0.08, 0.12, 0.44, 0.02), mats.orange, 0.05, 3.93, 0.27, [0, 0, 0], false, false);
  w.addCircle(x, z, 0.24, 4.8, y0, { tag: 'lamp' });
  return g;
}

// ------------------------------------------------------------------ flags
export function createFlag(w, x, z, opts = {}) {
  const { height = 7.2, color = '#128494', accent = '#ff9a32', text = 'Z', rot = 0 } = opts;
  const y0 = w.heightAt(x, z);
  const g = new THREE.Group();
  g.position.set(x, y0, z);
  g.rotation.y = rot;
  w.group.add(g);
  const { mats } = w;
  mesh(g, new THREE.CylinderGeometry(0.42, 0.52, 0.28, 14), mats.concrete, 0, 0.14, 0);
  mesh(g, new THREE.CylinderGeometry(0.13, 0.22, 0.46, 12), mats.dark, 0, 0.48, 0);
  mesh(g, new THREE.CylinderGeometry(0.055, 0.075, height, 10), mats.metal, 0, 0.7 + height / 2, 0);
  mesh(g, new THREE.SphereGeometry(0.14, 10, 8), mats.orange, 0, 0.7 + height + 0.08, 0);
  // flag texture
  const tex = canvasTexture(768, 432, (ctx, W, H) => {
    ctx.fillStyle = color; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 8; i++) ctx.fillRect(0, i * H / 8, W, 8);
    ctx.fillStyle = accent; ctx.fillRect(0, H * 0.72, W, H * 0.12);
    ctx.fillStyle = '#0f2433'; ctx.fillRect(0, H * 0.84, W, H * 0.16);
    ctx.strokeStyle = '#f5efe1'; ctx.lineWidth = 14;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + Math.PI / 6; ctx.lineTo(W * 0.3 + Math.cos(a) * 112, H * 0.38 + Math.sin(a) * 112); }
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#f5efe1'; ctx.font = '900 170px "Barlow Condensed","Arial Narrow",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, W * 0.3, H * 0.4);
    ctx.font = '700 60px "Rajdhani","Arial",sans-serif'; ctx.fillStyle = '#f5efe1'; ctx.textAlign = 'left';
    ctx.fillText('ZERO', W * 0.48, H * 0.32);
    ctx.fillText('STATION', W * 0.48, H * 0.32 + 62);
  }, { anisotropy: 4 });
  const geo = new THREE.PlaneGeometry(2.7, 1.52, 14, 6);
  geo.translate(1.35, 0, 0);
  const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 });
  const flag = new THREE.Mesh(geo, mat);
  flag.position.set(0.06, 0.7 + height - 0.95, 0);
  flag.castShadow = true;
  g.add(flag);
  const cloth = { mesh: flag, base: geo.attributes.position.array.slice(), width: 2.7, phase: Math.random() * TAU, amp: 0.2 };
  w.flags.push(cloth);
  // small halyard line + clips
  mesh(g, new THREE.CylinderGeometry(0.018, 0.018, 1.6, 5), mats.cream, 0.05, 0.7 + height - 0.95, -0.06, [0, 0, 0], false, false);
  w.addCircle(x, z, 0.36, height, y0, { tag: 'flagpole' });
  return g;
}

// ------------------------------------------------------------------ tactical sitrep board
export function createSitrepBoard(w, x, z, rot = -0.55) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  w.group.add(g);
  const { mats } = w;
  mesh(g, rbox(3.0, 0.24, 0.7, 0.06), mats.dark, 0, 0.12, 0);
  for (const s of [-1, 1]) {
    mesh(g, new THREE.CylinderGeometry(0.09, 0.11, 2.25, 8), mats.tealDark, s * 1.05, 1.3, 0);
    mesh(g, rbox(0.3, 0.18, 0.32, 0.05), mats.orange, s * 1.05, 0.38, 0);
  }
  mesh(g, rbox(2.72, 1.75, 0.18, 0.09), mats.dark, 0, 2.25, -0.04);
  mesh(g, rbox(2.52, 1.55, 0.08, 0.04), mats.teal, 0, 2.25, 0.06);
  const tex = canvasTexture(1024, 640, (ctx, W, H) => {
    ctx.fillStyle = '#0c2533'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(90,230,255,0.12)'; ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) { ctx.beginPath(); ctx.moveTo(i * W / 15, 0); ctx.lineTo(i * W / 15, H); ctx.stroke(); }
    for (let i = 0; i < 10; i++) { ctx.beginPath(); ctx.moveTo(0, i * H / 9); ctx.lineTo(W, i * H / 9); ctx.stroke(); }
    ctx.fillStyle = '#5cecff'; ctx.font = '700 34px "Rajdhani","Arial",sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('TACTICAL SITREP // ZERO STATION', 42, 58);
    ctx.fillStyle = '#f5efe1'; ctx.font = '900 70px "Barlow Condensed","Arial Narrow",sans-serif';
    ctx.fillText('HOLD THE LINE', 42, 132);
    ctx.strokeStyle = 'rgba(92,236,255,0.5)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(42, 156); ctx.lineTo(W - 42, 156); ctx.stroke();
    // stylised minimap
    ctx.strokeStyle = '#5cecff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(238, 392, 150, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,166,57,0.9)'; ctx.fillRect(182, 348, 112, 78);
    ctx.fillStyle = '#5cecff'; ctx.beginPath(); ctx.arc(238, 388, 16, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ctx.beginPath(); ctx.arc(238 + Math.cos(a) * 140, 392 + Math.sin(a) * 140, 8, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#ffb233'; ctx.font = '700 30px "Rajdhani","Arial",sans-serif'; ctx.fillText('HOSTILE DROP ZONES', 440, 236);
    ctx.fillStyle = '#f5efe1'; ctx.font = '700 40px "Barlow Condensed","Arial Narrow",sans-serif';
    ctx.fillText('01  SECURE THE CORE', 440, 302);
    ctx.fillText('02  SURVIVE FIVE WAVES', 440, 360);
    ctx.fillText('03  TERMINATE WARDEN ZERO', 440, 418);
    ctx.fillStyle = '#ffb233'; ctx.fillText('05 WAVES  //  48 HOSTILES', 440, 500);
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = '700 26px "Rajdhani","Arial",sans-serif';
    ctx.fillText('GOOD LUCK, VANGUARD.', 440, 566);
  }, { anisotropy: 4 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 1.48), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.position.set(0, 2.25, 0.115);
  g.add(screen);
  const hz = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 0.14), new THREE.MeshBasicMaterial({ map: hazardTexture('#ffb233', '#18232f', 6), toneMapped: false }));
  hz.position.set(0, 1.34, 0.13);
  g.add(hz);
  const fp = rotFootprint(3.1, 0.75, rot);
  w.addBoxRaw({ x, z, halfX: fp.hx, halfZ: fp.hz, minY: 0, maxY: 3.15, tag: 'board' });
  return g;
}

// ------------------------------------------------------------------ small dressing
export function createTableCluster(w, x, z, rot = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  w.group.add(g);
  const { mats } = w;
  // field workbench with ammo boxes & a radio
  mesh(g, rbox(1.9, 0.12, 0.85, 0.04), mats.wood, 0, 0.92, 0);
  mesh(g, rbox(1.8, 0.08, 0.75, 0.03), mats.dark, 0, 0.82, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(g, rbox(0.1, 0.82, 0.1, 0.03), mats.metal, sx * 0.8, 0.41, sz * 0.31);
  mesh(g, rbox(0.6, 0.28, 0.38, 0.05), mats.crateTeal, -0.5, 1.12, 0.02);
  mesh(g, rbox(0.42, 0.24, 0.32, 0.05), mats.orange, 0.0, 1.1, -0.1);
  mesh(g, rbox(0.5, 0.34, 0.32, 0.06), mats.dark, 0.58, 1.15, 0.05);
  mesh(g, rbox(0.26, 0.16, 0.04, 0.02), mats.glow, 0.58, 1.19, 0.22, [0, 0, 0], false, false);
  mesh(g, new THREE.CylinderGeometry(0.02, 0.02, 0.62, 5), mats.metal, 0.78, 1.45, -0.06, [0, 0, -0.12]);
  w.addBoxRaw({ x, z, halfX: 1.2, halfZ: 0.7, minY: 0, maxY: 1.3, tag: 'table' });
  return g;
}

export function createGenerator(w, x, z, rot = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  w.group.add(g);
  const { mats } = w;
  mesh(g, rbox(1.7, 0.22, 1.0, 0.05), mats.dark, 0, 0.11, 0);
  mesh(g, rbox(1.55, 1.05, 0.88, 0.1), mats.orange, 0, 0.76, 0);
  mesh(g, rbox(1.6, 0.16, 0.94, 0.05), mats.cream, 0, 1.31, 0);
  mesh(g, rbox(0.72, 0.62, 0.07, 0.03), mats.dark, -0.3, 0.78, 0.46);
  for (let i = 0; i < 4; i++) mesh(g, rbox(0.6, 0.055, 0.08, 0.02), mats.metal, -0.3, 0.56 + i * 0.14, 0.5, [0, 0, 0], false, false);
  mesh(g, rbox(0.34, 0.22, 0.08, 0.03), mats.glow, 0.46, 0.95, 0.46, [0, 0, 0], false, false);
  mesh(g, new THREE.CylinderGeometry(0.09, 0.09, 0.72, 8), mats.metal, 0.44, 1.68, -0.22);
  mesh(g, rbox(2.2, 0.07, 0.07, 0.025), mats.dark, 0, 1.5, -0.3, [0, 0, 0], false);
  const fp = rotFootprint(1.85, 1.1, rot);
  w.addBoxRaw({ x, z, halfX: fp.hx, halfZ: fp.hz, minY: 0, maxY: 1.45, tag: 'generator' });
  return g;
}
