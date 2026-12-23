/**
 * 1,000 kg / 1,000 HP Open-Wheel Formula Physics Engine
 *
 * Key design goals from the user:
 *  - Mass: 1,000 kg (1 ton)
 *  - Power: 1,000 HP (~745.7 kW)
 *  - Ultra-fast seamless shifting (7-speed sequential, ~15ms shift!)
 *  - Generously strong cornering grip so driving feels insane & glued at speed
 *  - Push too hard -> car can SPIN OUT violently (vertical yaw axis) OR FLIP / ROLL OVER (longitudinal axis)!
 */

export const CAR_SPECS = {
  mass: 1000, // kg
  maxHP: 1000, // hp
  maxPowerWatts: 1000 * 745.7, // ~745.7 kW
  idleRPM: 2400,
  redlineRPM: 14500,
  peakPowerRPM: 13600,
  shiftTime: 0.015, // 15 ms ultra-fast seamless shift!
  wheelRadius: 0.34, // m (rear driven wheels)
  finalDrive: 3.42,
  // 7-speed ultra-close racing ratios (+ reverse)
  gears: [
    -3.2, // R (index 0)
    0.0,  // N (index 1)
    3.15, // 1
    2.28, // 2
    1.76, // 3
    1.42, // 4
    1.18, // 5
    1.01, // 6
    0.88, // 7 (~410 km/h theoretical)
  ],
};

// Physics mode multipliers
const MODE_TUNING = {
  arcade: { gripMult: 1.24, spinThresh: 1.32, flipThresh: 1.38, spinRateBoost: 1.25 },
  normal: { gripMult: 1.08, spinThresh: 1.06, flipThresh: 1.12, spinRateBoost: 1.6 },
  extreme: { gripMult: 0.98, spinThresh: 0.86, flipThresh: 0.86, spinRateBoost: 2.0 },
};

export class FormulaPhysics {
  constructor(track) {
    this.track = track;
    this.mode = 'normal';
    this.autoShift = true;
    this.steerSensitivity = 1.0;
    this.reset();
  }

  reset(toStart = true) {
    if (toStart || !this.lastTrackInfo) {
      this.x = this.track.startPoint.x;
      this.z = this.track.startPoint.z;
      this.yaw = this.track.startYaw;
      this.trackHint = this.track.startIndex;
    } else {
      // Recover right on the centerline facing forward
      const p = this.lastTrackInfo.point;
      const t = this.lastTrackInfo.tangent;
      this.x = p.x;
      this.z = p.z;
      this.yaw = Math.atan2(t.x, t.z);
    }

    this.y = 0; // vertical height off ground
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;

    // Angular state
    this.yawRate = 0;
    this.roll = 0;      // radians (tipping around forward Z axis)
    this.rollVel = 0;
    this.pitch = 0;     // radians (nose up/down)
    this.pitchVel = 0;

    // Car state
    this.speed = 0;      // signed forward speed m/s
    this.speedKmh = 0;
    this.gear = 2;       // start in 1st gear (index 2 => display "1")
    this.rpm = CAR_SPECS.idleRPM;
    this.shiftTimer = 0;
    this.shiftCooldown = 0;
    this.steerAngle = 0;
    this.latG = 0;
    this.longG = 0;
    this.rollDanger = 0; // 0..1 UI warning
    this.spinDanger = 0; // 0..1 UI warning
    this.slipAngle = 0;

    // Status flags
    this.isFlipped = false;
    this.isSpinning = false;
    this.isAirborne = false;
    this.isOnKerb = false;
    this.isOffTrack = false;
    this.braking = false;
    this.bounce = 0;
    this.flipRecoverTimer = 0;
    this.counterDir = 0;
    this.isCounterSteering = false;
    this.autoLimitRatio = 1.0;

    // Frame events for audio/HUD/FX
    this.events = {
      shiftedUp: false,
      shiftedDown: false,
      hitBarrier: 0,
      scrapeSparks: 0,
      triggeredSpin: false,
      triggeredFlip: false,
      savedSpin: false,
    };

    this.lastTrackInfo = this.track.getClosestTrackInfo(this.x, this.z, this.trackHint);
  }

  getGearLabel() {
    if (this.gear === 0) return 'R';
    if (this.gear === 1) return 'N';
    return String(this.gear - 1);
  }

