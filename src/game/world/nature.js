import * as THREE from 'three';
import { terrainHeight, pathFactor, mulberry32 } from './terrain.js';
import { TAU, rand } from '../utils.js';

// ---------------------------------------------------------------------------
// Instanced island nature: stylized low-poly trees, boulders, bushes, grass
// tufts and wildflowers. Everything is instanced (a handful of draw calls).
// ---------------------------------------------------------------------------

const LEAF_PALETTES = [0x3c9645, 0x59b54c, 0x79c756, 0x46a35a, 0x8acb58, 0x2f8a52];

export function createNature(w) {
  const rng = mulberry32(90210);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // ================================================================ TREES
  const curated = [
    [-10.2, 21.2, 1.0, 0], [10.8, 20.8, 0.92, 1],
    [-25.5, 7.2, 1.05, 0], [-27.2, 18.4, 1.12, 2], [25.8, 20.2, 1.08, 1], [27.0, 9.6, 0.95, 0],
    [-20.5, 27.2, 1.0, 0], [21.2, 27.4, 1.12, 2], [-34.0, 7.4, 1.15, 1], [34.2, -10.2, 1.08, 0],
    [-33.2, -18.2, 1.12, 2], [32.2, -26.2, 1.05, 1], [-13.5, 35.2, 1.0, 0], [14.2, 35.4, 1.06, 2],
    [-39.5, 18.5, 1.05, 1], [38.6, 21.0, 1.0, 0], [-38.2, -27.5, 1.1, 2], [40.0, -25.5, 1.0, 1],
  ];
  const trees = [];
  for (const [x, z, s, autumn] of curated) {
    trees.push({ x, z, s, h: 2.25 + rng() * 0.6, autumn, collide: true, yaw: rng() * TAU });
  }
  // outer forest ring (outside play radius or on the outer slopes)
  let tries = 0;
  while (trees.length < curated.length + 44 && tries++ < 500) {
    const a = rng() * TAU;
    const r = 41.5 + rng() * 8.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (pathFactor(x, z) > 0.22) continue;
    if (terrainHeight(x, z) < -1.6) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.2)) continue;
    const autumn = rng() < 0.16 ? 1 : rng() < 0.2 ? 2 : 0;
    trees.push({ x, z, s: 0.9 + rng() * 0.55, h: 2.3 + rng() * 0.8, autumn, collide: r < 45.0, yaw: rng() * TAU });
  }
  const trunkGeo = new THREE.CylinderGeometry(0.26, 0.48, 1, 7, 2);
  trunkGeo.translate(0, 0.5, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6d4a33, roughness: 0.95, flatShading: true });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  trunks.castShadow = true; trunks.receiveShadow = true;
  const leafGeo = new THREE.IcosahedronGeometry(1, 1);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, flatShading: true });
  const blobsPer = 5;
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, trees.length * blobsPer);
  leaves.castShadow = true; leaves.receiveShadow = false;

  const innerTreeSpots = [];
  let li = 0;
  trees.forEach((t, i) => {
    const y = terrainHeight(t.x, t.z);
    const s = t.s;
    dummy.position.set(t.x, y - 0.08, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.set(s, t.h * s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    if (t.collide) {
      w.addCircle(t.x, t.z, 0.55 * s, t.h * s + 2, y, { tag: 'tree' });
      innerTreeSpots.push({ x: t.x, z: t.z, y });
    }
    const leafCol = t.autumn === 1 ? 0xe3a33a : t.autumn === 2 ? 0xea7d3d : LEAF_PALETTES[Math.floor(rng() * LEAF_PALETTES.length)];
    const blobDefs = [
      [0.1, 1.02, 0.05, 1.5, 1.25, 1.45],
      [-1.05, 0.9, 0.3, 1.08, 0.95, 1.05],
      [1.02, 0.94, -0.15, 1.12, 0.98, 1.1],
      [0.15, 1.38, -0.35, 1.12, 1.0, 1.05],
      [-0.25, 1.08, 0.95, 0.95, 0.8, 0.92],
    ];
    for (const [dx, dy, dz, sx, sy, sz] of blobDefs) {
      dummy.position.set(t.x + dx * s, y + t.h * s * dy + 0.18, t.z + dz * s);
      dummy.rotation.set(rng() * 0.6, rng() * TAU, rng() * 0.5);
      dummy.scale.set(sx * s * (0.94 + rng() * 0.16), sy * s * (0.92 + rng() * 0.16), sz * s * (0.94 + rng() * 0.16));
      dummy.updateMatrix();
      leaves.setMatrixAt(li, dummy.matrix);
      col.setHex(leafCol).offsetHSL((rng() - 0.5) * 0.035, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.1 - dy * 0.03);
      leaves.setColorAt(li, col);
      li++;
    }
  });
  trunks.instanceMatrix.needsUpdate = true;
  leaves.instanceMatrix.needsUpdate = true;
  leaves.instanceColor.needsUpdate = true;
  trunks.frustumCulled = false; leaves.frustumCulled = false;
  w.group.add(trunks, leaves);

  // ================================================================ ROCKS
  const rockDefs = [
    [-31.2, 14.0, 1.35, true], [31.2, 15.6, 1.15, true], [-29.6, -22.6, 1.45, true], [28.8, -31.8, 1.25, true],
    [-8.2, -34.4, 1.3, true], [10.4, -37.6, 1.0, true], [38.0, 25.0, 1.15, true], [-37.5, 28.5, 1.2, true],
    [-41.0, -8.0, 1.1, true], [22.0, 37.6, 1.05, true], [-22.5, 37.0, 1.15, true],
  ];
  const rocks = [...rockDefs.map(([x, z, s, c]) => ({ x, z, s, collide: c }))];
  tries = 0;
  while (rocks.length < 40 && tries++ < 400) {
    const a = rng() * TAU, r = 43.5 + rng() * 7.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const y = terrainHeight(x, z);
    if (y < -2.2 || pathFactor(x, z) > 0.25) continue;
    rocks.push({ x, z, s: 0.55 + rng() * 1.15, collide: false });
  }
  // small decorative stones inside the compound edges
  for (let i = 0; i < 16; i++) {
    const a = rng() * TAU, r = 26 + rng() * 8;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (pathFactor(x, z) > 0.12 || !w.isFree(x, z, 0.9)) continue;
    rocks.push({ x, z, s: 0.25 + rng() * 0.3, collide: false });
  }
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  // jitter vertices slightly for natural, hand-sculpted silhouettes
  {
    const p = rockGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 0.88 + rng() * 0.25;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.85, p.getZ(i) * k);
    }
    rockGeo.computeVertexNormals();
  }
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.94, flatShading: true, vertexColors: false });
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
  rockMesh.castShadow = true; rockMesh.receiveShadow = true;
  rocks.forEach((r, i) => {
    const y = terrainHeight(r.x, r.z);
    dummy.position.set(r.x, y + r.s * 0.34, r.z);
    dummy.rotation.set(rng() * 0.5, rng() * TAU, rng() * 0.4);
    dummy.scale.set(r.s * (1.0 + rng() * 0.35), r.s * (0.72 + rng() * 0.3), r.s * (0.95 + rng() * 0.3));
    dummy.updateMatrix();
    rockMesh.setMatrixAt(i, dummy.matrix);
    const tint = rng();
    col.setHex(tint < 0.4 ? 0x928f89 : tint < 0.75 ? 0x7f858a : 0xa79d8e).offsetHSL(0, 0, (rng() - 0.5) * 0.06);
    rockMesh.setColorAt(i, col);
    if (r.collide) w.addCircle(r.x, r.z, r.s * 0.86, r.s * 1.25, y, { tag: 'rock' });
  });
  rockMesh.instanceMatrix.needsUpdate = true;
  rockMesh.instanceColor.needsUpdate = true;
  rockMesh.frustumCulled = false;
  w.group.add(rockMesh);

  // ================================================================ BUSHES
  const bushSpots = [];
  tries = 0;
  while (bushSpots.length < 44 && tries++ < 500) {
    const a = rng() * TAU, r = 25.8 + rng() * 19;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (pathFactor(x, z) > 0.1) continue;
    if (terrainHeight(x, z) < -0.6) continue;
    if (!w.isFree(x, z, 0.9)) continue;
    bushSpots.push({ x, z, s: 0.42 + rng() * 0.45 });
  }
  // a few foundation shrubs near buildings for a lived-in look
  for (const [x, z, s] of [[-9.0, -12.0, 0.55], [9.4, -12.2, 0.5], [-22.6, -4.2, 0.58], [22.4, -2.4, 0.52], [8.0, 17.8, 0.42], [-8.3, 17.6, 0.45]]) {
    if (w.isFree(x, z, 0.5)) bushSpots.push({ x, z, s });
  }
  const bushGeo = new THREE.IcosahedronGeometry(1, 1);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushSpots.length * 2);
  bushes.castShadow = true;
  let bi = 0;
  for (const b of bushSpots) {
    const y = terrainHeight(b.x, b.z);
    for (let k = 0; k < 2; k++) {
      dummy.position.set(b.x + (k ? 0.38 * b.s : 0), y + b.s * (0.5 + k * 0.12), b.z + (k ? 0.15 * b.s : 0));
      dummy.rotation.set(0, rng() * TAU, 0);
      dummy.scale.set(b.s * (1.25 - k * 0.3), b.s * (0.85 - k * 0.1), b.s * (1.15 - k * 0.2));
      dummy.updateMatrix();
      bushes.setMatrixAt(bi, dummy.matrix);
      col.setHex(k ? 0x5eb34d : 0x3f9a4b).offsetHSL((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.08);
      bushes.setColorAt(bi, col);
      bi++;
    }
  }
  bushes.instanceMatrix.needsUpdate = true; bushes.instanceColor.needsUpdate = true;
  bushes.frustumCulled = false;
  w.group.add(bushes);

  // ================================================================ GRASS TUFTS
  const tuftGeo = new THREE.ConeGeometry(0.12, 0.55, 4);
  tuftGeo.translate(0, 0.24, 0);
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const tufts = [];
  tries = 0;
  while (tufts.length < 460 && tries++ < 2400) {
    const a = rng() * TAU, r = 13 + rng() * 32.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (pathFactor(x, z) > 0.15) continue;
    if (terrainHeight(x, z) < -0.5) continue;
    if (r < 27 && !w.isFree(x, z, 0.55)) continue;
    // sparse inside the paved compound, dense outside
    if (r < 26.5 && rng() < 0.58) continue;
    tufts.push({ x, z, s: 0.7 + rng() * 0.95, yaw: rng() * TAU });
  }
  const grassMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tufts.length);
  grassMesh.castShadow = false; grassMesh.receiveShadow = false;
  tufts.forEach((t, i) => {
    dummy.position.set(t.x, terrainHeight(t.x, t.z) - 0.02, t.z);
    dummy.rotation.set((rng() - 0.5) * 0.25, t.yaw, (rng() - 0.5) * 0.25);
    dummy.scale.set(t.s, t.s * (0.8 + rng() * 0.5), t.s);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
    col.setHex(rng() < 0.25 ? 0x8cc957 : rng() < 0.5 ? 0x5bb349 : 0x459a43).offsetHSL(0, 0, (rng() - 0.5) * 0.06);
    grassMesh.setColorAt(i, col);
  });
  grassMesh.instanceMatrix.needsUpdate = true; grassMesh.instanceColor.needsUpdate = true;
  grassMesh.frustumCulled = false;
  w.group.add(grassMesh);

  // ================================================================ FLOWERS
  const flowerSpots = [];
  tries = 0;
  while (flowerSpots.length < 95 && tries++ < 600) {
    const a = rng() * TAU, r = 15 + rng() * 29;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (pathFactor(x, z) > 0.1) continue;
    if (r < 27 && !w.isFree(x, z, 0.45)) continue;
    flowerSpots.push({ x, z, y: terrainHeight(x, z), c: rng(), s: 0.7 + rng() * 0.6 });
  }
  const petalGeo = new THREE.IcosahedronGeometry(0.1, 0);
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, flatShading: true, emissive: 0x222222, emissiveIntensity: 0.2 });
  const petals = new THREE.InstancedMesh(petalGeo, petalMat, flowerSpots.length);
  const stemGeo = new THREE.CylinderGeometry(0.018, 0.025, 0.26, 4);
  stemGeo.translate(0, 0.13, 0);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3f8a43, roughness: 0.9 });
  const stems = new THREE.InstancedMesh(stemGeo, stemMat, flowerSpots.length);
  const flowerCols = [0xfff3d6, 0xffd447, 0xff8a6b, 0xff9bd1, 0x8fe7ff, 0xffb14a];
  flowerSpots.forEach((f, i) => {
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, rng() * TAU, 0);
    dummy.scale.setScalar(f.s);
    dummy.updateMatrix(); stems.setMatrixAt(i, dummy.matrix);
    dummy.position.set(f.x, f.y + 0.29 * f.s, f.z);
    dummy.scale.set(f.s * 1.2, f.s * 0.85, f.s * 1.2);
    dummy.rotation.set(rng(), rng() * TAU, rng());
    dummy.updateMatrix(); petals.setMatrixAt(i, dummy.matrix);
    col.setHex(flowerCols[Math.floor(f.c * flowerCols.length)]);
    petals.setColorAt(i, col);
  });
  stems.instanceMatrix.needsUpdate = true; petals.instanceMatrix.needsUpdate = true; petals.instanceColor.needsUpdate = true;
  stems.frustumCulled = false; petals.frustumCulled = false;
  w.group.add(stems, petals);

  return { trees, rocks, innerTreeSpots };
}
