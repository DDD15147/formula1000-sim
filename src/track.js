import * as THREE from 'three';

/**
 * Yeongam KIC (Korea International Circuit) 18-turn layout
 * Traced directly from the user's attached circuit map.
 * Normalized [0..1] coords: x right (east), y down (south) -> world (X, Z).
 */
const RAW_POINTS = [
  // Finish line -> Start -> Main Straight (heading SE toward T01)
  [0.60, 0.79],
  [0.67, 0.82],
  [0.74, 0.85],
  [0.82, 0.885],
  [0.895, 0.91],
  // T01 (sharp left hairpin)
  [0.925, 0.895],
  [0.93, 0.86],
  // T02 (onto huge diagonal back straight)
  [0.895, 0.82],
  [0.81, 0.73],
  [0.70, 0.62],
  [0.58, 0.50],
  [0.47, 0.39],
  [0.40, 0.32],
  // T03 (sharp right hairpin)
  [0.378, 0.282],
  [0.392, 0.258],
  [0.44, 0.256],
  // Straight T03 -> T04
  [0.58, 0.25],
  [0.72, 0.244],
  [0.815, 0.238],
  // T04 (tight right hairpin into S-complex)
  [0.832, 0.215],
  [0.812, 0.195],
  // T05
  [0.765, 0.193],
  [0.748, 0.172],
  [0.755, 0.145],
  // T06
  [0.758, 0.118],
  [0.732, 0.105],
  [0.68, 0.108],
  // T07 (fast sweeping S)
  [0.60, 0.125],
  [0.52, 0.162],
  [0.465, 0.155],
  // T08
  [0.415, 0.128],
  [0.36, 0.132],
  // T09
  [0.29, 0.18],
  [0.252, 0.225],
  [0.258, 0.275],
  // T10 (tight right-to-left)
  [0.268, 0.322],
  [0.248, 0.346],
  [0.18, 0.348],
  [0.125, 0.354],
  // T11 (big sweeping left hairpin)
  [0.08, 0.382],
  [0.072, 0.428],
  [0.095, 0.462],
  [0.145, 0.482],
  // T12
  [0.165, 0.51],
  [0.162, 0.56],
  // T13
  [0.155, 0.618],
  [0.19, 0.652],
  // T14
  [0.255, 0.685],
  [0.285, 0.72],
  [0.282, 0.76],
  // T15
  [0.275, 0.798],
  [0.305, 0.818],
  // T16
  [0.345, 0.805],
  [0.365, 0.76],
  // T17 (sweeping right arch)
  [0.398, 0.715],
  [0.445, 0.706],
  [0.49, 0.735],
  // T18 (final bend back onto main straight)
  [0.53, 0.772],
  [0.568, 0.784],
];

// Named turns with progress hint along the spline
export const TURN_LABELS = [
  { name: 'T01', label: 'HAIRPIN', nx: 0.925, ny: 0.895 },
  { name: 'T02', label: 'BACK STRAIGHT', nx: 0.895, ny: 0.82 },
  { name: 'T03', label: 'HAIRPIN', nx: 0.378, ny: 0.282 },
  { name: 'T04', label: 'HEAVY BRAKING', nx: 0.832, ny: 0.215 },
  { name: 'T05', label: 'CHICANE', nx: 0.748, ny: 0.172 },
  { name: 'T06', label: 'APEX', nx: 0.758, ny: 0.118 },
  { name: 'T07', label: 'FAST S', nx: 0.52, ny: 0.162 },
  { name: 'T08', label: 'CREST', nx: 0.415, ny: 0.128 },
  { name: 'T09', label: 'SWEEPER', nx: 0.252, ny: 0.225 },
  { name: 'T10', label: 'TIGHT', nx: 0.268, ny: 0.322 },
  { name: 'T11', label: 'HAIRPIN', nx: 0.072, ny: 0.428 },
  { name: 'T12', label: 'ESSES', nx: 0.165, ny: 0.51 },
  { name: 'T13', label: 'BEND', nx: 0.155, ny: 0.618 },
  { name: 'T14', label: 'RIGHT', nx: 0.285, ny: 0.72 },
  { name: 'T15', label: 'HAIRPIN', nx: 0.275, ny: 0.798 },
  { name: 'T16', label: 'EXIT', nx: 0.345, ny: 0.805 },
  { name: 'T17', label: 'ARCH', nx: 0.445, ny: 0.706 },
  { name: 'T18', label: 'FINAL', nx: 0.53, ny: 0.772 },
];

