import * as THREE from 'three';
import './style.css';
import { buildTrack, TRACK_SCALE } from './track.js';
import { buildFormulaCar } from './car.js';
import { FormulaPhysics, CAR_SPECS } from './physics.js';
import { SoundEngine } from './audio.js';

// ===== DOM Helpers =====
const $ = (id) => document.getElementById(id);

const canvas = $('game-canvas');
const slCanvas = $('speedlines-canvas');
const slCtx = slCanvas.getContext('2d');
const miniCanvas = $('minimap-canvas');
const miniCtx = miniCanvas.getContext('2d');

const titleOverlay = $('title-overlay');
const hud = $('hud');
const eventToast = $('event-toast');
const settingsDrawer = $('settings-drawer');
const installModal = $('install-modal');
const touchControls = $('touch-controls');

// Build RPM LED bar segments (16 segments)
const rpmBar = $('rpm-bar');
const rpmSegs = [];
for (let i = 0; i < 16; i++) {
  const seg = document.createElement('div');
  seg.className = 'rpm-seg';
  rpmBar.appendChild(seg);
  rpmSegs.push(seg);
}

// ===== Renderer, Scene, Sky & Lighting =====
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x88b4dc);
scene.fog = new THREE.FogExp2(0xb8dbf5, 0.00046);

// Default FOV 100° as requested!
let baseFov = 100;
let dynamicFovBoost = true;
let camDistLock = true;
let showCarTag = true;
const camera = new THREE.PerspectiveCamera(baseFov, window.innerWidth / window.innerHeight, 0.12, 2400);

// Bright sunny sky dome matching the reference photos (azure blue + fluffy cumulus clouds)
function makeSkyDome() {
  const loader = new THREE.TextureLoader();
  const tex = loader.load('./sky-sunny.jpg');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1850, 48, 28),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
  );
  scene.add(dome);
}
makeSkyDome();

// Crisp sunny daylight motorsport atmosphere so matte-black car & sponsor ads pop!
const hemiLight = new THREE.HemisphereLight(0xdff1ff, 0x4b633c, 1.12);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff8ea, 2.5);
sunLight.position.set(160, 240, 120);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 700;
const sBound = 90;
sunLight.shadow.camera.left = -sBound;
sunLight.shadow.camera.right = sBound;
sunLight.shadow.camera.top = sBound;
sunLight.shadow.camera.bottom = -sBound;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);
scene.add(sunLight.target);

// Subtle cool rim fill light so dark carbon sidepods read sharply
const rimLight = new THREE.DirectionalLight(0x88ccff, 0.55);
rimLight.position.set(-140, 80, -160);
scene.add(rimLight);

// ===== Build Track, Car, Physics & Audio =====
const track = buildTrack(scene);
const car = buildFormulaCar();
scene.add(car.root);

const physics = new FormulaPhysics(track);
const sound = new SoundEngine();

