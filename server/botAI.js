import { ROAD_HALF_WIDTH, SHORTCUT_HALF_WIDTH, getTrack } from './tracks.js';

export const BOT_NAMES = [
  'Frostbite',
  'Valkyrie',
  'Glacier',
  'SubZero',
  'Blizzard',
  'Avalanche',
  'Apex-07',
  'Icicle',
];

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const DEFAULT_TRACK = getTrack('alpine_pass');

export function computeBotInput(bot, state, dt, packGap = 0, difficulty = 'normal', track = DEFAULT_TRACK) {
  if (bot.eliminated) {
    return { throttle: false, brake: true, steer: 0, drift: false, nitro: false, fire: false };
  }

  if (!bot.ai) {
    bot.ai = {
      laneOffset: (Math.random() - 0.5) * 90,
      laneTimer: 1 + Math.random() * 2,
      mineCooldown: 0,
      stuckTimer: 0,
      reverseTimer: 0,
    };
  }

  const ai = bot.ai;
  ai.laneTimer -= dt;
  ai.mineCooldown = Math.max(0, ai.mineCooldown - dt);

  if (Math.abs(bot.speed) < 60 && bot.respawnTimer <= 0 && state.phase === 'racing') {
    ai.stuckTimer += dt;
    if (ai.stuckTimer > 0.7) {
      ai.reverseTimer = 0.55;
      ai.stuckTimer = 0;
    }
  } else {
    ai.stuckTimer = Math.max(0, ai.stuckTimer - dt);
  }

  const proj = track.projectToTrack(bot.x, bot.y, bot.trackSegIdx ?? -1);

  if (ai.reverseTimer > 0) {
    ai.reverseTimer -= dt;
    const diff = normalizeAngle(proj.tangentAngle - bot.heading);
    return {
      throttle: false,
      brake: true,
      steer: diff > 0 ? -1 : 1,
      drift: false,
      nitro: false,
      fire: false,
    };
  }

  if (ai.laneTimer <= 0) {
    ai.laneTimer = 1.2 + Math.random() * 1.4;
    ai.laneOffset = (Math.random() - 0.5) * (ROAD_HALF_WIDTH * 1.12);
  }

  let targetLane = ai.laneOffset;

  const isEnemy = (k) => k.id !== bot.id && !k.eliminated && k.respawnTimer <= 0 && !(state.mode === 'team' && k.team === bot.team);

  if (!bot.weapon) {
    let bestCrate = null;
    let bestForward = 550;
    for (const c of state.crates) {
      if (!c.active) continue;
      const cp = track.projectToTrack(c.x, c.y, proj.segIdx);
      const ahead = track.wrapS(cp.s - proj.s);
      if (ahead > 40 && ahead < bestForward) {
        bestForward = ahead;
        bestCrate = cp;
      }
    }
    if (bestCrate) {
      targetLane = bestCrate.lateral;
    }
  } else if (state.raceElapsedMs > 6000) {
    for (const other of state.karts) {
      if (!isEnemy(other)) continue;
      const op = track.projectToTrack(other.x, other.y, proj.segIdx);
      const fwd = track.wrapS(op.s - proj.s);
      if (bot.spec === 'interceptor' && fwd > 110 && fwd < 380) {
        targetLane = op.lateral;
        break;
      }
      if (
        bot.spec === 'enforcer' &&
        (bot.speed > 560 || bot.nitroActive) &&
        fwd > 18 &&
        fwd < 130 &&
        Math.abs(op.lateral - proj.lateral) < 95
      ) {
        targetLane = op.lateral;
        break;
      }
    }
  }

  if (difficulty !== 'easy') {
    for (const m of state.mines) {
      if (!m.armed) continue;
      const mp = track.projectToTrack(m.x, m.y, proj.segIdx);
      const ahead = track.wrapS(mp.s - proj.s);
      if (ahead > 25 && ahead < 260 && Math.abs(mp.lateral - proj.lateral) < 58) {
        targetLane = mp.lateral > 0 ? -ROAD_HALF_WIDTH * 0.6 : ROAD_HALF_WIDTH * 0.6;
        break;
      }
    }
  }

  for (const p of state.projectiles) {
    if ((p.kind !== 'AVALANCHE' && p.kind !== 'ICICLE_DROP' && p.kind !== 'MAGMA_BOMB') || p.targetX === undefined) {
      continue;
    }
    const ap = track.projectToTrack(p.targetX, p.targetY, proj.segIdx);
    const ahead = track.wrapS(ap.s - proj.s);
    if (ahead > 10 && ahead < 300 && Math.abs(ap.lateral - proj.lateral) < 120) {
      targetLane = ap.lateral > 0 ? -ROAD_HALF_WIDTH * 0.72 : ROAD_HALF_WIDTH * 0.72;
      break;
    }
  }

  const scPoints = track.shortcutPoints || [];
  let aimPoint;
  if (
    scPoints.length > 5 &&
    (proj.onShortcut ||
      (difficulty === 'hard' &&
        proj.progressRatio >= track.shortcutEntryRatio - 0.02 &&
        proj.progressRatio <= track.shortcutEntryRatio + 0.03 &&
        bot.slotIndex % 2 === 0))
  ) {
    let scIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < scPoints.length; i += 1) {
      const sp = scPoints[i];
      const d = Math.hypot(sp.x - bot.x, sp.y - bot.y);
      if (d < bestD) {
        bestD = d;
        scIdx = i;
      }
    }
    const targetIdx = Math.min(scPoints.length - 1, scIdx + 4);
    const tgt = scPoints[targetIdx];
    const safeOffset = Math.max(-SHORTCUT_HALF_WIDTH * 0.35, Math.min(SHORTCUT_HALF_WIDTH * 0.35, targetLane * 0.25));
    aimPoint = { x: tgt.x + tgt.nx * safeOffset, y: tgt.y + tgt.ny * safeOffset };
  } else {
    const lookAheadDist = (bot.spec === 'interceptor' ? 275 : 235) + Math.max(0, bot.speed) * 0.24;
    aimPoint = track.sampleTrackAtS(proj.s + lookAheadDist, targetLane);
  }

  const desiredHeading = Math.atan2(aimPoint.y - bot.y, aimPoint.x - bot.x);
  const steerDiff = normalizeAngle(desiredHeading - bot.heading);

  const steerGain = difficulty === 'easy' ? 1.85 : difficulty === 'hard' ? 2.65 : 2.35;
  const steer = Math.max(-1, Math.min(1, steerDiff * steerGain));
  const sharpCorner = Math.abs(steerDiff) > (bot.spec === 'apex' ? 0.40 : 0.48);
  const wantDrift = difficulty !== 'easy' && sharpCorner && bot.speed > (bot.spec === 'apex' ? 370 : 420);
  const needTrailBrake = Math.abs(steerDiff) > 0.94 && bot.speed > 710;

  const farPoint = track.sampleTrackAtS(proj.s + 540, 0);
  const farAngleDiff = Math.abs(normalizeAngle(farPoint.tangentAngle - proj.tangentAngle));
  const uphillClimb = proj.slope > 0.04;
  const allowNitro = difficulty === 'easy' ? packGap <= 0.04 : true;
  const nitroMin = difficulty === 'hard' ? 25 : difficulty === 'easy' ? 55 : 35;
  const wantNitro = !needTrailBrake && allowNitro && state.raceElapsedMs > 3000 && !sharpCorner && (farAngleDiff < 0.22 || uphillClimb) && bot.nitro > nitroMin && !bot.nitroActive;

  let fire = false;
  if (bot.weapon) {
    let aheadEnemy = null;
    let aheadDist = Infinity;
    let behindDist = Infinity;

    for (const k of state.karts) {
      if (!isEnemy(k) || k.shieldTimer > 0) continue;
      const kp = track.projectToTrack(k.x, k.y, proj.segIdx);
      const fwd = track.wrapS(kp.s - proj.s);
      const bwd = track.wrapS(proj.s - kp.s);
      if (fwd > 20 && fwd < aheadDist) {
        aheadDist = fwd;
        aheadEnemy = k;
      }
      if (bwd > 15 && bwd < behindDist) {
        behindDist = bwd;
      }
    }

    const openingGrace = state.raceElapsedMs < 5000;

    if (bot.weapon === 'SHIELD') {
      fire = Boolean(bot.incomingThreat) || (aheadDist < 180 && bot.hp < bot.maxHp * 0.65);
    } else if (bot.weapon === 'ICE_MINE') {
      if (ai.mineCooldown <= 0 && behindDist < 320) {
        fire = true;
        ai.mineCooldown = 2.4;
      }
    } else if (bot.weapon === 'YETI_PLOW') {
      const yetiRange = difficulty === 'hard' ? 620 : 520;
      const allowYeti = difficulty === 'easy' ? packGap <= 0.06 : true;
      fire = !openingGrace && allowYeti && bot.yetiTimer <= 0 && aheadDist < yetiRange;
    } else if (bot.weapon === 'AVALANCHE') {
      fire = !openingGrace && aheadDist > 260 && aheadDist < 720;
    } else if (bot.weapon === 'ICICLE') {
      fire = !openingGrace && aheadDist < 950;
    } else if (bot.weapon === 'SHARDS' && aheadEnemy) {
      const dist = Math.hypot(aheadEnemy.x - bot.x, aheadEnemy.y - bot.y);
      const aim = Math.abs(normalizeAngle(Math.atan2(aheadEnemy.y - bot.y, aheadEnemy.x - bot.x) - bot.heading));
      fire = dist < 380 && aim < 0.45;
    } else if (bot.weapon === 'SNOWBALL' && aheadEnemy) {
      const dist = Math.hypot(aheadEnemy.x - bot.x, aheadEnemy.y - bot.y);
      const aim = Math.abs(normalizeAngle(Math.atan2(aheadEnemy.y - bot.y, aheadEnemy.x - bot.x) - bot.heading));
      fire = dist < 760 && aim < 0.28;
    }
  }

  return {
    throttle: true,
    brake: needTrailBrake,
    steer,
    drift: wantDrift,
    nitro: wantNitro,
    fire,
  };
}