export const TRACK_SCALE = 1550; // meters span -> ~5.0 km total circuit
export const ROAD_WIDTH = 18;
export const KERB_WIDTH = 2.0;
export const BARRIER_OFFSET = 19.5; // wide runoff before wall

function makeAsphaltTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#252930';
  ctx.fillRect(0, 0, size, size);

  // Subtle aggregate grain
  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 28 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Slight racing rubber darkening in the center lane
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, 'rgba(0,0,0,0.20)');
  grad.addColorStop(0.18, 'rgba(0,0,0,0.0)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.16)');
  grad.addColorStop(0.82, 'rgba(0,0,0,0.0)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0.20)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp white track-limit edge lines
  ctx.fillStyle = 'rgba(235,240,245,0.92)';
  ctx.fillRect(10, 0, 8, size);
  ctx.fillRect(size - 18, 0, 8, size);

  // Subtle dashed center reference line (very faint motorsport feel)
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = 0; y < size; y += 64) {
    ctx.fillRect(size / 2 - 2, y, 4, 24);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 220);
  tex.anisotropy = 8;
  return tex;
}

function makeKerbTexture(primary = '#d82d38') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#eceff3';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 320);
  tex.anisotropy = 4;
  return tex;
}

function makeGrassTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#33482d';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const g = 58 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${g - 14},${g + 4},${g - 20})`;
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(70, 70);
  return tex;
}

function makeRunoffTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4e5560';
  ctx.fillRect(0, 0, size, size);
  // Diagonal tarmac runoff stripes subtly like Yeongam
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 10;
  for (let i = -size; i < size * 2; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 200);
  return tex;
}

function makeCheckeredTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  const sq = 16;
  for (let y = 0; y < c.height; y += sq) {
    for (let x = 0; x < c.width; x += sq) {
      ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#f2f5f7' : '#15181c';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

export function buildTrack(scene) {
  const group = new THREE.Group();
  const centerX = 0.5;
  const centerY = 0.5;

  const ctrlPoints = RAW_POINTS.map(
    ([nx, ny]) => new THREE.Vector3((nx - centerX) * TRACK_SCALE, 0, (ny - centerY) * TRACK_SCALE)
  );

  const curve = new THREE.CatmullRomCurve3(ctrlPoints, true, 'catmullrom', 0.42);
  const SAMPLES = 1100;
  const points = curve.getSpacedPoints(SAMPLES); // length SAMPLES + 1 (last == first)
  points.pop();
  const totalLength = curve.getLength();

  // Compute tangents, right vectors, and signed curvature
  const tangents = [];
  const rights = [];
  const curvatures = [];
  const sValues = [];
  let accumS = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const prev = points[(i - 1 + SAMPLES) % SAMPLES];
    const curr = points[i];
    const next = points[(i + 1) % SAMPLES];
    if (i > 0) accumS += curr.distanceTo(prev);
    sValues.push(accumS);

    const t = next.clone().sub(prev).normalize();
    tangents.push(t);
    const r = new THREE.Vector3(-t.z, 0, t.x).normalize();
    rights.push(r);

    const tPrev = curr.clone().sub(prev).normalize();
    const tNext = next.clone().sub(curr).normalize();
    const crossY = tPrev.x * tNext.z - tPrev.z * tNext.x;
    const segLen = Math.max(0.5, curr.distanceTo(prev));
    curvatures.push(crossY / segLen);
  }

  // Ground plane
  const groundMat = new THREE.MeshStandardMaterial({
    map: makeGrassTexture(),
    roughness: 0.96,
    metalness: 0.0,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4200, 4200), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.18;
  ground.receiveShadow = true;
  group.add(ground);

  // Build ribbon helper
  function buildRibbon(innerOff, outerOff, y, material, uRepeat = 1, vScale = 0.06) {
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= SAMPLES; i++) {
      const idx = i % SAMPLES;
      const p = points[idx];
      const r = rights[idx];
      const s = i === SAMPLES ? totalLength : sValues[idx];

      const pIn = p.clone().addScaledVector(r, innerOff);
      const pOut = p.clone().addScaledVector(r, outerOff);
      positions.push(pIn.x, y, pIn.z, pOut.x, y, pOut.z);
      uvs.push(0, s * vScale, uRepeat, s * vScale);

      if (i < SAMPLES) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2);
        indices.push(b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    material.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    return mesh;
  }

  // Wide paved runoff apron
  const runoffTex = makeRunoffTexture();
  runoffTex.repeat.set(1, 1);
  const runoffMat = new THREE.MeshStandardMaterial({
    map: runoffTex,
    roughness: 0.9,
    metalness: 0.02,
  });
  group.add(buildRibbon(-BARRIER_OFFSET - 1.5, BARRIER_OFFSET + 1.5, -0.05, runoffMat, 1, 0.02));

  // Main tarmac road
  const roadTex = makeAsphaltTexture();
  roadTex.repeat.set(1, 1);
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    roughness: 0.78,
    metalness: 0.05,
  });
  group.add(buildRibbon(-ROAD_WIDTH / 2, ROAD_WIDTH / 2, 0.0, roadMat, 1, 0.045));

  // Kerbs (red/white inside/outside on high curvature zones!)
  const kerbRedTex = makeKerbTexture('#e0313a');
  kerbRedTex.repeat.set(1, 1);
  const kerbCyanTex = makeKerbTexture('#23a8d8');
  kerbCyanTex.repeat.set(1, 1);
  const kerbRedMat = new THREE.MeshStandardMaterial({ map: kerbRedTex, roughness: 0.65 });
  const kerbCyanMat = new THREE.MeshStandardMaterial({ map: kerbCyanTex, roughness: 0.65 });

  // Always subtle shoulders + raised coloured kerbs around corners
  const shoulderGeoL = buildRibbon(-ROAD_WIDTH / 2 - KERB_WIDTH, -ROAD_WIDTH / 2, 0.03, kerbRedMat, 1, 0.32);
  const shoulderGeoR = buildRibbon(ROAD_WIDTH / 2, ROAD_WIDTH / 2 + KERB_WIDTH, 0.03, kerbCyanMat, 1, 0.32);
  group.add(shoulderGeoL, shoulderGeoR);

  // Outer barrier walls (low sleek concrete/armco ribbons)
  function buildBarrier(offset) {
    const h = 1.35;
    const positions = [];
    const indices = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const idx = i % SAMPLES;
      const p = points[idx];
      const r = rights[idx];
      const w = p.clone().addScaledVector(r, offset);
      positions.push(w.x, -0.05, w.z, w.x, h, w.z);
      if (i < SAMPLES) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xd0d6dd,
      roughness: 0.72,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    return m;
  }
  group.add(buildBarrier(-BARRIER_OFFSET));
  group.add(buildBarrier(BARRIER_OFFSET));

  // Blue/white motorsport barrier cap stripe
  function buildBarrierCap(offset) {
    const h = 1.38;
    const positions = [];
    const indices = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const idx = i % SAMPLES;
      const p = points[idx];
      const r = rights[idx];
      const w = p.clone().addScaledVector(r, offset);
      positions.push(w.x, h - 0.32, w.z, w.x, h, w.z);
      if (i < SAMPLES) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0x1d88b5, roughness: 0.5, side: THREE.DoubleSide })
    );
  }
  group.add(buildBarrierCap(-BARRIER_OFFSET + 0.04));
  group.add(buildBarrierCap(BARRIER_OFFSET - 0.04));

  // === Trackside Sponsor Fence Ads (5:1 ratio, repeating & mixed zones) ===
  const texLoader = new THREE.TextureLoader();
  const adSpecs = [
    { key: 'claude', url: './ads/ad-claude.png' },
    { key: 'oralb', url: './ads/ad-oralb.png' },
    { key: 'marlboro', url: './ads/ad-marlboro.png' },
    { key: 'rolex', url: './ads/ad-rolex.png' },
  ];
  const adMats = adSpecs.map(({ url }) => {
    const tex = texLoader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.55,
      metalness: 0.05,
    });
  });

  // Exact 5:1 ratio board fitted neatly to the 1.35m barrier wall
  const adGeo = new THREE.PlaneGeometry(6.2, 1.24);
  const adBuckets = [[], [], [], []]; // indices matching adSpecs
  const adHelper = new THREE.Object3D();

  function pickSponsorIndex(sampleIdx, side, slot) {
    const p = sampleIdx / SAMPLES;
    // Repeating signature sponsor zones & mixed all-4 zones
    if (p < 0.085) return 3;                                // Main Straight: ROLEX
    if (p < 0.21) return 2;                                 // T01–T03 back straight: Marlboro
    if (p < 0.32) return 0;                                 // T03–T04 straight: Claude
    if (p < 0.44) return (slot + (side > 0 ? 2 : 0)) % 4;   // T04–T06 S-curves: Mixed all 4
    if (p < 0.57) return 1;                                 // T07–T09 sweepers: Oral-B
    if (p < 0.74) return (slot + (side > 0 ? 1 : 0)) % 4;   // T10–T12: Mixed all 4
    if (p < 0.87) return (slot % 2 === 0) ? 2 : 3;          // T13–T15: Marlboro & ROLEX
    return (slot + (side > 0 ? 3 : 0)) % 4;                 // T16–T18 final sector: Mixed all 4
  }

  let adSlot = 0;
  for (let i = 0; i < SAMPLES; i += 2) {
    const p = points[i];
    const r = rights[i];
    for (const side of [-1, 1]) {
      const wp = p.clone().addScaledVector(r, side * (BARRIER_OFFSET - 0.16));
      wp.y = 0.68;
      adHelper.position.copy(wp);
      // Face inward toward track centerline so text reads upright and never mirrored
      adHelper.lookAt(wp.x - side * r.x * 4, wp.y, wp.z - side * r.z * 4);
      adHelper.updateMatrix();
      const sIdx = pickSponsorIndex(i, side, adSlot);
      adBuckets[sIdx].push(adHelper.matrix.clone());
    }
    adSlot++;
  }

  adBuckets.forEach((matrices, sIdx) => {
    if (matrices.length === 0) return;
    const mesh = new THREE.InstancedMesh(adGeo, adMats[sIdx], matrices.length);
    matrices.forEach((m, j) => mesh.setMatrixAt(j, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  });

  // Checkered Finish line (index 0) and Start line (index ~24)
  const finishMat = new THREE.MeshStandardMaterial({
    map: makeCheckeredTexture(),
    roughness: 0.65,
  });
  const finishLine = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 3.2), finishMat);
  finishLine.rotation.x = -Math.PI / 2;
  finishLine.position.copy(points[0]).setY(0.025);
  finishLine.rotation.z = -Math.atan2(tangents[0].x, tangents[0].z);
  group.add(finishLine);

  // Start / Finish Gantry overhead bridge at index 0
  const gantry = new THREE.Group();
  const gP = points[0];
  const gT = tangents[0];
  gantry.position.copy(gP);
  gantry.rotation.y = Math.atan2(gT.x, gT.z);

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1d222a, metalness: 0.55, roughness: 0.35 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x28b9e6, emissive: 0x0b4c63, emissiveIntensity: 0.6, roughness: 0.3 });
  const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 10.5, 1.4), pillarMat);
  leftPillar.position.set(-ROAD_WIDTH / 2 - 2.6, 5.25, 0);
  const rightPillar = leftPillar.clone();
  rightPillar.position.x = ROAD_WIDTH / 2 + 2.6;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 6.5, 2.2, 1.6), pillarMat);
  beam.position.set(0, 9.6, 0);
  const beamStrip = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 6.6, 0.3, 1.7), accentMat);
  beamStrip.position.set(0, 8.6, 0);

  // Gantry sign texture
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 96;
  const sctx = signCanvas.getContext('2d');
  sctx.fillStyle = '#10141a';
  sctx.fillRect(0, 0, 512, 96);
  sctx.fillStyle = '#28b9e6';
  sctx.fillRect(0, 0, 14, 96);
  sctx.fillRect(498, 0, 14, 96);
  sctx.fillStyle = '#ffffff';
  sctx.font = 'bold 38px system-ui, sans-serif';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText('YEONGAM KIC  •  EUROCUP 1000', 256, 48);
  const signTex = new THREE.CanvasTexture(signCanvas);
  const signPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_WIDTH + 3.2, 1.8),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  signPlane.position.set(0, 9.65, -0.82);
  signPlane.rotation.y = Math.PI;
  const signPlaneBack = signPlane.clone();
  signPlaneBack.position.z = 0.82;
  signPlaneBack.rotation.y = 0;

  gantry.add(leftPillar, rightPillar, beam, beamStrip, signPlane, signPlaneBack);
  group.add(gantry);

  // Main Straight Grandstands (sleek modern KIC roof)
  const standMat = new THREE.MeshStandardMaterial({ color: 0x2a313b, roughness: 0.7 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf2, roughness: 0.45, metalness: 0.25 });
  for (let i = 0; i < 4; i++) {
    const idx = (12 + i * 16) % SAMPLES;
    const p = points[idx];
    const r = rights[idx];
    const t = tangents[idx];
    const stand = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(16, 8, 36), standMat);
    base.position.y = 4;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(21, 0.8, 38), roofMat);
    roof.position.set(-2, 9.2, 0);
    roof.rotation.z = -0.14;
    stand.add(base, roof);
    stand.position.copy(p).addScaledVector(r, 34);
    stand.rotation.y = Math.atan2(t.x, t.z);
    group.add(stand);
  }

  // Trackside light poles & distance/speed cue boards (instanced for speed!)
  const poleGeo = new THREE.CylinderGeometry(0.16, 0.22, 11, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.6, roughness: 0.4 });
  const lampGeo = new THREE.BoxGeometry(1.8, 0.28, 0.5);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });

  const poleCount = Math.floor(SAMPLES / 22) * 2;
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleCount);
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, poleCount);
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  for (let i = 0; i < SAMPLES; i += 22) {
    const p = points[i];
    const r = rights[i];
    const t = tangents[i];
    const yaw = Math.atan2(t.x, t.z);
    for (const side of [-1, 1]) {
      if (pIdx >= poleCount) break;
      const wp = p.clone().addScaledVector(r, side * (BARRIER_OFFSET + 2.4));
      dummy.position.set(wp.x, 5.5, wp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(pIdx, dummy.matrix);

      const lp = wp.clone().addScaledVector(r, -side * 0.9);
      dummy.position.set(lp.x, 10.9, lp.z);
      dummy.updateMatrix();
      lamps.setMatrixAt(pIdx, dummy.matrix);
      pIdx++;
    }
  }
  poles.instanceMatrix.needsUpdate = true;
  lamps.instanceMatrix.needsUpdate = true;
  group.add(poles, lamps);

  // Scenic trees scattered safely outside the barrier walls (gives incredible FOV 100° parallax!)
  const treeCount = 420;
  const trunkGeo = new THREE.CylinderGeometry(0.45, 0.65, 4.5, 5);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.95 });
  const crownGeo = new THREE.ConeGeometry(4.2, 11, 7);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x2c4b2c, roughness: 0.9 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);

  let placed = 0;
  let attempts = 0;
  while (placed < treeCount && attempts < 2200) {
    attempts++;
    const idx = Math.floor(Math.random() * SAMPLES);
    const side = Math.random() < 0.5 ? -1 : 1;
    const dist = BARRIER_OFFSET + 14 + Math.random() * 90;
    const candidate = points[idx].clone().addScaledVector(rights[idx], side * dist);

    // Ensure it's not sitting on another part of the track
    let clear = true;
    for (let j = 0; j < SAMPLES; j += 8) {
      const dx = candidate.x - points[j].x;
      const dz = candidate.z - points[j].z;
      if (dx * dx + dz * dz < (BARRIER_OFFSET + 9) * (BARRIER_OFFSET + 9)) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;

    const s = 0.75 + Math.random() * 0.95;
    dummy.position.set(candidate.x, 2.25 * s, candidate.z);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);

    dummy.position.set(candidate.x, 7.2 * s, candidate.z);
    dummy.updateMatrix();
    crowns.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  trunks.count = placed;
  crowns.count = placed;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  group.add(trunks, crowns);

  // Corner chevron warning boards outside sharp corners (huge help at 300+ km/h!)
  const chevCanvas = document.createElement('canvas');
  chevCanvas.width = 128;
  chevCanvas.height = 64;
  const cctx = chevCanvas.getContext('2d');
  cctx.fillStyle = '#11151b';
  cctx.fillRect(0, 0, 128, 64);
  cctx.strokeStyle = '#ffcb2b';
  cctx.lineWidth = 10;
  for (const ox of [24, 62, 100]) {
    cctx.beginPath();
    cctx.moveTo(ox - 12, 12);
    cctx.lineTo(ox + 10, 32);
    cctx.lineTo(ox - 12, 52);
    cctx.stroke();
  }
  const chevTex = new THREE.CanvasTexture(chevCanvas);
  const chevMat = new THREE.MeshBasicMaterial({ map: chevTex, side: THREE.DoubleSide });
  const chevGeo = new THREE.PlaneGeometry(5.0, 2.2);

  for (let i = 0; i < SAMPLES; i += 6) {
    const k = curvatures[i];
    if (Math.abs(k) > 0.011) {
      const outside = k > 0 ? -1 : 1;
      const wp = points[i].clone().addScaledVector(rights[i], outside * (BARRIER_OFFSET - 0.5));
      const board = new THREE.Mesh(chevGeo, chevMat);
      board.position.set(wp.x, 2.0, wp.z);
      const t = tangents[i];
      board.rotation.y = Math.atan2(-t.x, -t.z);
      group.add(board);
    }
  }

  scene.add(group);

  // Map turn labels to nearest track index
  const mappedTurns = TURN_LABELS.map((tl) => {
    const wx = (tl.nx - centerX) * TRACK_SCALE;
    const wz = (tl.ny - centerY) * TRACK_SCALE;
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < SAMPLES; i++) {
      const dx = points[i].x - wx;
      const dz = points[i].z - wz;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    return { ...tl, index: bestI, x: wx, z: wz };
  });

  // Fast closest-point query with local window hint
  function getClosestTrackInfo(x, z, hintIndex = -1) {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIndex >= 0) {
      const win = 55;
      for (let d = -win; d <= win; d++) {
        const i = (hintIndex + d + SAMPLES) % SAMPLES;
        const dx = x - points[i].x;
        const dz = z - points[i].z;
        const distSq = dx * dx + dz * dz;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestIdx = i;
        }
      }
      // Fallback to global search if far away
      if (bestDistSq > 55 * 55) {
        return getClosestTrackInfo(x, z, -1);
      }
    } else {
      for (let i = 0; i < SAMPLES; i++) {
        const dx = x - points[i].x;
        const dz = z - points[i].z;
        const distSq = dx * dx + dz * dz;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestIdx = i;
        }
      }
    }

    const p = points[bestIdx];
    const r = rights[bestIdx];
    const t = tangents[bestIdx];
    const dx = x - p.x;
    const dz = z - p.z;
    const lateral = dx * r.x + dz * r.z; // + right, - left
    const absLat = Math.abs(lateral);

    return {
      index: bestIdx,
      point: p,
      tangent: t,
      right: r,
      lateral,
      distance: Math.sqrt(bestDistSq),
      onRoad: absLat <= ROAD_WIDTH / 2 + 0.6,
      onKerb: absLat > ROAD_WIDTH / 2 - 0.5 && absLat <= ROAD_WIDTH / 2 + KERB_WIDTH + 0.3,
      offTrack: absLat > ROAD_WIDTH / 2 + KERB_WIDTH + 0.4,
      progress: bestIdx / SAMPLES,
      curvature: curvatures[bestIdx],
    };
  }

  function getNearestTurn(index) {
    let best = null;
    let bestDist = 38;
    for (const tl of mappedTurns) {
      let d = tl.index - index;
      if (d < -SAMPLES / 2) d += SAMPLES;
      if (d > SAMPLES / 2) d -= SAMPLES;
      // Prefer upcoming turn slightly
      const score = d >= -4 ? Math.abs(d) : Math.abs(d) + 8;
      if (score < bestDist) {
        bestDist = score;
        best = tl;
      }
    }
    return best;
  }

  // Starting grid pose (just behind Finish line heading SE toward Turn 01)
  const startIndex = 12;
  const startPoint = points[startIndex].clone();
  const startTangent = tangents[startIndex].clone();
  const startYaw = Math.atan2(startTangent.x, startTangent.z);

  return {
    group,
    points,
    tangents,
    rights,
    totalLength,
    samples: SAMPLES,
    roadWidth: ROAD_WIDTH,
    barrierOffset: BARRIER_OFFSET,
    startIndex,
    startPoint,
    startYaw,
    mappedTurns,
    getClosestTrackInfo,
    getNearestTurn,
  };
}