  shiftUp() {
    if (this.gear >= CAR_SPECS.gears.length - 1 || this.shiftCooldown > 0) return;
    if (this.gear === 0) this.gear = 2; // R -> 1 directly
    else this.gear++;
    this.shiftTimer = CAR_SPECS.shiftTime;
    this.shiftCooldown = 0.055;
    this.events.shiftedUp = true;
  }

  shiftDown() {
    if (this.gear <= 0 || this.shiftCooldown > 0) return;
    if (this.gear === 2) {
      if (this.speed < 3.0) this.gear = 0; // 1 -> R if slow
      else return;
    } else {
      this.gear--;
    }
    this.shiftTimer = CAR_SPECS.shiftTime;
    this.shiftCooldown = 0.055;
    this.events.shiftedDown = true;
  }

  step(dt, input) {
    // Clear single-frame events
    this.events.shiftedUp = false;
    this.events.shiftedDown = false;
    this.events.hitBarrier = 0;
    this.events.scrapeSparks = 0;
    this.events.triggeredSpin = false;
    this.events.triggeredFlip = false;
    this.events.savedSpin = false;

    dt = Math.min(dt, 0.05);
    const tune = MODE_TUNING[this.mode] || MODE_TUNING.normal;

    if (this.shiftTimer > 0) this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    if (this.shiftCooldown > 0) this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);

    // Handle manual shift taps
    if (input.shiftUp) this.shiftUp();
    if (input.shiftDown) this.shiftDown();

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // Forward vector in world XZ: (sinY, cosY)
    // Right vector in world XZ (FORWARD x UP): (-cosY, sinY)
    const rightX = -cosY;
    const rightZ = sinY;

    // Decompose current world velocity into car local frame
    let vFwd = this.vx * sinY + this.vz * cosY;
    let vLat = this.vx * rightX + this.vz * rightZ; // + is sliding right

    const absSpeed = Math.hypot(vFwd, vLat);
    this.speed = vFwd;
    this.speedKmh = absSpeed * 3.6;

    // Track surface query
    const trackInfo = this.track.getClosestTrackInfo(this.x, this.z, this.trackHint);
    this.trackHint = trackInfo.index;
    this.lastTrackInfo = trackInfo;
    this.isOnKerb = trackInfo.onKerb;
    this.isOffTrack = trackInfo.offTrack;

    const surfaceGrip = this.isOffTrack ? 0.62 : this.isOnKerb ? 0.90 : 1.0;

    // Aerodynamic downforce scales with v^2 (gives unreal high-speed grip!)
    const downforceN = 1.95 * absSpeed * absSpeed; // ~17,500 N at 95 m/s (342 km/h) -> nearly 1.8G extra load!
    const normalForce = CAR_SPECS.mass * 9.81 + downforceN;

    // Real-time maximum steering angle before spinout / rollover
    const wheelbase = 2.72;
    const baseMu = 2.05 * tune.gripMult * surfaceGrip;
    const maxLatForce = normalForce * baseMu;
    const maxGripG = maxLatForce / (CAR_SPECS.mass * 9.81);
    const baseMaxSteer = 0.46 / (1 + absSpeed * 0.0115);

    let safeMaxSteer = baseMaxSteer;
    if (absSpeed > 12) {
      const safeG = maxGripG * Math.min(tune.spinThresh, tune.flipThresh) * 0.93;
      const steerFactor = 1.18 + (this.isOffTrack ? 0.15 : 0);
      const calcMax = Math.atan((safeG * 9.81 * wheelbase) / (absSpeed * absSpeed * steerFactor));
      safeMaxSteer = Math.min(baseMaxSteer, Math.max(0.004, calcMax));
    }
    this.autoLimitRatio = Math.max(0.01, Math.min(1, safeMaxSteer / Math.max(0.001, baseMaxSteer)));

