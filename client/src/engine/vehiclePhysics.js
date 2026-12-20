// Deterministic AAA Arcade-Sim Vehicle Physics Core
// Shared (mirrored identically) between server authority and client 60/120Hz prediction.

export const ROAD_HALF_WIDTH_PHYS = 148;

export const PURSUIT_SPECS = {
  interceptor: {
    maxSpeed: 860,
    accelMul: 1.07,
    turnRate: 3.18,
    latGripMul: 1.04,
    aeroGrip: 0.34,
    driftNitroMul: 1.0,
    maxHp: 100,
    slipstreamBonus: 92,
    ramMul: 0.9,
  },
  apex: {
    maxSpeed: 825,
    accelMul: 1.04,
    turnRate: 3.34,
    latGripMul: 1.08,
    aeroGrip: 0.30,
    driftNitroMul: 1.45,
    maxHp: 100,
    slipstreamBonus: 65,
    ramMul: 1.0,
  },
  enforcer: {
    maxSpeed: 805,
    accelMul: 0.99,
    turnRate: 2.92,
    latGripMul: 0.98,
    aeroGrip: 0.26,
    driftNitroMul: 0.95,
    maxHp: 125,
    slipstreamBonus: 65,
    ramMul: 1.4,
  },
};

const GEAR_UPPER_RATIOS = [0.21, 0.39, 0.57, 0.74, 0.89, 1.38];
const GEAR_TORQUE_MUL = [1.46, 1.24, 1.08, 0.94, 0.84, 0.74];

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function normalizeAngle(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

export function stepVehicleSubstep(kart, inp, env, dt) {
  const spec = PURSUIT_SPECS[kart.spec] || PURSUIT_SPECS.interceptor;
  const speedBias = Number(env.speedBias || 1.0);
  const slope = env.slope || 0;
  const groundBefore = env.groundZ || 0;
  const groundedBefore = kart.z <= groundBefore + 2.5;
  const onIce = Boolean(env.onIce);
  const onCrackedIce = Boolean(env.onCrackedIce);
  const offRoadSnow = Boolean(env.offRoadSnow);

  // Absorb any legacy external knockback velocity smoothly into primary 2D velocity vector
  if (kart.knockVx || kart.knockVy) {
    kart.vx = (kart.vx || 0) + (kart.knockVx || 0);
    kart.vy = (kart.vy || 0) + (kart.knockVy || 0);
    kart.knockVx = 0;
    kart.knockVy = 0;
  }

  if (typeof kart.vx !== 'number' || typeof kart.vy !== 'number') {
    const h0 = kart.heading || 0;
    const sp0 = kart.speed || 0;
    kart.vx = Math.cos(h0) * sp0;
    kart.vy = Math.sin(h0) * sp0;
  }

  const fwdX = Math.cos(kart.heading);
  const fwdY = Math.sin(kart.heading);
  const rightX = -fwdY;
  const rightY = fwdX;

  const vFwd0 = kart.vx * fwdX + kart.vy * fwdY;
  let vFwd = vFwd0;
  let vLat = kart.vx * rightX + kart.vy * rightY;

  // Nitrous consumption & engagement
  const nitroDrainRate = kart.spec === 'interceptor' && kart.perk === 'rapid_cool' ? 20 : 24;
  const wantsNitro = Boolean(inp.nitro) && Boolean(inp.throttle) && (kart.nitro || 0) > 2 && (kart.spinTimer || 0) <= 0;
  if (wantsNitro) {
    if (!kart.nitroActive && kart.soundEvents) kart.soundEvents.push('nitro');
    kart.nitroActive = true;
    kart.nitro = Math.max(0, (kart.nitro || 0) - nitroDrainRate * dt);
  } else {
    kart.nitroActive = false;
  }

  // Target peak speed (hill physics + drafting + boost/nitro + surface drag)
  let targetMaxSpeed = spec.maxSpeed * speedBias;
  if (slope < -0.02) {
    targetMaxSpeed += Math.min(130, Math.abs(slope) * 920);
  } else if (slope > 0.02) {
    targetMaxSpeed -= Math.min(82, slope * 500);
  }
  const slipBonus = (spec.slipstreamBonus || 70) + (kart.spec === 'interceptor' && kart.perk === 'aero_slip' ? 20 : 0);
  if (kart.slipstreaming) targetMaxSpeed += slipBonus;
  if ((kart.boostTimer || 0) > 0) targetMaxSpeed = Math.max(targetMaxSpeed, 980 * speedBias);
  if (kart.nitroActive) targetMaxSpeed = Math.max(targetMaxSpeed, 1120);
  if ((kart.yetiTimer || 0) > 0) targetMaxSpeed = Math.max(targetMaxSpeed, kart.isBot ? 950 : 1060);

  if (offRoadSnow && groundedBefore) targetMaxSpeed *= 0.84;
  if (onCrackedIce && groundedBefore) targetMaxSpeed *= 0.62;

  kart.braking = Boolean(inp.brake);
  const rawSteer = clamp(Number(inp.steer || 0), -1, 1);

  // Speed-sensitive steering rack (smooth ramp-in on keyboard taps + swift self-centering)
  const steerRamp = Math.abs(rawSteer) > 0.05 ? 11.5 : 16.0;
  kart.steerAngle = (kart.steerAngle || 0) + (rawSteer - (kart.steerAngle || 0)) * Math.min(1, dt * steerRamp);
  kart.steerVisual = kart.steerAngle;

  // 6-speed gearbox shifting & RPM curve
  const baseTop = spec.maxSpeed;
  const speedRatioBase = clamp(Math.max(0, vFwd) / baseTop, 0, 1.38);
  let gear = clamp(kart.gear || 1, 1, 6);
  kart.gearCooldown = Math.max(0, (kart.gearCooldown || 0) - dt);
  kart.shiftTimer = Math.max(0, (kart.shiftTimer || 0) - dt);

  if (vFwd < -25) {
    gear = 0; // Reverse
  } else {
    if (gear === 0) gear = 1;
    const upThresh = GEAR_UPPER_RATIOS[gear - 1];
    const downThresh = gear > 1 ? GEAR_UPPER_RATIOS[gear - 2] * 0.84 : 0;
    if (gear < 6 && speedRatioBase > upThresh && kart.gearCooldown <= 0 && inp.throttle) {
      gear += 1;
      kart.shiftTimer = 0.068;
      kart.gearCooldown = 0.35;
    } else if (gear > 1 && speedRatioBase < downThresh && kart.gearCooldown <= 0) {
      gear -= 1;
      kart.gearCooldown = 0.25;
    }
  }
  kart.gear = gear;

  const gearLowRatio = gear > 1 ? GEAR_UPPER_RATIOS[gear - 2] * 0.82 : 0;
  const gearHighRatio = gear >= 1 ? GEAR_UPPER_RATIOS[gear - 1] : 0.35;
  const gearProg = gear === 0
    ? clamp(Math.abs(vFwd) / 290, 0, 1)
    : clamp((speedRatioBase - gearLowRatio) / Math.max(0.12, gearHighRatio - gearLowRatio), 0, 1);
  const wheelSpinBonus = inp.throttle && gear === 1 && Math.abs(vFwd) < 160 ? 1150 : 0;
  const targetRpm = inp.throttle
    ? Math.round(clamp(1650 + gearProg * 6450 + wheelSpinBonus, 1400, 8400))
    : Math.round(clamp(1200 + gearProg * 4900, 1100, 7600));
  kart.rpm = Math.round((kart.rpm || 1400) + (targetRpm - (kart.rpm || 1400)) * Math.min(1, dt * 15));

  // Surface traction friction & aerodynamic downforce load transfer
  let mu = 1.0;
  if (onCrackedIce && groundedBefore) mu = 0.36;
  else if (onIce && groundedBefore) mu = kart.spec === 'apex' && kart.perk === 'ice_blades' ? 0.62 : 0.48;
  else if (offRoadSnow && groundedBefore) mu = 0.78;
  if ((kart.iceTiresTimer || 0) > 0) mu = Math.min(mu, 0.42);
  if (!groundedBefore) mu = 0.08; // Tiny midair trim

  const aeroLoad = 1.0 + (spec.aeroGrip || 0.3) * clamp(Math.abs(vFwd) / 900, 0, 1.35) ** 2;
  let longAccelApplied = 0;
  let latAccelApplied = 0;

  let vLatFinal = vLat;
  let vFwdFinal = vFwd;

  if ((kart.spinTimer || 0) > 0) {
    kart.angularVel = 10.5;
    kart.heading = normalizeAngle(kart.heading + kart.angularVel * dt);
    const spinDrag = Math.exp(-2.3 * dt);
    kart.vx *= spinDrag;
    kart.vy *= spinDrag;
    const nFwdX = Math.cos(kart.heading);
    const nFwdY = Math.sin(kart.heading);
    vFwdFinal = kart.vx * nFwdX + kart.vy * nFwdY;
    vLatFinal = kart.vx * -nFwdY + kart.vy * nFwdX;
    kart.driftCharge = 0;
    kart.driftTier = 0;
    kart.driftAngle = 0;
  } else {
    // 1. Longitudinal Powertrain, Slope Gravity, Braking & Drag
    const gearMul = gear >= 1 ? GEAR_TORQUE_MUL[gear - 1] : 1.1;
    const shiftMul = kart.shiftTimer > 0 ? 0.68 : 1.0;
    const boostBase = kart.nitroActive || (kart.yetiTimer || 0) > 0 ? 1160 : 620;
    const driveAccel = boostBase * spec.accelMul * gearMul * shiftMul;
    const surfaceTraction = clamp(0.68 + mu * 0.34, 0.52, 1.04);

    if (inp.throttle && !(inp.brake && vFwd > 80)) {
      if (vFwd < targetMaxSpeed) {
        const speedRatio = clamp(vFwd / Math.max(1, targetMaxSpeed), 0, 1);
        const curve = 1.24 - 0.52 * speedRatio;
        let slopeAccel = 0;
        if (groundedBefore) {
          slopeAccel = slope < 0 ? Math.abs(slope) * 510 : -slope * 255;
        }
        const net = driveAccel * curve * surfaceTraction + slopeAccel;
        const prev = vFwd;
        vFwd = Math.min(targetMaxSpeed, vFwd + net * dt);
        longAccelApplied = (vFwd - prev) / Math.max(0.001, dt);
      } else {
        const bleed = onCrackedIce ? 7.2 : offRoadSnow ? 5.8 : 2.5;
        const prev = vFwd;
        vFwd = Math.max(targetMaxSpeed, vFwd - (vFwd - targetMaxSpeed) * bleed * dt);
        longAccelApplied = (vFwd - prev) / Math.max(0.001, dt);
      }
    } else if (inp.brake) {
      const prev = vFwd;
      const trailBraking = Boolean(inp.throttle) && vFwd > 80;
      const brakePow = (trailBraking ? 540 : vFwd > 0 ? 1240 : 720) * (groundedBefore ? 0.62 + 0.4 * mu : 0.15);
      const minFloor = trailBraking ? 75 : -300;
      vFwd = Math.max(minFloor, vFwd - brakePow * dt);
      longAccelApplied = (vFwd - prev) / Math.max(0.001, dt);
    } else {
      const rollDrag = (onIce ? 125 : offRoadSnow ? 420 : 320) * (groundedBefore ? 1.0 : 0.25);
      const prev = vFwd;
      if (vFwd > 0) vFwd = Math.max(0, vFwd - rollDrag * dt);
      else vFwd = Math.min(0, vFwd + rollDrag * dt);
      longAccelApplied = (vFwd - prev) / Math.max(0.001, dt);
    }

    // Apply longitudinal powertrain impulse + wind in world space BEFORE chassis yaw rotation
    const dvFwd = vFwd - vFwd0;
    kart.vx += fwdX * dvFwd;
    kart.vy += fwdY * dvFwd;
    if (env.windForce && groundedBefore) {
      kart.vx += (env.nx || 0) * env.windForce * dt;
      kart.vy += (env.ny || 0) * env.windForce * dt;
    }

    // 2. Drift Initiation (Shift OR Trail-Brake Entry), Charge & Assisted Countersteer
    const canDrift = groundedBefore && Math.abs(kart.steerAngle) > 0.14 && vFwd > 250;
    const trailBrakeEntry = Boolean(inp.brake && inp.throttle && canDrift);
    const wantsDrift = Boolean(inp.drift || trailBrakeEntry) && canDrift;
    const driftHoldBonus = kart.spec === 'apex' && kart.perk === 'drift_hold' ? 0.35 : 0;

    if (wantsDrift) {
      kart.driftCharge = Math.min(1.2, (kart.driftCharge || 0) + dt * spec.driftNitroMul);
      kart.driftTier = kart.driftCharge >= 0.9 ? 2 : kart.driftCharge >= 0.42 ? 1 : 0;
      kart.nitro = Math.min(100, (kart.nitro || 0) + 22 * spec.driftNitroMul * dt);
    } else {
      if ((kart.driftCharge || 0) >= 0.9) {
        kart.boostTimer = Math.max(kart.boostTimer || 0, 1.15 + driftHoldBonus);
        if (kart.soundEvents) kart.soundEvents.push('boost');
      } else if ((kart.driftCharge || 0) >= 0.42) {
        kart.boostTimer = Math.max(kart.boostTimer || 0, 0.72 + driftHoldBonus * 0.5);
        if (kart.soundEvents) kart.soundEvents.push('boost');
      }
      kart.driftCharge = 0;
      kart.driftTier = 0;
    }

    // 3. Speed-Sensitive Steering Yaw & Weight-Transfer Turn-In Bite
    const steerLockScale = 1.0 - 0.34 * clamp(Math.abs(vFwd) / 920, 0, 1);
    const lowSpeedFactor = clamp(Math.abs(vFwd) / 185, 0.4, 1.0);
    const revSign = vFwd < -20 ? -1 : 1;
    const driftYawMul = wantsDrift ? (onIce ? 1.24 : 1.38) : 1.0;
    const brakeBiteMul = inp.brake && vFwd > 220 ? 1.14 : 1.0;
    const gripYawMul = onIce && groundedBefore
      ? (kart.spec === 'apex' && kart.perk === 'ice_blades' ? 0.90 : 0.74)
      : (kart.iceTiresTimer || 0) > 0
        ? 0.62
        : 1.0;

    let targetYaw =
      kart.steerAngle *
      spec.turnRate *
      steerLockScale *
      lowSpeedFactor *
      revSign *
      driftYawMul *
      brakeBiteMul *
      gripYawMul;

    // Assisted Countersteer Stability Cap: prevent spinouts when slip exceeds ~33 deg
    const slipAngle = Math.atan2(vLat, Math.max(85, Math.abs(vFwd)));
    if (Math.abs(slipAngle) > 0.58 && vFwd > 180) {
      const excessSign = Math.sign(-slipAngle);
      if (Math.sign(targetYaw) === excessSign) {
        targetYaw *= clamp(1.0 - (Math.abs(slipAngle) - 0.58) * 1.4, 0.25, 1.0);
      }
    }

    kart.angularVel = (kart.angularVel || 0) + (targetYaw - (kart.angularVel || 0)) * Math.min(1, dt * 18);
    kart.heading = normalizeAngle(kart.heading + kart.angularVel * dt);

    // 4. Project inertial world velocity into new chassis basis -> genuine lateral tire slip & grip
    const newFwdX = Math.cos(kart.heading);
    const newFwdY = Math.sin(kart.heading);
    const newRightX = -newFwdY;
    const newRightY = newFwdX;

    const curFwd = kart.vx * newFwdX + kart.vy * newFwdY;
    const curLat = kart.vx * newRightX + kart.vy * newRightY;

    const maxLatGripAccel =
      (wantsDrift ? 1680 : 3050) * (spec.latGripMul || 1.0) * mu * aeroLoad;
    const slipRef = wantsDrift ? 155 : 95;
    latAccelApplied = -Math.tanh(curLat / slipRef) * maxLatGripAccel;
    let nextLat = curLat + latAccelApplied * dt;
    if (curLat !== 0 && Math.sign(nextLat) !== Math.sign(curLat)) {
      nextLat = 0;
    }
    if (!wantsDrift && groundedBefore && Math.abs(kart.steerAngle) < 0.08 && mu >= 0.7) {
      nextLat *= Math.exp(-6.0 * dt);
    }

    kart.vx = newFwdX * curFwd + newRightX * nextLat;
    kart.vy = newFwdY * curFwd + newRightY * nextLat;
    vFwdFinal = curFwd;
    vLatFinal = nextLat;

    const absSpeed = Math.hypot(vFwdFinal, vLatFinal);
    if (absSpeed > 60) {
      const rawSlip = clamp(-Math.atan2(vLatFinal, Math.max(80, Math.abs(vFwdFinal))), -0.62, 0.62);
      const driftVisualTarget = wantsDrift
        ? clamp(rawSlip * 1.15 + kart.steerAngle * 0.14, -0.58, 0.58)
        : rawSlip * 0.68;
      kart.driftAngle = (kart.driftAngle || 0) + (driftVisualTarget - (kart.driftAngle || 0)) * Math.min(1, dt * 12);
    } else {
      kart.driftAngle = (kart.driftAngle || 0) * Math.exp(-10 * dt);
    }
  }

  kart.speed = vFwdFinal;
  kart.vLat = vLatFinal;

  // World horizontal integration
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;

  // Spring-damper chassis suspension + dynamic longitudinal pitch & lateral roll
  const kSpring = 155;
  const cDamper = 21;
  kart.suspVz = (kart.suspVz || 0) + (-kSpring * (kart.suspZ || 0) - cDamper * (kart.suspVz || 0)) * dt;
  kart.suspZ = clamp((kart.suspZ || 0) + kart.suspVz * dt, -11, 11);

  const shiftDive = (kart.shiftTimer || 0) > 0 ? -0.022 : 0;
  const targetPitch = clamp((longAccelApplied / 1350) * 0.068 + shiftDive - (kart.suspVz || 0) * 0.00018, -0.095, 0.095);
  const latCentripetal = kart.angularVel * vFwdFinal;
  const targetRoll = clamp((latAccelApplied * 0.55 - latCentripetal * 0.45) / 2800 * 0.095, -0.11, 0.11);
  kart.pitch = (kart.pitch || 0) + (targetPitch - (kart.pitch || 0)) * Math.min(1, dt * 14);
  kart.roll = (kart.roll || 0) + (targetRoll - (kart.roll || 0)) * Math.min(1, dt * 13);

  return {
    vFwd: vFwdFinal,
    vLat: vLatFinal,
    groundedBefore,
    longAccelApplied,
    latAccelApplied,
  };
}

export function resolveBarrierGlance(kart, proj, wallHalfWidth = 160, wallClearance = 17) {
  const maxLat = wallHalfWidth - wallClearance;
  if (Math.abs(proj.lateral) <= maxLat) {
    return { hit: false, impactSpeed: 0 };
  }

  const sign = proj.lateral > 0 ? 1 : -1;
  const excess = Math.abs(proj.lateral) - maxLat;
  kart.x -= proj.nx * sign * (excess + 0.5);
  kart.y -= proj.ny * sign * (excess + 0.5);

  const wallNx = -proj.nx * sign;
  const wallNy = -proj.ny * sign;

  // Pick track tangent aligned with the car's general driving direction
  const dirDot = Math.cos(kart.heading) * proj.tx + Math.sin(kart.heading) * proj.ty;
  const tanSign = dirDot < -0.35 && (kart.speed || 0) >= 0 ? -1 : 1;
  const tanX = proj.tx * tanSign;
  const tanY = proj.ty * tanSign;
  const tanAngle = Math.atan2(tanY, tanX);

  const curVx = typeof kart.vx === 'number' ? kart.vx : Math.cos(kart.heading) * (kart.speed || 0);
  const curVy = typeof kart.vy === 'number' ? kart.vy : Math.sin(kart.heading) * (kart.speed || 0);
  const inward = curVx * wallNx + curVy * wallNy;
  const tanVel = curVx * tanX + curVy * tanY;
  const entrySpeed = Math.hypot(curVx, curVy);

  if (inward < 0) {
    // Glance wall collision energy smoothly into guardrail slide so the car never pins at 0 KM/H
    const impactSeverity = clamp(Math.abs(inward) / Math.max(120, entrySpeed), 0, 1);
    const keepRatio = 0.982 - impactSeverity * 0.26;
    const tanScrub = 0.985 - impactSeverity * 0.08;
    const tanDir = Math.abs(tanVel) > 25 ? Math.sign(tanVel) : (kart.speed || 0) < -20 ? -1 : 1;
    const minGlide = entrySpeed > 150 ? entrySpeed * keepRatio : entrySpeed * 0.88;
    const nextTan = tanDir * Math.max(Math.abs(tanVel) * tanScrub, minGlide);
    const outBounce = clamp(Math.abs(inward) * 0.18, 18, 112);

    kart.vx = tanX * nextTan + wallNx * outBounce;
    kart.vy = tanY * nextTan + wallNy * outBounce;
    kart.vLat = 0;
  } else if (entrySpeed > 60) {
    kart.vx *= 0.992;
    kart.vy *= 0.992;
  }

  // Smoothly glance nose heading parallel to wall tangent whenever angled toward barrier
  const noseInward = Math.cos(kart.heading) * wallNx + Math.sin(kart.heading) * wallNy;
  if (noseInward < -0.05) {
    const angleDiff = normalizeAngle(tanAngle - kart.heading);
    const deflectBlend = clamp(0.38 + Math.abs(inward) / 950, 0.38, 0.68);
    kart.heading = normalizeAngle(kart.heading + angleDiff * deflectBlend);
  }

  // Coordinate-free block on steering deeper into the barrier while riding the guardrail
  const rightX = -Math.sin(kart.heading);
  const rightY = Math.cos(kart.heading);
  const wallSteerDot = rightX * wallNx + rightY * wallNy;
  if (wallSteerDot * (kart.angularVel || 0) < 0) {
    kart.angularVel = 0;
  }
  if (wallSteerDot * (kart.steerAngle || 0) < 0) {
    kart.steerAngle *= 0.35;
  }

  kart.speed = kart.vx * Math.cos(kart.heading) + kart.vy * Math.sin(kart.heading);
  if (kart.knockVx || kart.knockVy) {
    kart.knockVx *= 0.4;
    kart.knockVy *= 0.4;
  }

  return { hit: true, impactSpeed: Math.max(0, -inward) };
}

export function stepKartPhysicsCore(kart, inp, track, opts = {}, dt) {
  const projBefore = track.projectToTrack(kart.x, kart.y, kart.trackSegIdx ?? -1);
  const onIce = projBefore.surface === 'ice';
  const pondCracked = Boolean(opts.pondCracked);
  const onCrackedIce = onIce && pondCracked;
  const offRoadSnow = !projBefore.onShortcut && Math.abs(projBefore.lateral) > ROAD_HALF_WIDTH_PHYS;
  const inExposedBlizzard = opts.blizzardActive && !projBefore.inTunnel && kart.z > 90;

  const prevVz = kart.vz || 0;
  kart.z = projBefore.groundZ;
  kart.vz = (kart.speed || 0) * projBefore.slope;

  stepVehicleSubstep(
    kart,
    inp,
    {
      speedBias: opts.speedBias || 1.0,
      slope: projBefore.slope,
      groundZ: projBefore.groundZ,
      onIce,
      onCrackedIce,
      offRoadSnow,
      windForce: inExposedBlizzard ? opts.windForce || 0 : 0,
      nx: projBefore.nx,
      ny: projBefore.ny,
    },
    dt
  );

  const boundary = track.resolveTrackBoundary(kart);
  const { proj } = boundary;
  if (boundary.cliffFall) {
    return { cliffFall: true, proj, wallHit: false, wallImpactSpeed: 0, didLandAirtime: false };
  }

  const slushSink = proj.surface === 'ice' && pondCracked ? -4.0 : 0;
  const groundAfter = proj.groundZ + slushSink;
  kart.s = proj.s;
  kart.slope = proj.slope;
  kart.bank = proj.bank;

  // Track jumps removed: keep car smoothly planted to continuous track slope with gentle grade suspension
  const roadDropVz = (kart.speed || 0) * proj.slope;
  const gradeJerk = roadDropVz - prevVz;
  if (Math.abs(gradeJerk) > 25) {
    kart.suspVz = (kart.suspVz || 0) - clamp(gradeJerk * 0.16, -75, 75);
  }
  kart.z = groundAfter;
  kart.vz = roadDropVz;
  kart.airTime = 0;

  if (boundary.hit) {
    kart.wallHitTimer = 0.14;
    kart.wallImpactSpeed = boundary.impactSpeed || 0;
  } else {
    kart.wallHitTimer = Math.max(0, (kart.wallHitTimer || 0) - dt);
  }

  return {
    cliffFall: false,
    proj,
    wallHit: Boolean(boundary.hit),
    wallImpactSpeed: boundary.impactSpeed || 0,
    didLandAirtime: false,
  };
}

