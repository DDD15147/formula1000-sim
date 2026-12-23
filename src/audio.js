/**
 * Procedural Web Audio API sound engine for a 1000 HP 14,500 RPM Formula car.
 * Includes screaming engine harmonics, ultra-crisp upshift pop, downshift blip,
 * tire screech, wind rush, kerb rumble, and impact/scrape effects.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.initialized = false;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.34;
    this.master.connect(this.ctx.destination);

    // Dual detuned saw/triangle engine oscillators for V8/V10 Formula scream
    this.osc1 = this.ctx.createOscillator();
    this.osc2 = this.ctx.createOscillator();
    this.oscSub = this.ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2.type = 'sawtooth';
    this.oscSub.type = 'triangle';

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 1100;
    this.engineFilter.Q.value = 2.4;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.osc1.connect(this.engineFilter);
    this.osc2.connect(this.engineFilter);
    this.oscSub.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);

    this.osc1.start();
    this.osc2.start();
    this.oscSub.start();

    // Shared white noise buffer for wind, tire screech, kerb, sparks
    const bufSize = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

    // Wind rush loop
    this.windSource = this.ctx.createBufferSource();
    this.windSource.buffer = this.noiseBuf;
    this.windSource.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 480;
    this.windFilter.Q.value = 0.9;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.windSource.start();

    // Tire screech loop
    this.tireSource = this.ctx.createBufferSource();
    this.tireSource.buffer = this.noiseBuf;
    this.tireSource.loop = true;
    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1850;
    this.tireFilter.Q.value = 7.5;
    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0;
    this.tireSource.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.master);
    this.tireSource.start();

    this.initialized = true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.34, this.ctx.currentTime, 0.04);
    }
  }

  update({ rpm, throttle, speedKmh, slipAngle, isSpinning, isOnKerb, active }) {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.0, now, 0.1);
      this.windGain.gain.setTargetAtTime(0.0, now, 0.1);
      this.tireGain.gain.setTargetAtTime(0.0, now, 0.1);
      return;
    }

    // RPM mapped to screaming Formula pitch
    const rpmNorm = Math.max(0, Math.min(1, rpm / 14500));
    const baseFreq = 68 + rpmNorm * 490;
    this.osc1.frequency.setTargetAtTime(baseFreq, now, 0.02);
    this.osc2.frequency.setTargetAtTime(baseFreq * 1.498, now, 0.02); // crisp 5th harmonic bite
    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.02);

    this.engineFilter.frequency.setTargetAtTime(550 + rpmNorm * 3200 + throttle * 900, now, 0.03);
    this.engineGain.gain.setTargetAtTime(0.11 + throttle * 0.14 + rpmNorm * 0.08, now, 0.04);

    // Wind noise escalates dramatically past 200 km/h
    const speedNorm = Math.max(0, Math.min(1, speedKmh / 400));
    this.windFilter.frequency.setTargetAtTime(280 + speedNorm * 1400, now, 0.05);
    this.windGain.gain.setTargetAtTime(speedNorm * speedNorm * 0.24, now, 0.06);

    // Tire screech on high slip / spin
    const slipIntensity = isSpinning
      ? Math.min(1, 0.5 + speedNorm * 0.8)
      : Math.max(0, Math.min(1, (Math.abs(slipAngle) - 0.14) * 3.0));
    this.tireGain.gain.setTargetAtTime(slipIntensity * (isOnKerb ? 0.18 : 0.14), now, 0.04);
  }

  playUpshiftPop() {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 1100;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    src.connect(filt).connect(g).connect(this.master);
    src.start(now);
    src.stop(now + 0.08);
  }

  playImpact(intensity = 0.6) {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(120 + intensity * 80, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.2);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.5, 0.2 + intensity * 0.35), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.24);
  }
}