    // Steering response: sharper at low/mid speed, smoothly speed-damped at high speed.
    // When autoLimitSteer is enabled (default AUTO mode), clamp live right beneath rollover/spin edge!
    const steerInput = Math.max(-1, Math.min(1, input.steer)) * this.steerSensitivity;
    const rawTarget = steerInput * (input.autoLimitSteer ? safeMaxSteer : baseMaxSteer);
    const maxAllowed = input.autoLimitSteer && !this.isSpinning ? safeMaxSteer : baseMaxSteer;
    const targetSteer = Math.max(-maxAllowed, Math.min(maxAllowed, rawTarget));
    const steerRate = input.autoLimitSteer ? (11.5 / (1 + absSpeed * 0.008)) : (13.0 / (1 + absSpeed * 0.006));
    const steerLerp = 1 - Math.exp(-steerRate * dt);
    this.steerAngle += (targetSteer - this.steerAngle) * steerLerp;

    // Immediately tighten current angle if speed spiked or surface grip dropped (e.g. kerb/grass)
    if (input.autoLimitSteer && !this.isSpinning) {
      this.steerAngle = Math.max(-safeMaxSteer, Math.min(safeMaxSteer, this.steerAngle));
    }

    // === Engine / Gearbox Calculation ===
    const throttle = Math.max(0, Math.min(1, input.throttle));
    const brake = Math.max(0, Math.min(1, input.brake));
    this.braking = brake > 0.15 && vFwd > 2.5;

    // Auto reverse convenience
    if (this.autoShift && brake > 0.25 && vFwd < 1.2 && vFwd > -1.5 && throttle < 0.1) {
      if (this.gear !== 0) this.gear = 0;
    } else if (this.autoShift && throttle > 0.2 && this.gear === 0 && vFwd > -1.5) {
      this.gear = 2;
      this.events.shiftedUp = true;
    }

    const gearRatio = CAR_SPECS.gears[this.gear];
    const effectiveGear = Math.abs(gearRatio);
    let wheelRPM = 0;
    if (effectiveGear > 0.01) {
      wheelRPM = (Math.abs(vFwd) / (2 * Math.PI * CAR_SPECS.wheelRadius)) * 60;
      const coupledRPM = wheelRPM * effectiveGear * CAR_SPECS.finalDrive;
      const targetRPM = Math.max(CAR_SPECS.idleRPM, Math.min(CAR_SPECS.redlineRPM, coupledRPM));
      this.rpm += (targetRPM - this.rpm) * (1 - Math.exp(-26 * dt));
    } else {
      const targetRPM = CAR_SPECS.idleRPM + throttle * (CAR_SPECS.redlineRPM - CAR_SPECS.idleRPM);
      this.rpm += (targetRPM - this.rpm) * (1 - Math.exp(-14 * dt));
    }

    // Ultra-fast seamless Auto-Shift logic
    if (this.autoShift && this.gear >= 2 && this.shiftCooldown <= 0 && !this.isFlipped) {
      if (this.rpm > 13750 && this.gear < CAR_SPECS.gears.length - 1 && throttle > 0.15) {
        this.shiftUp();
      } else if (this.rpm < 8200 && this.gear > 2) {
        // Only downshift if next lower gear won't exceed redline
        const prevRatio = CAR_SPECS.gears[this.gear - 1];
        const projectedRPM = wheelRPM * prevRatio * CAR_SPECS.finalDrive;
        if (projectedRPM < 13400) this.shiftDown();
      }
    }

    // Power-to-force (1000 HP = 745.7 kW at 1000 kg => INSANE acceleration!)
    let driveForce = 0;
    const shiftEfficiency = this.shiftTimer > 0 ? 0.88 : 1.0; // Nearly ZERO torque interruption!
    if (!this.isFlipped && !this.isAirborne && effectiveGear > 0.01) {
      // Torque curve: strong mid-range, screaming top end
      const rpmNorm = this.rpm / CAR_SPECS.redlineRPM;
      const torqueFactor = 0.68 + 0.36 * Math.sin(Math.min(1, rpmNorm * 1.08) * Math.PI * 0.72);
      const speedSafe = Math.max(10.5, absSpeed);
      const powerAtWheel = CAR_SPECS.maxPowerWatts * shiftEfficiency * torqueFactor;
      const rawDrive = Math.min(powerAtWheel / speedSafe, 17800); // Launch traction cap (~1.8G launch!)

      if (this.gear === 0) {
        // Reverse gear driven by brake/reverse pedal or throttle
        const revInput = brake > 0.05 ? brake : throttle;
        driveForce = -revInput * Math.min(rawDrive * 0.55, 6500);
      } else {
        driveForce = throttle * rawDrive;
      }

      // Redline rev limiter
      if (this.rpm >= CAR_SPECS.redlineRPM - 80 && this.gear === CAR_SPECS.gears.length - 1) {
        driveForce *= 0.25;
      }
    }