// ===== Spark Particle System (for barrier scrapes & rollover flips!) =====
const MAX_SPARKS = 140;
const sparkPos = new Float32Array(MAX_SPARKS * 3);
const sparkVel = [];
const sparkLife = new Float32Array(MAX_SPARKS);
for (let i = 0; i < MAX_SPARKS; i++) {
  sparkVel.push(new THREE.Vector3());
  sparkLife[i] = 0;
}
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
const sparkMat = new THREE.PointsMaterial({
  color: 0xffc64b,
  size: 0.42,
  transparent: true,
  opacity: 0.95,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const sparks = new THREE.Points(sparkGeo, sparkMat);
sparks.frustumCulled = false;
scene.add(sparks);

let sparkCursor = 0;
function spawnSparks(x, y, z, count = 8, power = 1.0) {
  for (let i = 0; i < count; i++) {
    const idx = sparkCursor % MAX_SPARKS;
    sparkCursor++;
    sparkPos[idx * 3] = x + (Math.random() - 0.5) * 1.4;
    sparkPos[idx * 3 + 1] = Math.max(0.15, y + Math.random() * 0.6);
    sparkPos[idx * 3 + 2] = z + (Math.random() - 0.5) * 1.4;
    sparkVel[idx].set(
      (Math.random() - 0.5) * 14 * power,
      (3 + Math.random() * 8) * power,
      (Math.random() - 0.5) * 14 * power
    );
    sparkLife[idx] = 0.28 + Math.random() * 0.35;
  }
}

function updateSparks(dt) {
  for (let i = 0; i < MAX_SPARKS; i++) {
    if (sparkLife[i] <= 0) {
      sparkPos[i * 3 + 1] = -999;
      continue;
    }
    sparkLife[i] -= dt;
    sparkVel[i].y -= 22 * dt;
    sparkPos[i * 3] += sparkVel[i].x * dt;
    sparkPos[i * 3 + 1] += sparkVel[i].y * dt;
    sparkPos[i * 3 + 2] += sparkVel[i].z * dt;
    if (sparkPos[i * 3 + 1] < 0.05) {
      sparkPos[i * 3 + 1] = 0.05;
      sparkVel[i].y *= -0.35;
    }
  }
  sparkGeo.attributes.position.needsUpdate = true;
}

// ===== Camera Modes (all anchored around 100° wide FOV!) =====
const CAM_MODES = [
  { id: 'chase', label: 'CHASE', fovOffset: 0 },
  { id: 'tcam', label: 'T-CAM', fovOffset: 0 },
  { id: 'cockpit', label: 'HALO', fovOffset: 2 },
  { id: 'nose', label: 'NOSE', fovOffset: 8 },
];
let camIndex = 0;
let camPos = new THREE.Vector3();
let camLook = new THREE.Vector3();
let camShake = 0;

function cycleCamera() {
  camIndex = (camIndex + 1) % CAM_MODES.length;
  $('hud-cam-label').textContent = CAM_MODES[camIndex].label;
  showToast(`CAM: ${CAM_MODES[camIndex].label}`);
}

// ===== Input Handling (Keyboard + Mobile Touch) =====
const keys = {};
const touchState = { left: false, right: false, gas: false, brake: false };
let pendingShiftUp = false;
let pendingShiftDown = false;

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  const firstPress = !keys[e.code];
  keys[e.code] = true;

  if (!started) {
    if (e.code === 'Enter' || e.code === 'Space') startGame();
    return;
  }

  if (firstPress) {
    if (e.code === 'KeyE' || e.code === 'ShiftRight' || e.code === 'KeyX') pendingShiftUp = true;
    if (e.code === 'KeyQ' || e.code === 'ControlRight' || e.code === 'KeyZ') pendingShiftDown = true;
    if (e.code === 'KeyC') cycleCamera();
    if (e.code === 'KeyR') recoverCar();
    if (e.code === 'KeyF') toggleFullscreen();
    if (e.code === 'KeyM') toggleMute();
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

function bindTouchBtn(id, field) {
  const el = $(id);
  const on = (e) => {
    e.preventDefault();
    touchState[field] = true;
    el.classList.add('active');
    sound.init();
  };
  const off = (e) => {
    e.preventDefault();
    touchState[field] = false;
    el.classList.remove('active');
  };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}
bindTouchBtn('t-left', 'left');
bindTouchBtn('t-right', 'right');
bindTouchBtn('t-gas', 'gas');
bindTouchBtn('t-brake', 'brake');

$('t-up').addEventListener('pointerdown', (e) => { e.preventDefault(); pendingShiftUp = true; });
$('t-down').addEventListener('pointerdown', (e) => { e.preventDefault(); pendingShiftDown = true; });

const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
$('set-touch').checked = isTouchDevice;

// ===== Toast Notifications =====
let toastTimer = null;
function showToast(text, kind = 'info', duration = 1250) {
  eventToast.textContent = text;
  eventToast.className = `event-toast ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    eventToast.classList.add('hidden');
  }, duration);
}

// ===== Lap Timer =====
let lapNum = 1;
let lapTime = 0;
let bestLap = null;
let passedSectorHalf = false;
let prevTrackProgress = 0;

function formatTime(sec) {
  if (sec == null || !isFinite(sec)) return '--:--.---';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec * 1000) % 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function updateLapTimer(dt) {
  lapTime += dt;
  const p = physics.lastTrackInfo.progress;
  if (p > 0.42 && p < 0.65) passedSectorHalf = true;

  // Crossed Finish line forward (wrapped from ~0.95 -> ~0.05)
  if (prevTrackProgress > 0.85 && p < 0.15 && passedSectorHalf) {
    if (bestLap === null || lapTime < bestLap) {
      bestLap = lapTime;
      $('hud-best').textContent = formatTime(bestLap);
      showToast(`BEST LAP ${formatTime(bestLap)}`, 'good', 2200);
    } else {
      showToast(`LAP ${lapNum}: ${formatTime(lapTime)}`, 'info', 1800);
    }
    lapNum++;
    lapTime = 0;
    passedSectorHalf = false;
    $('hud-lap').textContent = String(lapNum);
  }
  prevTrackProgress = p;
  $('hud-laptime').textContent = formatTime(lapTime);
}

// ===== Pre-compute Minimap Coordinates =====
let miniPoints = [];
function initMinimap() {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const pt of track.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
  }
  const pad = 12;
  const span = Math.max(maxX - minX, maxZ - minZ);
  const scale = (miniCanvas.width - pad * 2) / span;
  const offX = (miniCanvas.width - (maxX - minX) * scale) * 0.5;
  const offY = (miniCanvas.height - (maxZ - minZ) * scale) * 0.5;

  miniPoints = track.points.map((pt) => ({
    x: (pt.x - minX) * scale + offX,
    y: (pt.z - minZ) * scale + offY,
  }));
  initMinimap.transform = { minX, minZ, scale, offX, offY };
}
initMinimap();

function drawMinimap() {
  const w = miniCanvas.width;
  const h = miniCanvas.height;
  miniCtx.clearRect(0, 0, w, h);

  // Track outline
  miniCtx.beginPath();
  for (let i = 0; i < miniPoints.length; i += 3) {
    const p = miniPoints[i];
    if (i === 0) miniCtx.moveTo(p.x, p.y);
    else miniCtx.lineTo(p.x, p.y);
  }
  miniCtx.closePath();
  miniCtx.lineWidth = 4.5;
  miniCtx.strokeStyle = 'rgba(255,255,255,0.28)';
  miniCtx.stroke();

  // Start/Finish marker
  const sf = miniPoints[0];
  miniCtx.beginPath();
  miniCtx.arc(sf.x, sf.y, 4, 0, Math.PI * 2);
  miniCtx.fillStyle = '#2fe08b';
  miniCtx.fill();

  // Car dot
  const tr = initMinimap.transform;
  const cx = (physics.x - tr.minX) * tr.scale + tr.offX;
  const cy = (physics.z - tr.minZ) * tr.scale + tr.offY;
  miniCtx.save();
  miniCtx.translate(cx, cy);
  miniCtx.rotate(-physics.yaw + Math.PI);
  miniCtx.beginPath();
  miniCtx.moveTo(0, -6);
  miniCtx.lineTo(4.2, 4.5);
  miniCtx.lineTo(-4.2, 4.5);
  miniCtx.closePath();
  miniCtx.fillStyle = physics.isFlipped ? '#ff3347' : '#28b9e6';
  miniCtx.fill();
  miniCtx.restore();
}

// ===== Speed Lines Overlay (high-speed sensation!) =====
function resizeSpeedLines() {
  slCanvas.width = window.innerWidth;
  slCanvas.height = window.innerHeight;
}
resizeSpeedLines();

function drawSpeedLines(speedKmh) {
  const w = slCanvas.width;
  const h = slCanvas.height;
  slCtx.clearRect(0, 0, w, h);
  if (!started || speedKmh < 230) return;

  const intensity = Math.min(1, (speedKmh - 230) / 160);
  const cx = w * 0.5;
  const cy = h * 0.52;
  const maxR = Math.hypot(cx, cy);
  const count = Math.floor(14 + intensity * 22);

  slCtx.strokeStyle = `rgba(215, 240, 255, ${intensity * 0.24})`;
  slCtx.lineWidth = 1.4;
  slCtx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.sin(performance.now() * 0.015 + i) * 0.08;
    const r0 = maxR * (0.48 + (1 - intensity) * 0.22 + (i % 3) * 0.05);
    const r1 = maxR * (0.95 + (i % 2) * 0.08);
    slCtx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    slCtx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
  }
  slCtx.stroke();
}

// ===== Fullscreen & PWA Install =====
async function toggleFullscreen() {
  const doc = document;
  const el = document.documentElement;
  const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement;
  try {
    if (!fsEl) {
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      // Lock landscape on supported Android devices
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } else {
      if (doc.exitFullscreen) await doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
    }
  } catch (err) {
    console.warn('Fullscreen unavailable:', err);
  }
}

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

async function triggerInstall() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
  } else {
    installModal.classList.remove('hidden');
  }
}

function toggleMute() {
  sound.init();
  sound.setMuted(!sound.muted);
  $('btn-mute').textContent = sound.muted ? '🔇' : '🔊';
}

// Register Service Worker for offline PWA support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// ===== Game Control Functions =====
let started = false;

function startGame() {
  sound.init();
  started = true;
  titleOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  if ($('set-touch').checked) {
    touchControls.classList.remove('hidden');
    document.body.classList.add('touch-on');
  }
  showToast('800 HP READY — GO!', 'good', 1500);
}

function recoverCar() {
  physics.reset(false);
  showToast('차량 복구 완료', 'info', 900);
}

function restartGrid() {
  physics.reset(true);
  lapNum = 1;
  lapTime = 0;
  passedSectorHalf = false;
  prevTrackProgress = physics.lastTrackInfo.progress;
  $('hud-lap').textContent = '1';
  settingsDrawer.classList.add('hidden');
  showToast('스타팅 그리드 복귀', 'info', 1000);
}

// Wire Buttons
$('btn-start').addEventListener('click', startGame);
$('btn-title-fs').addEventListener('click', toggleFullscreen);
$('btn-title-install').addEventListener('click', triggerInstall);
$('btn-cam').addEventListener('click', cycleCamera);
$('btn-reset').addEventListener('click', recoverCar);
$('btn-mute').addEventListener('click', toggleMute);
$('btn-fs').addEventListener('click', toggleFullscreen);
$('btn-install').addEventListener('click', triggerInstall);
$('btn-fov-quick').addEventListener('click', () => settingsDrawer.classList.remove('hidden'));
$('btn-settings').addEventListener('click', () => settingsDrawer.classList.remove('hidden'));
$('btn-close-settings').addEventListener('click', () => settingsDrawer.classList.add('hidden'));
$('btn-close-install').addEventListener('click', () => installModal.classList.add('hidden'));
$('btn-restart-grid').addEventListener('click', restartGrid);

// Settings Listeners
$('set-fov').addEventListener('input', (e) => {
  baseFov = Number(e.target.value);
  $('set-fov-val').textContent = `${baseFov}°`;
  $('hud-fov-label').textContent = `FOV ${baseFov}°`;
});
$('set-dyn-fov').addEventListener('change', (e) => {
  dynamicFovBoost = e.target.checked;
});
$('set-cam-lock').addEventListener('change', (e) => {
  camDistLock = e.target.checked;
  showToast(camDistLock ? '카메라 거리 고정 ON' : '이전 버전 카메라 거리 ON', 'info', 1000);
});
function applyBtnScale(val) {
  touchControls.style.setProperty('--btn-scale', String(val));
  $('set-btn-scale-val').textContent = `${Number(val).toFixed(2).replace(/\.00$/, '.0')}×`;
}
applyBtnScale(1.25);
$('set-btn-scale').addEventListener('input', (e) => {
  applyBtnScale(e.target.value);
});
$('set-sens').addEventListener('input', (e) => {
  physics.steerSensitivity = Number(e.target.value);
  $('set-sens-val').textContent = `${physics.steerSensitivity.toFixed(2).replace(/\.00$/, '.0')}×`;
});
$('set-touch').addEventListener('change', (e) => {
  const show = started && e.target.checked;
  touchControls.classList.toggle('hidden', !show);
  document.body.classList.toggle('touch-on', show);
});

$('mode-auto').addEventListener('click', () => {
  physics.autoShift = true;
  $('mode-auto').classList.add('active');
  $('mode-manual').classList.remove('active');
  $('hud-trans-mode').textContent = 'AUTO';
});
$('mode-manual').addEventListener('click', () => {
  physics.autoShift = false;
  $('mode-manual').classList.add('active');
  $('mode-auto').classList.remove('active');
  $('hud-trans-mode').textContent = 'MAN';
});

for (const mode of ['arcade', 'normal', 'extreme']) {
  $(`phys-${mode}`).addEventListener('click', () => {
    physics.mode = mode;
    for (const m of ['arcade', 'normal', 'extreme']) {
      $(`phys-${m}`).classList.toggle('active', m === mode);
    }
    showToast(`PHYSICS: ${mode.toUpperCase()}`, 'info', 950);
  });
}

// ===== Multi-Mode Steering System (Default: AUTO limit progressive ramp!) =====
let steerMode = 'auto'; // 'auto' | 'ramp' | 'slider' | 'gyro'
let showCounterGuide = true;
let rampSteer = 0;      // smoothed -1..+1 for auto/ramp buttons & keyboard
let sliderSteer = 0;    // analog -1..+1 for horizontal drag slider
let gyroSteer = 0;      // analog -1..+1 from device orientation
let gyroActive = false;

const STEER_MODE_DESC = {
  auto: '속도·그립을 실시간 계산해 전복 직전까지만 점진 조향',
  ramp: '버튼을 길게 누를수록 부드럽게 증가 (제한 해제: 스핀/전복 가능)',
  slider: '좌우로 드래그하여 0~100% 아날로그 조향 (손 떼면 자동 센터)',
  gyro: '스마트폰을 좌우로 기울여 아날로그 조향 (가로 모드 권장)',
};

function applySteerMode(mode) {
  steerMode = mode;
  for (const m of ['auto', 'ramp', 'slider', 'gyro']) {
    $(`steer-${m}`).classList.toggle('active', m === mode);
  }
  $('steer-mode-desc').textContent = STEER_MODE_DESC[mode];
  $('steer-buttons-wrap').classList.toggle('hidden', mode !== 'auto' && mode !== 'ramp');
  $('steer-slider-wrap').classList.toggle('hidden', mode !== 'slider');
  $('steer-gyro-wrap').classList.toggle('hidden', mode !== 'gyro');

  if (mode === 'gyro') {
    enableGyro();
  }
  rampSteer = 0;
  sliderSteer = 0;
  showToast(`STEER: ${mode.toUpperCase()}`, 'info', 950);
}

for (const mode of ['auto', 'ramp', 'slider', 'gyro']) {
  $(`steer-${mode}`).addEventListener('click', () => applySteerMode(mode));
}

$('set-counter-guide').addEventListener('change', (e) => {
  showCounterGuide = e.target.checked;
  if (!showCounterGuide) $('counter-hint').classList.add('hidden');
});

// Horizontal Drag Slider steering (tap anywhere to jump immediately + drag smoothly!)
const sliderWrap = $('steer-slider-wrap');
const sliderTrack = sliderWrap.querySelector('.slider-track');
const sliderThumb = $('slider-thumb');
let sliderPointerId = null;

function updateSliderVisual(val) {
  sliderThumb.style.left = `${50 - val * 41}%`;
}

function setSliderFromClientX(clientX) {
  const rect = sliderTrack.getBoundingClientRect();
  const centerX = rect.left + rect.width * 0.5;
  const halfRange = Math.max(40, (rect.width - 52) * 0.5);
  // Positive steer = LEFT (+1), so tapping/dragging left => positive steer!
  const norm = -(clientX - centerX) / halfRange;
  sliderSteer = Math.max(-1, Math.min(1, norm));
  updateSliderVisual(sliderSteer);
}

sliderWrap.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sliderPointerId = e.pointerId;
  sliderWrap.setPointerCapture(e.pointerId);
  sound.init();
  setSliderFromClientX(e.clientX);
});

sliderWrap.addEventListener('pointermove', (e) => {
  if (e.pointerId !== sliderPointerId) return;
  e.preventDefault();
  setSliderFromClientX(e.clientX);
});

function releaseSlider(e) {
  if (e.pointerId !== sliderPointerId) return;
  sliderPointerId = null;
  sliderSteer = 0;
  updateSliderVisual(0);
}
sliderWrap.addEventListener('pointerup', releaseSlider);
sliderWrap.addEventListener('pointercancel', releaseSlider);

// Gyroscope (DeviceOrientation) steering
function handleDeviceOrientation(e) {
  if (steerMode !== 'gyro') return;
  const orient = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  let tiltDeg = 0;
  if (orient === 90) tiltDeg = e.beta || 0;
  else if (orient === -90 || orient === 270) tiltDeg = -(e.beta || 0);
  else tiltDeg = e.gamma || 0;

  // Deadzone + smooth mapping (±24° tilt = full steer)
  const dead = 2.0;
  const mag = Math.max(0, Math.abs(tiltDeg) - dead) / 22;
  const raw = Math.max(-1, Math.min(1, -Math.sign(tiltDeg) * mag));
  gyroSteer += (raw - gyroSteer) * 0.25;
}

async function enableGyro() {
  if (gyroActive) return;
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    $('btn-gyro-perm').classList.remove('hidden');
  } else if ('DeviceOrientationEvent' in window) {
    window.addEventListener('deviceorientation', handleDeviceOrientation);
    gyroActive = true;
    $('btn-gyro-perm').classList.add('hidden');
  }
}

$('btn-gyro-perm').addEventListener('click', async () => {
  try {
    const res = await DeviceOrientationEvent.requestPermission();
    if (res === 'granted') {
      window.addEventListener('deviceorientation', handleDeviceOrientation);
      gyroActive = true;
      $('btn-gyro-perm').classList.add('hidden');
      showToast('자이로 센서 활성화 완료', 'good', 1200);
    }
  } catch (err) {
    showToast('자이로 권한이 거부되었습니다', 'danger', 1400);
  }
});

// ===== Window Resize =====
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  resizeSpeedLines();
});

// ===== Main Simulation Loop =====
let lastTime = performance.now();
let showcaseAngle = 0.65;
let flipToastCooldown = 0;

function updateCamera(dt) {
  const mode = CAM_MODES[camIndex];

  if (!started) {
    // Cinematic orbiting showcase of the matte-black EUROCUP 5 car on the grid!
    showcaseAngle += dt * 0.28;
    const dist = 5.4;
    const cx = physics.x + Math.sin(showcaseAngle) * dist;
    const cz = physics.z + Math.cos(showcaseAngle) * dist;
    camera.fov = 52;
    camera.updateProjectionMatrix();
    camera.position.set(cx, 2.05, cz);
    camera.lookAt(physics.x, 0.65, physics.z);
    return;
  }

  const sinY = Math.sin(physics.yaw);
  const cosY = Math.cos(physics.yaw);
  const fwd = new THREE.Vector3(sinY, 0, cosY);
  const right = new THREE.Vector3(-cosY, 0, sinY);
  const carPos = new THREE.Vector3(physics.x, physics.y, physics.z);

  const speedNorm = Math.max(0, Math.min(1, physics.speedKmh / 400));
  const targetFov = baseFov + mode.fovOffset + (dynamicFovBoost ? speedNorm * 14 : 0);
  camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-7 * dt));
  camera.updateProjectionMatrix();

  // Compute shake from kerb, upshift, impacts, high speed
  camShake *= Math.exp(-10 * dt);
  const highSpeedBuzz = speedNorm * speedNorm * 0.035;
  const kerbBuzz = physics.isOnKerb ? 0.065 : 0;
  const shakeAmt = camShake + highSpeedBuzz + kerbBuzz;
  const sx = (Math.random() - 0.5) * shakeAmt;
  const sy = (Math.random() - 0.5) * shakeAmt;

  if (mode.id === 'chase') {
    const chaseDist = camDistLock ? 5.15 : (5.15 + speedNorm * 1.15);
    const chaseHeight = camDistLock ? 2.12 : (2.12 + speedNorm * 0.12);
    const desiredPos = carPos.clone()
      .addScaledVector(fwd, -chaseDist)
      .add(new THREE.Vector3(0, chaseHeight, 0))
      .addScaledVector(right, -physics.steerAngle * 0.85);
    const desiredLook = carPos.clone()
      .addScaledVector(fwd, 10)
      .add(new THREE.Vector3(0, 0.85, 0));

    if (camDistLock) {
      camPos.copy(desiredPos);
      camLook.copy(desiredLook);
    } else {
      camPos.lerp(desiredPos, 1 - Math.exp(-14 * dt));
      camLook.lerp(desiredLook, 1 - Math.exp(-18 * dt));
    }
    camera.position.set(camPos.x + sx, Math.max(0.45, camPos.y + sy), camPos.z);
    camera.lookAt(camLook);
    // Subtle thrilling horizon lean into corners
    camera.rotateZ(-physics.latG * 0.016);
  } else if (mode.id === 'tcam') {
    const localOffset = new THREE.Vector3(0, 1.44, -0.34);
    const localTarget = new THREE.Vector3(0, 0.85, 16);
    localOffset.applyQuaternion(car.root.quaternion);
    localTarget.applyQuaternion(car.root.quaternion);
    camera.position.copy(carPos).add(localOffset).add(new THREE.Vector3(sx * 0.4, sy * 0.4, 0));
    camera.up.set(0, 1, 0).applyQuaternion(car.root.quaternion);
    camera.lookAt(carPos.clone().add(localTarget));
  } else if (mode.id === 'cockpit') {
    const localOffset = new THREE.Vector3(0, 0.92, 0.16);
    const localTarget = new THREE.Vector3(0, 0.78, 16);
    localOffset.applyQuaternion(car.root.quaternion);
    localTarget.applyQuaternion(car.root.quaternion);
    camera.position.copy(carPos).add(localOffset).add(new THREE.Vector3(sx * 0.3, sy * 0.3, 0));
    camera.up.set(0, 1, 0).applyQuaternion(car.root.quaternion);
    camera.lookAt(carPos.clone().add(localTarget));
  } else {
    // Low Nose Cam — INSANE sensation of speed!
    const localOffset = new THREE.Vector3(0, 0.44, 2.75);
    const localTarget = new THREE.Vector3(0, 0.42, 22);
    localOffset.applyQuaternion(car.root.quaternion);
    localTarget.applyQuaternion(car.root.quaternion);
    camera.position.copy(carPos).add(localOffset).add(new THREE.Vector3(sx * 0.3, sy * 0.3, 0));
    camera.up.set(0, 1, 0).applyQuaternion(car.root.quaternion);
    camera.lookAt(carPos.clone().add(localTarget));
  }

  if (mode.id === 'chase') {
    camera.up.set(0, 1, 0);
  }
}

function updateHUD() {
  $('hud-speed').textContent = String(Math.round(physics.speedKmh));
  $('hud-gear').textContent = physics.getGearLabel();

  // RPM shift bar
  const rpmNorm = Math.max(0, Math.min(1, physics.rpm / CAR_SPECS.redlineRPM));
  const lit = Math.round(rpmNorm * rpmSegs.length);
  const blink = rpmNorm > 0.96 && Math.floor(performance.now() / 60) % 2 === 0;
  for (let i = 0; i < rpmSegs.length; i++) {
    const seg = rpmSegs[i];
    seg.className = 'rpm-seg';
    if (i < lit && !blink) {
      if (i >= 12) seg.classList.add('on-red');
      else if (i >= 8) seg.classList.add('on-amber');
      else seg.classList.add('on-cyan');
    }
  }

  // G-force meter dot
  const gx = Math.max(-1, Math.min(1, physics.latG / 4.2));
  const gy = Math.max(-1, Math.min(1, -physics.longG / 3.2));
  $('g-dot').setAttribute('cx', String(40 + gx * 28));
  $('g-dot').setAttribute('cy', String(40 + gy * 28));
  $('hud-latg').textContent = `${Math.abs(physics.latG).toFixed(1)}G`;
  $('hud-roll-txt').textContent = physics.isFlipped ? 'FLIP!' : physics.isSpinning ? 'SPIN!' : 'OK';
  $('hud-roll-txt').style.color = (physics.isFlipped || physics.isSpinning) ? '#ff5b6b' : '#2fe08b';

  const danger = Math.max(physics.rollDanger, physics.spinDanger);
  $('danger-fill').style.width = `${Math.round(danger * 100)}%`;

  // Real-time AUTO steering limit readout
  $('hud-limit-pct').textContent = steerMode === 'auto'
    ? `${Math.round(physics.autoLimitRatio * 100)}%`
    : 'OFF';

  // Live steering mini-bar inside touch button control
  const steerVisual = steerMode === 'slider' ? sliderSteer : steerMode === 'gyro' ? gyroSteer : rampSteer;
  const fillEl = $('steer-mini-fill');
  if (fillEl) {
    const pct = Math.min(50, Math.abs(steerVisual) * 50);
    if (steerVisual >= 0) {
      fillEl.style.left = `${50 - pct}%`;
      fillEl.style.width = `${pct}%`;
    } else {
      fillEl.style.left = '50%';
      fillEl.style.width = `${pct}%`;
    }
    fillEl.style.background = steerMode === 'auto' && Math.abs(steerVisual) > 0.85 ? '#f5b32e' : '#28b9e6';
  }

  // Live Counter-Steer Arrow Guide
  const ch = $('counter-hint');
  if (showCounterGuide && physics.isSpinning && physics.counterDir !== 0 && !physics.isFlipped) {
    ch.classList.remove('hidden');
    ch.classList.toggle('saving', physics.isCounterSteering);
    if (physics.counterDir > 0) {
      $('counter-arrow').textContent = '◀';
      $('counter-text').textContent = physics.isCounterSteering ? 'SAVING!' : 'COUNTER LEFT';
    } else {
      $('counter-arrow').textContent = '▶';
      $('counter-text').textContent = physics.isCounterSteering ? 'SAVING!' : 'COUNTER RIGHT';
    }
  } else {
    ch.classList.add('hidden');
  }

  // Floating Car-Tracking Gear & Speed Tag
  const carTag = $('car-tag');
  if (showCarTag && started) {
    carTag.classList.remove('hidden');
    $('car-tag-gear').textContent = physics.getGearLabel();
    $('car-tag-speed').textContent = String(Math.round(physics.speedKmh));
    const rpmFill = $('car-tag-rpm-fill');
    rpmFill.style.width = `${Math.round(rpmNorm * 100)}%`;
    rpmFill.style.background = rpmNorm > 0.92 ? '#ff3347' : rpmNorm > 0.80 ? '#f5b32e' : '#28b9e6';
    $('car-tag-gear').style.color = rpmNorm > 0.94 ? '#ff3347' : '#28b9e6';

    if (CAM_MODES[camIndex].id === 'chase') {
      const anchor = new THREE.Vector3(physics.x, physics.y + 1.75, physics.z);
      anchor.project(camera);
      if (anchor.z >= -1 && anchor.z <= 1) {
        const sx = (anchor.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-anchor.y * 0.5 + 0.5) * window.innerHeight;
        carTag.style.left = `${Math.max(70, Math.min(window.innerWidth - 70, sx))}px`;
        carTag.style.top = `${Math.max(60, Math.min(window.innerHeight - 60, sy))}px`;
      } else {
        carTag.classList.add('hidden');
      }
    } else {
      // Onboard views: pin subtly near top-center so sightline stays clear
      carTag.style.left = '50%';
      carTag.style.top = '11%';
    }
  } else {
    carTag.classList.add('hidden');
  }

  // Turn badge
  const turn = track.getNearestTurn(physics.lastTrackInfo.index);
  $('hud-turn').textContent = turn ? turn.name : 'STRAIGHT';

  drawMinimap();
}

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (flipToastCooldown > 0) flipToastCooldown -= dt;

  // Gather digital button/key direction
  const rawBtnDir =
    (keys.KeyA || keys.ArrowLeft || touchState.left ? 1 : 0) -
    (keys.KeyD || keys.ArrowRight || touchState.right ? 1 : 0);

  // Smooth progressive ramp (NO binary instant 100% full-lock snap!)
  const speedRatio = Math.min(1, physics.speedKmh / 320);
  const rampUpRate = steerMode === 'auto'
    ? (2.6 - speedRatio * 1.15)  // gentle progressive ramp at high speed
    : (3.2 - speedRatio * 1.0);
  const returnRate = 6.2;

  if (rawBtnDir !== 0) {
    if (rampSteer * rawBtnDir < 0) {
      // Quick sign reversal for crisp counter-steering!
      rampSteer += rawBtnDir * returnRate * dt;
    } else {
      rampSteer = Math.max(-1, Math.min(1, rampSteer + rawBtnDir * rampUpRate * dt));
    }
  } else {
    const stepBack = returnRate * dt;
    if (Math.abs(rampSteer) <= stepBack) rampSteer = 0;
    else rampSteer -= Math.sign(rampSteer) * stepBack;
  }

  // Pick final steering source based on selected mode (keyboard always works!)
  let steer = rampSteer;
  if (rawBtnDir === 0) {
    if (steerMode === 'slider') steer = sliderSteer;
    else if (steerMode === 'gyro') steer = gyroSteer;
  }

  const throttle = started && (keys.KeyW || keys.ArrowUp || touchState.gas) ? 1 : 0;
  const brake = started && (keys.KeyS || keys.ArrowDown || keys.Space || touchState.brake) ? 1 : 0;

  if (started) {
    physics.step(dt, {
      steer,
      throttle,
      brake,
      autoLimitSteer: steerMode === 'auto',
      shiftUp: pendingShiftUp,
      shiftDown: pendingShiftDown,
    });
    pendingShiftUp = false;
    pendingShiftDown = false;

    // Events: ultra-fast upshift pop, spin, save, flip, sparks!
    if (physics.events.shiftedUp) {
      sound.playUpshiftPop();
      camShake = Math.max(camShake, 0.09);
    }
    if (physics.events.savedSpin) {
      showToast('SAVED! 카운터 스티어 성공!', 'good', 1500);
    }
    if (physics.events.hitBarrier > 0.05) {
      sound.playImpact(physics.events.hitBarrier);
      camShake = Math.max(camShake, 0.25 + physics.events.hitBarrier * 0.45);
      spawnSparks(physics.x, physics.y + 0.5, physics.z, 18, 1.3);
    }
    if (physics.events.scrapeSparks > 0.1) {
      spawnSparks(physics.x, physics.y + 0.2, physics.z, 6, 0.9);
    }
    if (physics.events.triggeredFlip && flipToastCooldown <= 0) {
      showToast('ROLLOVER! 전복! (R: 복구)', 'danger', 2100);
      flipToastCooldown = 1.6;
    } else if (physics.events.triggeredSpin && flipToastCooldown <= 0) {
      showToast('SPIN OUT! 스핀!', 'danger', 1400);
      flipToastCooldown = 1.2;
    }
    if (physics.flipRecoverTimer > 2.2 && flipToastCooldown <= 0) {
      showToast('R 키 또는 복구 버튼으로 복귀하세요', 'info', 2000);
      flipToastCooldown = 3.0;
    }

    updateLapTimer(dt);
  }

  // Sync car mesh transform (full 3D pitch/roll/yaw for realistic flips & spins!)
  car.root.position.set(physics.x, physics.y, physics.z);
  const euler = new THREE.Euler(physics.pitch, physics.yaw, physics.roll, 'YXZ');
  car.root.quaternion.setFromEuler(euler);

  car.updateVisuals({
    dt,
    speed: physics.speed,
    steerAngle: physics.steerAngle,
    rpmNorm: physics.rpm / CAR_SPECS.redlineRPM,
    braking: physics.braking,
    roll: physics.isAirborne || physics.isFlipped ? 0 : physics.roll,
    pitch: physics.isAirborne || physics.isFlipped ? 0 : physics.pitch,
    bounce: physics.bounce,
  });

  // Move shadow frustum with the car so shadows stay razor-sharp everywhere!
  sunLight.position.set(physics.x + 120, 180, physics.z + 90);
  sunLight.target.position.set(physics.x, 0, physics.z);
  sunLight.target.updateMatrixWorld();

  updateSparks(dt);
  updateCamera(dt);
  drawSpeedLines(physics.speedKmh);

  sound.update({
    rpm: physics.rpm,
    throttle,
    speedKmh: physics.speedKmh,
    slipAngle: physics.slipAngle,
    isSpinning: physics.isSpinning,
    isOnKerb: physics.isOnKerb,
    active: started,
  });

  if (started) updateHUD();
  renderer.render(scene, camera);
}

requestAnimationFrame(loop);
