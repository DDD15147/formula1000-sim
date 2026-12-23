import * as THREE from 'three';

function makeDecalTexture(text, bg = '#15181e', fg = '#ffffff', accent = '#28b9e6', w = 256, h = 64, fontSize = 36) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = fg;
  ctx.font = `italic 900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w * 0.44, h * 0.52);

  // Cyan "5" accent
  ctx.fillStyle = accent;
  ctx.font = `italic 900 ${Math.round(fontSize * 1.15)}px system-ui, sans-serif`;
  ctx.fillText('5', w * 0.87, h * 0.52);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function makeNumberTexture(num = '5') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0)';
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = '#28b9e6';
  ctx.font = 'italic 900 96px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(num, 64, 66);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

function makeTireSidewallTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(0, 0, 256, 256);

  // Dark multi-spoke rim center
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.fillStyle = '#1d2026';
  ctx.fill();

  // Tire branding arcs (Hankook-inspired white/orange marks)
  ctx.save();
  ctx.translate(128, 128);
  ctx.strokeStyle = 'rgba(240,244,248,0.85)';
  ctx.lineWidth = 4;
  ctx.setLineDash([28, 12, 8, 12]);
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0.2, 1.3);
  ctx.stroke();

  ctx.strokeStyle = '#ff7b29';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 96, 3.3, 4.4);
  ctx.stroke();
  ctx.restore();

  // Rim ring
  ctx.beginPath();
  ctx.arc(128, 128, 72, 0, Math.PI * 2);
  ctx.fillStyle = '#121418';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#3a414c';
  ctx.stroke();

  // Multi spokes
  ctx.save();
  ctx.translate(128, 128);
  ctx.strokeStyle = '#404753';
  ctx.lineWidth = 7;
  for (let i = 0; i < 10; i++) {
    ctx.rotate((Math.PI * 2) / 10);
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(68, 0);
    ctx.stroke();
  }
  // Center lock nut
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fillStyle = '#28b9e6';
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds the sleek matte-black EUROCUP 5 F4/F5 open-wheel race car.
 * Local coordinates: +Z is FORWARD, +Y is UP, +X is LEFT (standard right-handed looking down -Z/with +Z forward).
 */
export function buildFormulaCar() {
  const root = new THREE.Group();
  const bodyTilt = new THREE.Group(); // Used for dynamic suspension pitch/roll/bounce visuals
  root.add(bodyTilt);

  // Materials tuned to match the attached matte-black F4/F5 render
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x1a1c21,
    roughness: 0.42,
    metalness: 0.35,
    clearcoat: 0.3,
    clearcoatRoughness: 0.45,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x131519,
    roughness: 0.58,
    metalness: 0.25,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x7d754d, // Signature olive/tan seat padding from the reference photo
    roughness: 0.85,
    metalness: 0.0,
  });
  const suspMat = new THREE.MeshStandardMaterial({
    color: 0x2f343d,
    roughness: 0.35,
    metalness: 0.72,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1c1e23,
    roughness: 0.62,
    metalness: 0.08,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    map: makeTireSidewallTexture(),
    roughness: 0.55,
    metalness: 0.2,
  });
  const wingDecalMat = new THREE.MeshStandardMaterial({
    map: makeDecalTexture('EUROCUP', '#15181e', '#dfe7ee', '#28b9e6', 256, 64, 34),
    roughness: 0.4,
    metalness: 0.25,
  });
  const numberMat = new THREE.MeshBasicMaterial({
    map: makeNumberTexture('5'),
    transparent: true,
    side: THREE.DoubleSide,
  });

  // 1. Flat Carbon Underfloor Plank
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.06, 2.7), carbonMat);
  floor.position.set(0, 0.14, -0.15);
  floor.castShadow = true;
  floor.receiveShadow = true;
  bodyTilt.add(floor);

  // Subtle floor front lip / diffuser fins
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.22, 0.48), carbonMat);
  diffuser.position.set(0, 0.24, -1.55);
  diffuser.rotation.x = -0.22;
  bodyTilt.add(diffuser);

  // 2. Sculpted Monocoque Tub & Long Tapered Nose Cone
  const tub = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.46, 1.85), bodyMat);
  tub.position.set(0, 0.42, 0.25);
  tub.castShadow = true;
  bodyTilt.add(tub);

  // Tapered sloped nose cone
  const noseGeo = new THREE.CylinderGeometry(0.11, 0.34, 1.75, 16);
  noseGeo.rotateX(Math.PI / 2);
  noseGeo.scale(1.0, 0.62, 1.0);
  const nose = new THREE.Mesh(noseGeo, bodyMat);
  nose.position.set(0, 0.37, 1.82);
  nose.rotation.x = 0.09;
  nose.castShadow = true;
  bodyTilt.add(nose);

  // Rounded nose tip
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), bodyMat);
  noseTip.scale.set(1.0, 0.62, 1.5);
  noseTip.position.set(0, 0.29, 2.68);
  bodyTilt.add(noseTip);

  // 3. Front Wing (Wide dual-plane + endplates with EUROCUP 5)
  const fwMain = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.045, 0.44), carbonMat);
  fwMain.position.set(0, 0.16, 2.48);
  fwMain.castShadow = true;
  bodyTilt.add(fwMain);

  const fwFlap = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.04, 0.22), bodyMat);
  fwFlap.position.set(0, 0.24, 2.34);
  fwFlap.rotation.x = 0.28;
  bodyTilt.add(fwFlap);

  const fwEndGeo = new THREE.BoxGeometry(0.04, 0.34, 0.62);
  const fwEndL = new THREE.Mesh(fwEndGeo, wingDecalMat);
  fwEndL.position.set(0.94, 0.27, 2.45);
  fwEndL.rotation.y = 0.05;
  const fwEndR = new THREE.Mesh(fwEndGeo, wingDecalMat);
  fwEndR.position.set(-0.94, 0.27, 2.45);
  fwEndR.rotation.y = -0.05;
  bodyTilt.add(fwEndL, fwEndR);

  // Wing pylons
  for (const sx of [-0.14, 0.14]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.2, 0.22), carbonMat);
    pylon.position.set(sx, 0.25, 2.44);
    bodyTilt.add(pylon);
  }

  // 4. Sculpted Sidepods with intakes and louvers
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 1.55), bodyMat);
    pod.position.set(side * 0.52, 0.38, -0.25);
    pod.castShadow = true;
    bodyTilt.add(pod);

    // Rounded outer shoulder
    const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 1.48, 12), bodyMat);
    shoulder.rotation.x = Math.PI / 2;
    shoulder.scale.set(0.85, 1.0, 0.95);
    shoulder.position.set(side * 0.67, 0.38, -0.26);
    bodyTilt.add(shoulder);

    // Intake mouth
    const intake = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.22, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x050608 })
    );
    intake.position.set(side * 0.56, 0.41, 0.51);
    bodyTilt.add(intake);

    // Sidepod cooling louvers
    for (let i = 0; i < 4; i++) {
      const louver = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.02, 0.06),
        new THREE.MeshBasicMaterial({ color: 0x08090c })
      );
      louver.position.set(side * 0.55, 0.60, -0.05 - i * 0.16);
      louver.rotation.x = 0.22;
      bodyTilt.add(louver);
    }

    // EUROCUP decal on sidepod
    const podDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.22),
      new THREE.MeshBasicMaterial({
        map: makeDecalTexture('EUROCUP', 'rgba(0,0,0,0)', '#dfe7ee', '#28b9e6', 256, 64, 34),
        transparent: true,
      })
    );
    podDecal.position.set(side * 0.855, 0.37, -0.28);
    podDecal.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyTilt.add(podDecal);
  }

  // 5. Open Cockpit, Olive/Tan Seat, Steering Wheel & Halo
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.16), seatMat);
  seatBack.position.set(0, 0.58, -0.18);
  seatBack.rotation.x = -0.35;
  bodyTilt.add(seatBack);

  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.2), seatMat);
  headrest.position.set(0, 0.78, -0.28);
  bodyTilt.add(headrest);

  const cockpitSideL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.72), seatMat);
  cockpitSideL.position.set(0.24, 0.62, 0.08);
  const cockpitSideR = cockpitSideL.clone();
  cockpitSideR.position.x = -0.24;
  bodyTilt.add(cockpitSideL, cockpitSideR);

  // Steering Wheel Pivot (rotates live with steering!)
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 0.58, 0.54);
  steeringWheel.rotation.x = -0.32;
  const swRim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.15, 0.04), carbonMat);
  const swScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.11, 0.055),
    new THREE.MeshBasicMaterial({ color: 0x0b1721 })
  );
  swScreen.position.z = -0.022;
  swScreen.rotation.y = Math.PI;
  const shiftLedMat = new THREE.MeshBasicMaterial({ color: 0x28b9e6 });
  const shiftLed = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.014), shiftLedMat);
  shiftLed.position.set(0, 0.055, -0.023);
  shiftLed.rotation.y = Math.PI;
  steeringWheel.add(swRim, swScreen, shiftLed);
  bodyTilt.add(steeringWheel);

  // Iconic Halo Safety Structure
  const haloCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.52, 8), carbonMat);
  haloCenter.position.set(0, 0.78, 0.72);
  haloCenter.rotation.x = 0.62;
  const haloArchGeo = new THREE.TorusGeometry(0.32, 0.034, 8, 24, Math.PI * 1.15);
  const haloArch = new THREE.Mesh(haloArchGeo, carbonMat);
  haloArch.position.set(0, 0.90, 0.28);
  haloArch.rotation.x = Math.PI / 2 - 0.16;
  haloArch.rotation.z = -Math.PI * 0.075;
  bodyTilt.add(haloCenter, haloArch);

  // 6. Engine Cover / Roll-Hoop Airbox + Cyan "5" Decal + T-Cam
  const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 1.35), bodyMat);
  airbox.position.set(0, 0.76, -0.82);
  airbox.castShadow = true;
  bodyTilt.add(airbox);

  const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.98), bodyMat);
  sharkFin.position.set(0, 0.88, -1.05);
  bodyTilt.add(sharkFin);

  const scoop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 0.28, 12),
    bodyMat
  );
  scoop.rotation.x = Math.PI / 2;
  scoop.position.set(0, 1.02, -0.26);
  const scoopHole = new THREE.Mesh(
    new THREE.CircleGeometry(0.11, 12),
    new THREE.MeshBasicMaterial({ color: 0x050608 })
  );
  scoopHole.position.set(0, 1.02, -0.11);
  bodyTilt.add(scoop, scoopHole);

  // Cyan "5" decals on airbox sides
  const numL = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), numberMat);
  numL.position.set(0.215, 0.88, -0.68);
  numL.rotation.y = Math.PI / 2;
  const numR = numL.clone();
  numR.position.x = -0.215;
  numR.rotation.y = -Math.PI / 2;
  bodyTilt.add(numL, numR);

  // Broadcast T-Cam on top of roll hoop
  const tCamStalk = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.08), carbonMat);
  tCamStalk.position.set(0, 1.21, -0.25);
  const tCamBar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.06), carbonMat);
  tCamBar.position.set(0, 1.28, -0.25);
  bodyTilt.add(tCamStalk, tCamBar);

  // 7. Tall Dual-Plane Rear Wing
  const rwPylonL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.68, 0.26), carbonMat);
  rwPylonL.position.set(0.16, 0.68, -1.52);
  const rwPylonR = rwPylonL.clone();
  rwPylonR.position.x = -0.16;
  bodyTilt.add(rwPylonL, rwPylonR);

  const rwMain = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.055, 0.34), bodyMat);
  rwMain.position.set(0, 0.96, -1.58);
  rwMain.rotation.x = 0.22;
  rwMain.castShadow = true;
  const rwUpper = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.05, 0.26), wingDecalMat);
  rwUpper.position.set(0, 1.12, -1.70);
  rwUpper.rotation.x = 0.36;
  bodyTilt.add(rwMain, rwUpper);

  const rwEndGeo = new THREE.BoxGeometry(0.04, 0.64, 0.66);
  const rwEndL = new THREE.Mesh(rwEndGeo, wingDecalMat);
  rwEndL.position.set(0.58, 0.92, -1.62);
  const rwEndR = new THREE.Mesh(rwEndGeo, wingDecalMat);
  rwEndR.position.set(-0.58, 0.92, -1.62);
  bodyTilt.add(rwEndL, rwEndR);

  // Rear rain / brake LED light
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2233,
    emissive: 0x550008,
    emissiveIntensity: 0.8,
  });
  const brakeLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.08), brakeLightMat);
  brakeLight.position.set(0, 0.38, -1.72);
  bodyTilt.add(brakeLight);

  // Exhaust tip
  const exhaust = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.075, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b3f47, metalness: 0.88, roughness: 0.25 })
  );
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(0, 0.56, -1.56);
  bodyTilt.add(exhaust);

  // 8. Exposed Double-Wishbone Suspension Arms + 4 Slick Tires
  function addWishbone(x1, y1, z1, x2, y2, z2) {
    const start = new THREE.Vector3(x1, y1, z1);
    const end = new THREE.Vector3(x2, y2, z2);
    const len = start.distanceTo(end);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 6), suspMat);
    bar.position.copy(start).add(end).multiplyScalar(0.5);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
    bodyTilt.add(bar);
  }

  const wheelMeshes = [];
  const frontPivots = [];

  function makeWheel(radius, width, x, z, isFront) {
    const pivot = new THREE.Group();
    pivot.position.set(x, radius, z);
    const spinGroup = new THREE.Group();

    const geo = new THREE.CylinderGeometry(radius, radius, width, 24);
    geo.rotateZ(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, [tireMat, sidewallMat, sidewallMat]);
    mesh.castShadow = true;
    spinGroup.add(mesh);
    pivot.add(spinGroup);
    root.add(pivot);

    wheelMeshes.push({ spinGroup, radius, isFront });
    if (isFront) frontPivots.push(pivot);

    // Double wishbone arms
    const side = x > 0 ? 1 : -1;
    const innerX = side * (isFront ? 0.24 : 0.28);
    addWishbone(innerX, 0.44, z + 0.18, x - side * 0.06, radius + 0.08, z);
    addWishbone(innerX, 0.44, z - 0.18, x - side * 0.06, radius + 0.08, z);
    addWishbone(innerX, 0.26, z + 0.14, x - side * 0.06, radius - 0.08, z);
    addWishbone(innerX, 0.26, z - 0.14, x - side * 0.06, radius - 0.08, z);
  }

  // Front wheels (narrower) & Rear wheels (wider, meatier)
  makeWheel(0.32, 0.30, 0.88, 1.48, true);
  makeWheel(0.32, 0.30, -0.88, 1.48, true);
  makeWheel(0.34, 0.40, 0.90, -1.24, false);
  makeWheel(0.34, 0.40, -0.90, -1.24, false);

  return {
    root,
    bodyTilt,
    wheelMeshes,
    frontPivots,
    steeringWheel,
    shiftLedMat,
    brakeLightMat,
    updateVisuals({ dt, speed, steerAngle, rpmNorm, braking, roll, pitch, bounce }) {
      // Spin wheels accurately
      for (const w of wheelMeshes) {
        w.spinGroup.rotation.x += (speed / w.radius) * dt;
      }
      // Steer front wheels & cockpit steering wheel
      for (const p of frontPivots) {
        p.rotation.y = steerAngle;
      }
      steeringWheel.rotation.z = -steerAngle * 2.4;

      // Body suspension visual tilt (when grounded)
      bodyTilt.rotation.z = roll * 0.42;
      bodyTilt.rotation.x = pitch * 0.35;
      bodyTilt.position.y = bounce;

      // Shift LED color on steering wheel
      if (rpmNorm > 0.94) shiftLedMat.color.setHex(0xff2b3c);
      else if (rpmNorm > 0.84) shiftLedMat.color.setHex(0xffb82b);
      else shiftLedMat.color.setHex(0x28b9e6);

      // Rear brake / rain light intensity
      brakeLightMat.emissiveIntensity = braking ? 5.0 : 0.7;
    },
  };
}