    // Braking force (massive carbon-ceramic Formula brakes ~3.4G at high speed!)
    let brakeForce = 0;
    if (!this.isFlipped && !this.isAirborne && this.gear !== 0 && brake > 0) {
      const maxBrake = 26000 + downforceN * 0.6;
      if (vFwd > 0.5) brakeForce = -brake * maxBrake;
      else if (vFwd < -0.5) brakeForce = brake * maxBrake;
    }

    // Aerodynamic drag & rolling resistance
    const dragForce = -0.52 * vFwd * Math.abs(vFwd); // tuned so 1000 HP tops out ~395-408 km/h!
    const latDrag = -0.45 * vLat * Math.abs(vLat);
    const rollingRes = (this.isOffTrack ? -1.45 : -0.18) * vFwd * 12;

    // Longitudinal acceleration
    const prevVFwd = vFwd;
    const prevVLat = vLat;

    let aFwd = (driveForce + brakeForce + dragForce + rollingRes) / CAR_SPECS.mass;
    let aLat = 0;

    // Check if grounded and upright
    const upright = Math.cos(this.roll) > 0.35 && Math.cos(this.pitch) > 0.35;
    this.isFlipped = !upright || (this.y > 0.25 && Math.abs(this.roll) > 1.0);

    if (!this.isAirborne && upright) {
      // Desired yaw rate from bicycle steering model
      const steerTurn = Math.tan(this.steerAngle) / wheelbase;
      const targetYawRate = vFwd * steerTurn * (1.18 + (this.isOffTrack ? 0.15 : 0));

      // Lateral acceleration demand
      const rawLatDemand = vFwd * targetYawRate;
      const latDemandG = Math.abs(rawLatDemand) / 9.81;

      // Slip angle computation
      this.slipAngle = absSpeed > 3 ? Math.atan2(vLat, Math.abs(vFwd)) : 0;

      // Danger meters for HUD feedback
      const spinRatio = latDemandG / (maxGripG * tune.spinThresh);
      const flipRatio = latDemandG / (maxGripG * tune.flipThresh);
      this.spinDanger = Math.max(0, Math.min(1, (spinRatio - 0.55) / 0.45));
      this.rollDanger = Math.max(0, Math.min(1, (flipRatio - 0.58) / 0.42));

      // Trigger SPINOUT (세로 회전축 스핀!) if exceeding rear grip or violently snapping
      const violentBrakeTurn = brake > 0.4 && Math.abs(steerInput) > 0.72 && absSpeed > 42 && !input.autoLimitSteer;
      const overRearGrip = (spinRatio > 1.0 && absSpeed > 26) || (violentBrakeTurn && absSpeed > 48);

      if (overRearGrip && !this.isSpinning) {
        this.isSpinning = true;
        this.events.triggeredSpin = true;
        // Inject sharp vertical-axis yaw kick!
        const kickDir = Math.sign(steerInput || this.yawRate || 1);
        this.yawRate += kickDir * (1.8 + Math.min(3.5, absSpeed * 0.032)) * tune.spinRateBoost;
      }

      if (this.isSpinning) {
        // Counter-steer detection: steering opposite to the spin direction (yawRate)!
        this.counterDir = Math.abs(this.yawRate) > 0.3 ? -Math.sign(this.yawRate) : 0;
        const counterStrength = this.counterDir !== 0 ? Math.max(0, Math.min(1, steerInput * this.counterDir)) : 0;
        this.isCounterSteering = counterStrength > 0.12;

        if (this.isCounterSteering) {
          // Successful counter-steer: rapidly damp yaw rotation and restore rear grip!
          const recoverDamp = 2.6 + counterStrength * 3.8;
          this.yawRate += (0 - this.yawRate) * Math.min(1, recoverDamp * dt);
          const recoverGrip = maxLatForce * (0.62 + counterStrength * 0.32);
          const desiredLatF = -Math.sign(vLat) * Math.min(Math.abs(vLat) * 11000, recoverGrip);
          aLat = (desiredLatF + latDrag) / CAR_SPECS.mass;
          vFwd *= Math.max(0, 1 - 0.10 * dt);
        } else {
          // Not counter-steering (or steering into spin): dramatic 360/540 spin!
          const spinDamp = 1.45;
          this.yawRate += (targetYawRate * 0.25 - this.yawRate) * Math.min(1, spinDamp * dt);
          const slideGrip = maxLatForce * 0.36;
          const desiredLatF = -Math.sign(vLat) * Math.min(Math.abs(vLat) * 9000, slideGrip);
          aLat = (desiredLatF + latDrag) / CAR_SPECS.mass;
          vFwd *= Math.max(0, 1 - 0.30 * dt);
        }

        // Recover out of spin once yaw settles or slip angle closes
        if (Math.abs(this.yawRate) < 0.72 && Math.abs(this.slipAngle) < 0.26) {
          const wasCounter = this.isCounterSteering;
          this.isSpinning = false;
          this.counterDir = 0;
          this.isCounterSteering = false;
          if (wasCounter) this.events.savedSpin = true;
        }
      } else {
        this.counterDir = 0;
        this.isCounterSteering = false;
        // Normal glued high-downforce Formula cornering!
        const gripLerp = 1 - Math.exp(-11.5 * dt);
        this.yawRate += (targetYawRate - this.yawRate) * gripLerp;

        // Cancel lateral slip strongly when inside grip limit
        const latKill = Math.min(maxLatForce / CAR_SPECS.mass, Math.abs(vLat) / Math.max(dt, 0.016));
        aLat = -Math.sign(vLat) * latKill * 0.92 + (latDrag / CAR_SPECS.mass);
      }

      // Compute G-forces
      this.latG = (vFwd * this.yawRate) / 9.81;
      this.longG = aFwd / 9.81;

      // === Body Roll & FLIP / ROLLOVER Physics (차량 전복!) ===
      // Tipping torque from lateral acceleration + kerb bump kick!
      const kerbBump = this.isOnKerb && absSpeed > 22
        ? Math.sin(this.x * 2.1 + this.z * 2.1) * 0.5 + (Math.sign(trackInfo.lateral) * 1.4)
        : 0;

      const tipTorque = -this.latG * 0.24 - kerbBump * (absSpeed * 0.008) * Math.abs(steerInput);
      const restoreTorque = -this.roll * 18.0; // Stiff F4/F5 suspension tries to hold it flat...
      const rollDamp = -this.rollVel * 5.2;

      this.rollVel += (tipTorque + restoreTorque + rollDamp) * dt;

      // If lateral G blows past the flip threshold -> VIOLENT LAUNCH & ROLLOVER!
      const flipTrigger = flipRatio > 1.0 && Math.abs(steerInput) > 0.65 && absSpeed > 34;
      const kerbFlip = !input.autoLimitSteer && this.isOnKerb && Math.abs(this.latG) > 2.6 && Math.abs(steerInput) > 0.55 && absSpeed > 30;
      if (flipTrigger || kerbFlip) {
        this.events.triggeredFlip = true;
        this.isAirborne = true;
        this.isFlipped = true;
        this.vy = 4.6 + Math.min(5.2, (absSpeed - 28) * 0.08);
        const flipDir = -Math.sign(this.latG || steerInput || 1);
        this.rollVel = flipDir * (5.2 + Math.random() * 2.8);
        this.pitchVel = (Math.random() - 0.3) * 2.4;
        this.yawRate += -flipDir * (1.2 + Math.random() * 1.4);
      }

      // Pitch from acceleration / braking dive
      const targetPitch = -Math.max(-0.12, Math.min(0.12, this.longG * 0.022));
      this.pitchVel += ((targetPitch - this.pitch) * 20 - this.pitchVel * 6) * dt;
      this.pitch += this.pitchVel * dt;
      this.roll += this.rollVel * dt;

      // Subtle kerb vibration bounce
      this.bounce = this.isOnKerb && absSpeed > 8 ? Math.sin(performance.now() * 0.065) * 0.032 : 0;

      // Update velocities in local frame
      vFwd += aFwd * dt;
      vLat += aLat * dt;

      // Integrate yaw
      this.yaw += this.yawRate * dt;

      // Reconstruct world velocity using NEW heading so cornering feels crisp & glued
      const nSin = Math.sin(this.yaw);
      const nCos = Math.cos(this.yaw);
      if (this.isSpinning) {
        // Preserve world momentum during spinout so the car slides sideways while spinning!
        this.vx += (sinY * (vFwd - prevVFwd) + rightX * (vLat - prevVLat));
        this.vz += (cosY * (vFwd - prevVFwd) + rightZ * (vLat - prevVLat));
      } else {
        this.vx = nSin * vFwd - nCos * vLat;
        this.vz = nCos * vFwd + nSin * vLat;
      }
    } else {
      // === Airborne / Flipped Tumbling Physics ===
      this.vy -= 13.5 * dt; // punchy gravity
      this.y += this.vy * dt;

      // Free tumbling rotation
      this.roll += this.rollVel * dt;
      this.pitch += this.pitchVel * dt;
      this.yaw += this.yawRate * dt;

      // Air drag
      this.vx *= Math.max(0, 1 - 0.16 * dt);
      this.vz *= Math.max(0, 1 - 0.16 * dt);
      this.latG *= 0.9;
      this.longG *= 0.9;
      this.rollDanger = 1;

      // Ground impact & scraping bounce
      if (this.y <= 0) {
        this.y = 0;
        if (Math.abs(this.vy) > 2.2) {
          this.events.hitBarrier = Math.min(1, Math.abs(this.vy) / 10);
          this.vy = -this.vy * 0.38;
          this.rollVel *= 0.78;
          this.pitchVel *= 0.74;
        } else {
          this.vy = 0;
          this.isAirborne = false;
          // Heavy friction while sliding upside-down or on side!
          this.vx *= Math.max(0, 1 - 1.85 * dt);
          this.vz *= Math.max(0, 1 - 1.85 * dt);
          this.rollVel *= Math.max(0, 1 - 2.6 * dt);
          this.pitchVel *= Math.max(0, 1 - 3.2 * dt);
          this.yawRate *= Math.max(0, 1 - 2.2 * dt);
          this.events.scrapeSparks = Math.min(1, absSpeed / 25);

          // Settle flat upside down (180 deg) or upright (0 deg)
          const normRoll = Math.atan2(Math.sin(this.roll), Math.cos(this.roll));
          if (Math.abs(normRoll) < 0.7 && Math.abs(this.rollVel) < 1.2) {
            this.roll += (0 - normRoll) * 4 * dt;
            this.isFlipped = false;
          }
        }
      }
    }

    // Integrate world position
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // Track Barrier Wall Collisions
    const afterInfo = this.track.getClosestTrackInfo(this.x, this.z, this.trackHint);
    const maxLat = this.track.barrierOffset - 1.15;
    if (Math.abs(afterInfo.lateral) > maxLat) {
      const sign = Math.sign(afterInfo.lateral);
      const r = afterInfo.right;
      const p = afterInfo.point;

      // Clamp back inside wall
      this.x = p.x + r.x * sign * maxLat;
      this.z = p.z + r.z * sign * maxLat;

      const vn = this.vx * r.x + this.vz * r.z;
      if (vn * sign > 0) {
        const impact = Math.abs(vn);
        this.events.hitBarrier = Math.min(1, impact / 18);
        this.events.scrapeSparks = Math.min(1, impact / 10);

        // Bounce off wall with speed retention for exciting scrapes
        this.vx -= r.x * vn * 1.42;
        this.vz -= r.z * vn * 1.42;
        this.vx *= 0.88;
        this.vz *= 0.88;

        // Hard angled wall slam can kick a SPIN or FLIP!
        if (impact > 9.5) {
          this.yawRate += -sign * Math.min(4.2, impact * 0.22);
          this.isSpinning = true;
          this.events.triggeredSpin = true;
        }
        if (impact > 18.0 && !this.isAirborne) {
          this.isAirborne = true;
          this.isFlipped = true;
          this.vy = 3.8 + Math.min(4.5, impact * 0.14);
          this.rollVel = -sign * (4.5 + Math.random() * 2.5);
          this.events.triggeredFlip = true;
        }
      }
    }

    // Track flipped idle timer so user knows they can press R
    if (this.isFlipped && absSpeed < 3.5) this.flipRecoverTimer += dt;
    else this.flipRecoverTimer = 0;

    this.trackHint = afterInfo.index;
    this.lastTrackInfo = afterInfo;
  }
}
