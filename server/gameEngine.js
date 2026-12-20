import {
  KART_PALETTE,
  KART_RADIUS,
  ROAD_HALF_WIDTH,
  TOTAL_LAPS,
  WALL_HALF_WIDTH,
  WALL_KART_CLEARANCE,
  getTrack,
} from './tracks.js';
import { PURSUIT_SPECS, stepKartPhysicsCore } from './vehiclePhysics.js';
import { BOT_NAMES, computeBotInput } from './botAI.js';
export { PURSUIT_SPECS };
import {
  getDailyChallengeConfig,
  getGhostLap,
  recordMatchProgression,
  saveGhostLap,
  saveMatchResult,
} from './dynamo.js';

const TICK_HZ = 30;
const DT = 1 / TICK_HZ;
const MAX_KARTS = 6;
export const MAX_ROOMS = 40;
const ROOM_IDLE_TTL_MS = 5 * 60 * 1000;
const TAKEDOWN_GOAL = 5;
const TAKEDOWN_TIME_LIMIT_MS = 180_000;
const TEAM_RANK_POINTS = [10, 6, 4, 3, 2, 1];

export const BOT_DIFFICULTIES = new Set(['easy', 'normal', 'hard']);
export const GAME_MODES = new Set(['pursuit', 'elimination', 'takedown', 'time_trial', 'daily', 'team']);
export const QUICK_CHATS = {
  1: 'Nice Pass!',
  2: 'Watch the Ice!',
  3: 'Box, Box!',
  4: 'GG!',
};

const WEAPON_POOL = ['SNOWBALL', 'ICICLE', 'AVALANCHE', 'SHARDS', 'YETI_PLOW', 'ICE_MINE', 'SHIELD'];
const WEAPON_AMMO = {
  SNOWBALL: 3,
  ICICLE: 1,
  AVALANCHE: 1,
  SHARDS: 2,
  YETI_PLOW: 1,
  ICE_MINE: 2,
  SHIELD: 1,
};

const FRONT_WEIGHTS = [
  ['SNOWBALL', 35],
  ['ICE_MINE', 30],
  ['SHIELD', 20],
  ['SHARDS', 15],
];
const MID_WEIGHTS = [
  ['SNOWBALL', 22],
  ['ICICLE', 20],
  ['SHARDS', 18],
  ['ICE_MINE', 14],
  ['SHIELD', 12],
  ['AVALANCHE', 10],
  ['YETI_PLOW', 4],
];
const BACK_WEIGHTS = [
  ['YETI_PLOW', 28],
  ['AVALANCHE', 26],
  ['ICICLE', 22],
  ['SHIELD', 14],
  ['SNOWBALL', 10],
];

export function rollPositionWeightedWeapon(position = 3, totalKarts = 6) {
  const rankRatio = totalKarts > 1 ? (position - 1) / (totalKarts - 1) : 0.5;
  const table = rankRatio <= 0.25 ? FRONT_WEIGHTS : rankRatio >= 0.7 ? BACK_WEIGHTS : MID_WEIGHTS;
  const total = table.reduce((sum, [, w]) => sum + w, 0);
  let r = Math.random() * total;
  for (const [weapon, weight] of table) {
    r -= weight;
    if (r <= 0) return weapon;
  }
  return table[0][0];
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function sanitizeColor(hex) {
  if (typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex)) {
    return hex.toLowerCase();
  }
  return null;
}

function sanitizeSpec(spec) {
  const s = String(spec || '').toLowerCase();
  return PURSUIT_SPECS[s] ? s : 'interceptor';
}

export function sanitizeDifficulty(difficulty) {
  const d = String(difficulty || '').toLowerCase();
  return BOT_DIFFICULTIES.has(d) ? d : 'normal';
}

export function sanitizeMode(mode) {
  const m = String(mode || '').toLowerCase();
  return GAME_MODES.has(m) ? m : 'pursuit';
}

function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function createKart(id, name, isBot, slotIndex, preferredColor = null, preferredSpec = 'interceptor', track, opts = {}) {
  const spawn = track.startGrid[slotIndex % track.startGrid.length];
  const proj = track.projectToTrack(spawn.x, spawn.y, spawn.segIdx);
  const specKey = sanitizeSpec(preferredSpec);
  const spec = PURSUIT_SPECS[specKey];
  const team = opts.mode === 'team' ? (slotIndex % 2 === 0 ? 'orange' : 'blue') : null;
  const fallbackColor =
    team === 'orange'
      ? ['#f97316', '#f59e0b', '#ef4444'][Math.floor(slotIndex / 2) % 3]
      : team === 'blue'
        ? ['#2563eb', '#38bdf8', '#6366f1'][Math.floor(slotIndex / 2) % 3]
        : KART_PALETTE[slotIndex % KART_PALETTE.length];

  return {
    id,
    name: String(name || 'Racer').trim().slice(0, 18) || 'Racer',
    isBot,
    slotIndex,
    spec: specKey,
    perk: String(opts.perk || ''),
    trail: String(opts.trail || 'standard'),
    team,
    color: team && isBot ? fallbackColor : sanitizeColor(preferredColor) || fallbackColor,
    x: spawn.x,
    y: spawn.y,
    z: spawn.groundZ,
    vz: 0,
    airTime: 0,
    slope: proj.slope,
    bank: proj.bank,
    knockVx: 0,
    knockVy: 0,
    vx: 0,
    vy: 0,
    vLat: 0,
    heading: spawn.tangentAngle,
    angularVel: 0,
    steerAngle: 0,
    speed: 0,
    gear: 1,
    rpm: 1400,
    shiftTimer: 0,
    gearCooldown: 0,
    suspZ: 0,
    suspVz: 0,
    pitch: 0,
    roll: 0,
    steerVisual: 0,
    driftAngle: 0,
    driftCharge: 0,
    driftTier: 0,
    boostTimer: 0,
    nitro: 40,
    nitroActive: false,
    braking: false,
    slipstreaming: false,
    wrongWay: false,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    weapon: null,
    ammo: 0,
    fireCooldown: 0,
    yetiTimer: 0,
    iceTiresTimer: 0,
    spinTimer: 0,
    shieldTimer: 0,
    respawnTimer: 0,
    nearMissCooldown: 0,
    slamCooldown: 0,
    chatCooldown: 0,
    readyLaunch: false,
    eliminated: false,
    incomingThreat: null,
    killedBy: null,
    kills: 0,
    deaths: 0,
    streak: 0,
    bestStreak: 0,
    damageDealt: 0,
    shotsFired: 0,
    currentLapKills: 0,
    bestLapKills: 0,
    survivedAvalanche: false,
    lastInputSeq: 0,
    trackSegIdx: proj.segIdx,
    s: proj.s,
    lastS: proj.s,
    lap: 0,
    sectorMask: 0,
    raceProgress: (proj.s - track.trackLength) / track.trackLength,
    lapStartMs: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    isBestLap: false,
    lapBannerTimer: 0,
    finished: false,
    finishTimeMs: 0,
    finishOrder: 0,
    position: slotIndex + 1,
    empTargetId: null,
    lapGhostFrames: [],
    bestGhostFrames: [],
    ghostSampleCounter: 0,
    inputs: {
      throttle: false,
      brake: false,
      steer: 0,
      drift: false,
      nitro: false,
      fire: false,
    },
    soundEvents: [],
    ws: null,
  };
}

function createCrates(track) {
  return track.crateSpawns.map((sp) => ({
    id: sp.id,
    x: sp.x,
    y: sp.y,
    z: sp.z,
    goldenOnly: sp.goldenOnly,
    golden: sp.goldenOnly,
    active: !sp.goldenOnly,
    respawnTimer: 0,
  }));
}

function createFreshRaceState(track, totalLaps = TOTAL_LAPS, mode = 'pursuit') {
  return {
    phase: 'countdown',
    mode,
    totalLaps,
    countdownMs: 3200,
    lastCountdownTick: 4,
    raceElapsedMs: 0,
    finishGraceTimer: -1,
    eliminationLapCutoff: 1,
    nextFinishOrder: 1,
    teamScores: { orange: 0, blue: 0 },
    blizzardActive: false,
    blizzardCycleTimer: 24,
    squallBoulderTimer: 2.0,
    pondCrackedTimer: 0,
    karts: [],
    crates: createCrates(track),
    projectiles: [],
    mines: [],
    explosions: [],
    hitEvents: [],
    kartEvents: [],
    chatEvents: [],
    killfeed: [],
    nextProjId: 1,
    nextKillId: 1,
    nextExpId: 1,
    tickSeq: 0,
    savedToDb: false,
  };
}

export class GameManager {
  constructor() {
    this.rooms = new Map();
    this.completedMatches = new Map();
    this.tickInterval = null;
    this.lastTickAt = Date.now();
    this.accumulator = 0;
    this.gcCounter = 0;
  }

  start() {
    if (this.tickInterval) return;
    this.lastTickAt = Date.now();
    this.tickInterval = setInterval(() => {
      const now = Date.now();
      const frameSec = Math.min(0.15, (now - this.lastTickAt) / 1000);
      this.lastTickAt = now;
      this.accumulator += frameSec;

      while (this.accumulator >= DT) {
        this.accumulator -= DT;
        for (const room of this.rooms.values()) {
          this.stepRoom(room);
        }
      }

      this.gcCounter += 1;
      if (this.gcCounter >= 350) {
        this.gcCounter = 0;
        this.cleanupOldRooms(now);
      }
    }, 8);
  }

  stop() {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  cleanupOldRooms(now) {
    for (const [code, room] of this.rooms.entries()) {
      const hasHuman = room.state.karts.some((k) => !k.isBot);
      if (!hasHuman && now - room.lastHumanActivityAt > ROOM_IDLE_TTL_MS) {
        this.rooms.delete(code);
      }
    }
  }

  createRoom(options = {}) {
    if (this.rooms.size >= MAX_ROOMS) {
      const err = new Error('Server room capacity reached. Try again shortly.');
      err.statusCode = 503;
      throw err;
    }
    const opts = typeof options === 'number' ? { botCount: options } : options || {};
    let mode = sanitizeMode(opts.mode);
    let trackId = opts.trackId || 'alpine_pass';
    let difficulty = sanitizeDifficulty(opts.difficulty);
    let totalLaps = clamp(Number(opts.totalLaps ?? TOTAL_LAPS), 1, 5);
    let dailyDateKey = opts.dailyDateKey || null;
    let activeMode = mode;

    if (mode === 'daily') {
      const daily = getDailyChallengeConfig();
      dailyDateKey = daily.dateKey;
      trackId = daily.trackId;
      difficulty = daily.difficulty;
      totalLaps = daily.totalLaps;
      activeMode = daily.mode;
    }

    const track = getTrack(trackId);
    const botCount = mode === 'time_trial' ? 0 : activeMode === 'team' ? 5 : clamp(Number(opts.botCount ?? 5), 1, 5);

    const code = generateRoomCode(this.rooms);
    const room = {
      code,
      createdAt: Date.now(),
      lastHumanActivityAt: Date.now(),
      isPublic: Boolean(opts.isPublic),
      requestedMode: mode,
      mode: activeMode,
      dailyDateKey,
      trackId: track.id,
      track,
      targetTotalKarts: mode === 'time_trial' ? 1 : activeMode === 'team' ? MAX_KARTS : Math.max(2, Math.min(MAX_KARTS, 1 + botCount)),
      totalLaps,
      difficulty,
      state: createFreshRaceState(track, totalLaps, activeMode),
    };
    this.fillBots(room);
    this.rooms.set(code, room);
    return room;
  }

  findOrCreatePublicRoom(opts = {}) {
    const mode = sanitizeMode(opts.mode);
    const trackId = String(opts.trackId || 'alpine_pass').toLowerCase();
    const difficulty = sanitizeDifficulty(opts.difficulty);

    for (const room of this.rooms.values()) {
      if (!room.isPublic || room.requestedMode === 'time_trial') continue;
      if (room.requestedMode !== mode) continue;
      if (mode !== 'daily' && room.trackId !== trackId) continue;
      if (room.state.phase === 'finished') continue;
      if (room.state.phase === 'racing' && room.state.raceElapsedMs > 20000) continue;
      const humanCount = room.state.karts.filter((k) => !k.isBot).length;
      if (humanCount < MAX_KARTS) {
        return room;
      }
    }

    return this.createRoom({
      ...opts,
      mode,
      trackId,
      difficulty,
      isPublic: true,
    });
  }

  getRoom(code) {
    if (!code) return null;
    return this.rooms.get(String(code).toUpperCase()) || null;
  }

  getRoomResult(code) {
    if (!code) return null;
    return this.completedMatches.get(String(code).toUpperCase()) || null;
  }

  fillBots(room) {
    if (room.requestedMode === 'time_trial') return;
    const s = room.state;
    const specKeys = Object.keys(PURSUIT_SPECS);
    const needed = room.targetTotalKarts - s.karts.length;
    for (let i = 0; i < needed; i++) {
      const slot = this.findFreeSlot(s.karts);
      const usedNames = new Set(s.karts.map((k) => k.name));
      const botName = BOT_NAMES.find((n) => !usedNames.has(n)) || `Racer-${slot + 1}`;
      const usedColors = new Set(s.karts.map((k) => k.color));
      const botColor = KART_PALETTE.find((c) => !usedColors.has(c)) || KART_PALETTE[slot % KART_PALETTE.length];
      const botSpec = specKeys[slot % specKeys.length];
      s.karts.push(
        createKart(`bot-${slot}-${Date.now()}-${i}`, botName, true, slot, botColor, botSpec, room.track, {
          mode: room.mode,
        })
      );
    }
  }

  findFreeSlot(karts) {
    const used = new Set(karts.map((k) => k.slotIndex));
    for (let i = 0; i < MAX_KARTS; i++) {
      if (!used.has(i)) return i;
    }
    return karts.length % MAX_KARTS;
  }

  attachSocket(code, ws, playerName = 'Racer', preferredColor = null, preferredSpec = 'interceptor', opts = {}) {
    const upperCode = String(code || '').toUpperCase();
    let room = this.rooms.get(upperCode);
    if (!room) {
      room = this.createRoom({
        mode: opts.mode || 'pursuit',
        trackId: opts.trackId || 'alpine_pass',
        difficulty: opts.difficulty || 'normal',
      });
      this.rooms.delete(room.code);
      room.code = upperCode;
      this.rooms.set(upperCode, room);
    }

    room.lastHumanActivityAt = Date.now();
    const s = room.state;
    if (s.karts.length >= MAX_KARTS) {
      const botIdx = s.karts.findIndex((k) => k.isBot);
      if (botIdx >= 0) {
        s.karts.splice(botIdx, 1);
      }
    }

    const slot = this.findFreeSlot(s.karts);
    const id = `p-${slot}-${Math.random().toString(36).slice(2, 6)}`;
    const kart = createKart(id, playerName, false, slot, preferredColor, preferredSpec, room.track, {
      mode: room.mode,
      perk: opts.perk,
      trail: opts.trail,
    });
    kart.ws = ws;
    s.karts.push(kart);
    this.fillBots(room);

    const t = room.track;
    this.sendToSocket(ws, {
      type: 'init',
      roomCode: room.code,
      playerId: id,
      mode: room.requestedMode,
      activeMode: room.mode,
      trackId: t.id,
      trackName: t.name,
      trackTheme: t.theme,
      hazardKind: t.hazardKind,
      totalLaps: s.totalLaps,
      trackLength: t.trackLength,
      roadHalfWidth: ROAD_HALF_WIDTH,
      wallHalfWidth: WALL_HALF_WIDTH,
      wallClearance: WALL_KART_CLEARANCE,
      ghostFrames: [],
      trackPoints: t.trackPoints.filter((_, idx) => idx % 2 === 0).map((p) => ({
        x: Number(p.x.toFixed(1)),
        y: Number(p.y.toFixed(1)),
        z: Number(p.z.toFixed(1)),
        s: Number(p.s.toFixed(1)),
        bank: Number(p.bank.toFixed(3)),
        slope: Number(p.slope.toFixed(3)),
        nx: Number(p.nx.toFixed(3)),
        ny: Number(p.ny.toFixed(3)),
        surface: p.surface,
        inTunnel: p.inTunnel,
      })),
      shortcutPoints: t.shortcutPoints.map((p) => ({
        x: Number(p.x.toFixed(1)),
        y: Number(p.y.toFixed(1)),
        z: Number(p.z.toFixed(1)),
        slope: Number(p.slope.toFixed(3)),
        nx: Number(p.nx.toFixed(3)),
        ny: Number(p.ny.toFixed(3)),
      })),
      jumpPads: t.jumpPads,
    });

    if (room.requestedMode === 'time_trial') {
      getGhostLap(room.trackId, kart.name)
        .then((existingGhost) => {
          if (existingGhost?.frames?.length) {
            this.sendToSocket(ws, {
              type: 'ghost_data',
              lapMs: existingGhost.lapMs,
              frames: existingGhost.frames,
            });
          }
        })
        .catch(() => {});
    }

    this.broadcastRoomState(room);
    return { room, playerId: id };
  }

  detachSocket(ws) {
    for (const room of this.rooms.values()) {
      const idx = room.state.karts.findIndex((k) => k.ws === ws);
      if (idx >= 0) {
        room.state.karts.splice(idx, 1);
        room.lastHumanActivityAt = Date.now();
        this.fillBots(room);
        this.broadcastRoomState(room);
      }
    }
  }

  handleMessage(ws, room, playerId, msg) {
    if (!room || !msg || typeof msg !== 'object') return;
    room.lastHumanActivityAt = Date.now();
    const s = room.state;

    if (msg.type === 'kart_input') {
      const kart = s.karts.find((k) => k.id === playerId);
      if (!kart) return;
      kart.inputs = {
        throttle: Boolean(msg.throttle),
        brake: Boolean(msg.brake),
        steer: clamp(Number(msg.steer) || 0, -1, 1),
        drift: Boolean(msg.drift),
        nitro: Boolean(msg.nitro),
        fire: Boolean(msg.fire),
      };
      if (Number.isFinite(Number(msg.seq))) {
        kart.lastInputSeq = Number(msg.seq);
      }
      return;
    }

    if (msg.type === 'drop_weapon') {
      const kart = s.karts.find((k) => k.id === playerId);
      if (kart && kart.weapon && kart.yetiTimer <= 0) {
        kart.weapon = null;
        kart.ammo = 0;
      }
      return;
    }

    if (msg.type === 'quick_chat') {
      const kart = s.karts.find((k) => k.id === playerId);
      const text = QUICK_CHATS[msg.code];
      if (!kart || !text || kart.chatCooldown > 0) return;
      kart.chatCooldown = 1.5;
      s.chatEvents.push({
        id: s.nextKillId++,
        kartId: kart.id,
        name: kart.name,
        senderName: kart.name,
        color: kart.color,
        text,
        atMs: Math.round(s.raceElapsedMs),
      });
      if (s.chatEvents.length > 8) s.chatEvents.shift();
      return;
    }

    if (msg.type === 'restart_match') {
      if (s.phase === 'finished') {
        const humans = s.karts
          .filter((k) => !k.isBot)
          .map((k) => ({ id: k.id, name: k.name, color: k.color, spec: k.spec, perk: k.perk, trail: k.trail, ws: k.ws }));
        room.state = createFreshRaceState(room.track, room.totalLaps, room.mode);
        humans.forEach((h, idx) => {
          const nk = createKart(h.id, h.name, false, idx, h.color, h.spec, room.track, {
            mode: room.mode,
            perk: h.perk,
            trail: h.trail,
          });
          nk.ws = h.ws;
          room.state.karts.push(nk);
        });
        this.fillBots(room);
        this.broadcastRoomState(room);
      }
    }
  }

  stepRoom(room) {
    const s = room.state;
    const track = room.track;
    if (s.phase === 'finished') return;

    s.tickSeq += 1;
    s.hitEvents = [];
    s.kartEvents = [];

    if (s.phase === 'countdown') {
      s.countdownMs = Math.max(0, s.countdownMs - DT * 1000);
      const secLeft = Math.ceil(s.countdownMs / 1000);
      for (const k of s.karts) {
        k.soundEvents = [];
        if (s.countdownMs <= 1250 && !k.isBot) {
          k.readyLaunch = Boolean(k.inputs?.throttle);
        }
      }

      if (secLeft < s.lastCountdownTick && secLeft > 0) {
        s.lastCountdownTick = secLeft;
        for (const k of s.karts) {
          if (!k.isBot) k.soundEvents.push('countdown_beep');
        }
      }

      if (s.countdownMs <= 0) {
        s.phase = 'racing';
        for (const k of s.karts) {
          if (!k.isBot) k.soundEvents.push('go_horn');
          if (k.readyLaunch) {
            k.readyLaunch = false;
            k.boostTimer = 1.05;
            k.speed = 460;
            k.vx = Math.cos(k.heading) * 460;
            k.vy = Math.sin(k.heading) * 460;
            k.gear = 2;
            k.rpm = 6200;
            k.nitro = Math.min(100, k.nitro + 25);
            k.soundEvents.push('boost');
            s.kartEvents.push({
              id: s.nextExpId++,
              kartId: k.id,
              kind: 'perfect_launch',
              text: 'PERFECT LAUNCH! +25% NITRO',
            });
          }
        }
      }

      this.broadcastRoomState(room);
      return;
    }

    s.raceElapsedMs += DT * 1000;
    s.pondCrackedTimer = Math.max(0, s.pondCrackedTimer - DT);

    s.explosions = s.explosions.filter((ex) => {
      ex.timer -= DT;
      return ex.timer > 0;
    });

    // Blizzard / Hazard storms (disabled in pure time_trial for clean fair lap timing)
    if (room.requestedMode !== 'time_trial') {
      s.blizzardCycleTimer -= DT;
      if (s.blizzardCycleTimer <= 0) {
        s.blizzardActive = !s.blizzardActive;
        s.blizzardCycleTimer = s.blizzardActive ? 10 : 28;
        if (s.blizzardActive) {
          s.squallBoulderTimer = 1.6;
          for (const c of s.crates) {
            if (c.goldenOnly) {
              c.active = true;
              c.golden = true;
              c.respawnTimer = 0;
            }
          }
        }
      }

      if (s.blizzardActive) {
        s.squallBoulderTimer -= DT;
        if (s.squallBoulderTimer <= 0) {
          s.squallBoulderTimer = 3.5;
          const pack = [...s.karts]
            .filter((k) => !k.eliminated && k.respawnTimer <= 0 && !k.finished)
            .sort((a, b) => a.position - b.position);
          const target = pack[Math.floor(Math.random() * Math.min(3, pack.length))];
          if (target) {
            const dropLat = (Math.random() - 0.5) * ROAD_HALF_WIDTH * 1.1;
            const dropSpot = track.sampleTrackAtS(target.s + 430, dropLat);
            s.projectiles.push({
              id: s.nextProjId++,
              kind: track.hazardKind || 'AVALANCHE',
              ownerId: null,
              x: dropSpot.x,
              y: dropSpot.y,
              z: dropSpot.groundZ + 440,
              vz: -180,
              heading: dropSpot.tangentAngle,
              speed: 0,
              damage: 55,
              life: 1.5,
              targetX: dropSpot.x,
              targetY: dropSpot.y,
              targetZ: dropSpot.groundZ,
            });
          }
        }
      }
    }

    for (const c of s.crates) {
      if (!c.active && !c.goldenOnly) {
        c.respawnTimer -= DT;
        if (c.respawnTimer <= 0) c.active = true;
      }
    }

    const humanRacers = s.karts.filter((k) => !k.isBot && !k.eliminated);
    const humanRefProgress = humanRacers.length ? Math.max(...humanRacers.map((h) => h.raceProgress)) : 0;

    for (const kart of s.karts) {
      kart.soundEvents = [];
      kart.lapBannerTimer = Math.max(0, kart.lapBannerTimer - DT);
      kart.chatCooldown = Math.max(0, kart.chatCooldown - DT);

      if (kart.eliminated) {
        kart.speed = 0;
        continue;
      }

      if (kart.respawnTimer > 0) {
        kart.respawnTimer = Math.max(0, kart.respawnTimer - DT);
        if (kart.respawnTimer === 0) {
          this.respawnKartOnTrack(s, kart, track);
        }
        continue;
      }

      kart.shieldTimer = Math.max(0, kart.shieldTimer - DT);
      kart.fireCooldown = Math.max(0, kart.fireCooldown - DT);
      kart.boostTimer = Math.max(0, kart.boostTimer - DT);
      kart.yetiTimer = Math.max(0, kart.yetiTimer - DT);
      kart.iceTiresTimer = Math.max(0, kart.iceTiresTimer - DT);
      kart.spinTimer = Math.max(0, kart.spinTimer - DT);
      kart.nearMissCooldown = Math.max(0, kart.nearMissCooldown - DT);
      kart.slamCooldown = Math.max(0, kart.slamCooldown - DT);
      kart.incomingThreat = null;

      kart.slipstreaming = false;
      if (kart.speed > 260) {
        for (const other of s.karts) {
          if (other.id === kart.id || other.eliminated || other.respawnTimer > 0) continue;
          const ahead = track.wrapS(other.s - kart.s);
          if (other.speed > 190 && ahead > 45 && ahead < 280) {
            const dist = Math.hypot(other.x - kart.x, other.y - kart.y);
            if (dist < 275) {
              kart.slipstreaming = true;
              kart.nitro = Math.min(100, kart.nitro + 14 * DT);
            }
          }
          if (
            kart.speed > 520 &&
            kart.nearMissCooldown <= 0 &&
            Math.abs(kart.z - other.z) < 42 &&
            !(s.mode === 'team' && kart.team === other.team) &&
            (Math.abs(kart.speed - other.speed) > 95 || kart.nitroActive || kart.boostTimer > 0)
          ) {
            const passDist = Math.hypot(other.x - kart.x, other.y - kart.y);
            const longSep = Math.min(track.wrapS(other.s - kart.s), track.wrapS(kart.s - other.s));
            if (passDist >= KART_RADIUS * 2 && passDist <= KART_RADIUS * 2 + 44 && longSep < 52) {
              kart.nearMissCooldown = 2.6;
              kart.nitro = Math.min(100, kart.nitro + 12);
              kart.soundEvents.push('near_miss');
              if (!kart.isBot) {
                s.kartEvents.push({
                  id: s.nextExpId++,
                  kartId: kart.id,
                  kind: 'near_miss',
                  text: 'CLOSE PASS! +12% NITRO',
                });
              }
            }
          }
        }
      }

      const packGap = kart.isBot && humanRacers.length ? kart.raceProgress - humanRefProgress : 0;
      const inp = kart.isBot || kart.finished ? computeBotInput(kart, s, DT, packGap, room.difficulty, track) : kart.inputs;
      this.stepKartPhysics(room, s, kart, inp, packGap, room.difficulty, track);

      // Sample time-trial ghost keyframes every ~200ms while on lap >= 1
      if (room.requestedMode === 'time_trial' && !kart.isBot && kart.lap >= 1 && !kart.finished) {
        kart.ghostSampleCounter += 1;
        if (kart.ghostSampleCounter % 6 === 0 && kart.lapGhostFrames.length < 360) {
          kart.lapGhostFrames.push([
            Math.round(s.raceElapsedMs - kart.lapStartMs),
            Number(kart.x.toFixed(1)),
            Number(kart.y.toFixed(1)),
            Number(kart.z.toFixed(1)),
            Number(kart.heading.toFixed(3)),
          ]);
        }
      }

      if (room.requestedMode !== 'time_trial') {
        kart.empTargetId = null;
        if (kart.weapon === 'ICICLE') {
          let best = null;
          let bestFwd = 1050;
          for (const other of s.karts) {
            if (other.id === kart.id || other.eliminated || other.respawnTimer > 0 || other.shieldTimer > 0) continue;
            if (s.mode === 'team' && kart.team === other.team) continue;
            const fwd = track.wrapS(other.s - kart.s);
            if (fwd > 25 && fwd < bestFwd) {
              bestFwd = fwd;
              best = other;
            }
          }
          if (best) kart.empTargetId = best.id;
        }

        if (!kart.finished && inp.fire && kart.fireCooldown <= 0 && kart.weapon) {
          this.fireWeapon(s, kart, track);
        }

        for (const c of s.crates) {
          if (!c.active) continue;
          if (Math.hypot(kart.x - c.x, kart.y - c.y) < KART_RADIUS + 26 && Math.abs(kart.z - c.z) < 55) {
            if (!kart.weapon) {
              c.active = false;
              c.respawnTimer = 5.5;
              const pick = rollPositionWeightedWeapon(kart.position, s.karts.length);
              kart.weapon = pick;
              kart.ammo = WEAPON_AMMO[pick] * (c.golden ? 2 : 1);
              kart.soundEvents.push('pickup');
            } else if (c.golden) {
              c.active = false;
              c.respawnTimer = 6.0;
              kart.ammo += WEAPON_AMMO[kart.weapon] || 1;
              kart.hp = Math.min(kart.maxHp, kart.hp + 25);
              kart.nitro = Math.min(100, kart.nitro + 40);
              kart.soundEvents.push('pickup');
              kart.soundEvents.push('boost');
            }
          }
        }
      }
    }

    // Collisions
    for (let i = 0; i < s.karts.length; i++) {
      for (let j = i + 1; j < s.karts.length; j++) {
        const a = s.karts[i];
        const b = s.karts[j];
        if (a.eliminated || b.eliminated || a.respawnTimer > 0 || b.respawnTimer > 0) continue;
        if (Math.abs(a.z - b.z) > 45) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = KART_RADIUS * 2;
        if (dist < minDist && dist > 0.001) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const friendly = s.mode === 'team' && a.team === b.team;
          const aYeti = a.yetiTimer > 0;
          const bYeti = b.yetiTimer > 0;

          if (!friendly && aYeti && bYeti) {
            a.knockVx -= nx * 360;
            a.knockVy -= ny * 360;
            b.knockVx += nx * 360;
            b.knockVy += ny * 360;
            a.soundEvents.push('hit');
            b.soundEvents.push('hit');
          } else if (!friendly && aYeti && b.shieldTimer <= 0) {
            const shatter = b.iceTiresTimer > 0;
            if (shatter) {
              a.soundEvents.push('shatter');
              s.explosions.push({ id: s.nextExpId++, x: b.x, y: b.y, z: b.z + 14, radius: 150, kind: 'SHATTER', timer: 0.45 });
              s.kartEvents.push({ id: s.nextExpId++, kartId: a.id, kind: 'shatter', text: 'CRYO-SHATTER! 2X KO' });
            }
            this.damageKart(s, b, b.maxHp, a, shatter ? 'CRYO_SHATTER' : 'YETI_PLOW', nx * 420, ny * 420);
          } else if (!friendly && bYeti && a.shieldTimer <= 0) {
            const shatter = a.iceTiresTimer > 0;
            if (shatter) {
              b.soundEvents.push('shatter');
              s.explosions.push({ id: s.nextExpId++, x: a.x, y: a.y, z: a.z + 14, radius: 150, kind: 'SHATTER', timer: 0.45 });
              s.kartEvents.push({ id: s.nextExpId++, kartId: b.id, kind: 'shatter', text: 'CRYO-SHATTER! 2X KO' });
            }
            this.damageKart(s, a, a.maxHp, b, shatter ? 'CRYO_SHATTER' : 'YETI_PLOW', -nx * 420, -ny * 420);
          } else {
            const rel = Math.max(110, Math.abs(a.speed) + Math.abs(b.speed)) * 0.22;
            const aHeavy = a.spec === 'enforcer' ? 0.72 : 1.0;
            const bHeavy = b.spec === 'enforcer' ? 0.72 : 1.0;
            a.knockVx -= nx * rel * aHeavy;
            a.knockVy -= ny * rel * aHeavy;
            b.knockVx += nx * rel * bHeavy;
            b.knockVy += ny * rel * bHeavy;
            if (!friendly) {
              this.tryPursuitSlam(s, a, b, nx, ny);
              this.tryPursuitSlam(s, b, a, -nx, -ny);
            }
          }

          track.resolveTrackBoundary(a);
          track.resolveTrackBoundary(b);
        }
      }
    }

    this.stepMines(s);
    this.stepProjectiles(s, track);

    for (const kart of s.karts) {
      if (kart.eliminated || kart.respawnTimer > 0 || kart.isBot) continue;
      const empIncoming = s.projectiles.some(
        (p) => p.kind === 'ICICLE' && p.targetId === kart.id && Math.hypot(p.x - kart.x, p.y - kart.y) < 880
      );
      if (empIncoming) {
        kart.incomingThreat = 'EMP';
        continue;
      }
      const yetiClosing = s.karts.some((other) => {
        if (other.id === kart.id || other.yetiTimer <= 0 || other.respawnTimer > 0) return false;
        if (s.mode === 'team' && kart.team === other.team) return false;
        const bwd = track.wrapS(kart.s - other.s);
        return bwd > 15 && bwd < 680;
      });
      if (yetiClosing) kart.incomingThreat = 'YETI';
    }

    // Mode-aware Standings Sort & Team Scoring
    const ranked = [...s.karts].sort((a, b) => {
      if (s.mode === 'takedown') {
        if (b.kills !== a.kills) return b.kills - a.kills;
        if (b.damageDealt !== a.damageDealt) return b.damageDealt - a.damageDealt;
      }
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      return b.raceProgress - a.raceProgress;
    });
    ranked.forEach((k, idx) => {
      k.position = idx + 1;
    });

    if (s.mode === 'team') {
      let orangePts = 0;
      let bluePts = 0;
      ranked.forEach((k, idx) => {
        const pts = (TEAM_RANK_POINTS[idx] || 0) + k.kills;
        if (k.team === 'orange') orangePts += pts;
        else if (k.team === 'blue') bluePts += pts;
      });
      s.teamScores = { orange: orangePts, blue: bluePts };
    }

    // Elimination Mode: knock out lowest active kart each completed lap threshold
    if (s.mode === 'elimination') {
      const activeRacers = ranked.filter((k) => !k.eliminated && !k.finished);
      if (activeRacers.length > 2) {
        const crossed = activeRacers.filter((k) => k.lap > s.eliminationLapCutoff).length;
        if (crossed >= activeRacers.length - 1) {
          const victim = activeRacers[activeRacers.length - 1];
          victim.eliminated = true;
          victim.speed = 0;
          victim.soundEvents.push('hit');
          s.eliminationLapCutoff += 1;
          s.kartEvents.push({ id: s.nextExpId++, kartId: victim.id, kind: 'eliminated', text: 'ELIMINATED!' });
          s.killfeed.unshift({
            id: s.nextKillId++,
            killerName: 'Knockout Cut',
            victimName: victim.name,
            weapon: 'ELIMINATED',
            isLeaderBounty: false,
            atMs: Math.round(s.raceElapsedMs),
          });
          s.killfeed = s.killfeed.slice(0, 5);
        }
      }
    }

    if (s.finishGraceTimer > 0) {
      s.finishGraceTimer -= DT;
    }

    const activeHumans = s.karts.filter((k) => !k.isBot);
    const allHumansFinishedOrEliminated =
      activeHumans.length > 0 && activeHumans.every((h) => h.finished || (room.mode === 'elimination' && h.eliminated));
    const graceExpired = s.finishGraceTimer <= 0 && s.nextFinishOrder > 1;
    const takedownWon =
      s.mode === 'takedown' &&
      (s.karts.some((k) => k.kills >= TAKEDOWN_GOAL) || s.raceElapsedMs >= TAKEDOWN_TIME_LIMIT_MS);
    const survLeft = s.mode === 'elimination' && ranked.filter((k) => !k.eliminated).length <= 1;

    if (allHumansFinishedOrEliminated || graceExpired || takedownWon || survLeft) {
      s.phase = 'finished';
      this.persistMatch(room);
    }

    this.broadcastRoomState(room);
  }

  tryPursuitSlam(s, attacker, victim, nx, ny) {
    if (s.raceElapsedMs < 5000 || attacker.slamCooldown > 0 || victim.shieldTimer > 0) return;
    if (s.mode === 'team' && attacker.team === victim.team) return;
    const isCharging = attacker.nitroActive || attacker.boostTimer > 0 || (attacker.spec === 'enforcer' && attacker.speed > 540);
    if (!isCharging || attacker.speed < 440) return;
    const spec = PURSUIT_SPECS[attacker.spec] || PURSUIT_SPECS.interceptor;
    const baseDmg = attacker.nitroActive ? 24 : 18;
    const shatter = victim.iceTiresTimer > 0;
    const dmg = Math.round(baseDmg * (spec.ramMul || 1.0) * (shatter ? 2 : 1));
    attacker.slamCooldown = 0.85;
    if (attacker.spec === 'enforcer' && attacker.perk === 'slam_repair') {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + 12);
    }
    attacker.soundEvents.push(shatter ? 'shatter' : 'slam');
    if (shatter) {
      s.explosions.push({ id: s.nextExpId++, x: victim.x, y: victim.y, z: victim.z + 12, radius: 130, kind: 'SHATTER', timer: 0.42 });
      s.kartEvents.push({ id: s.nextExpId++, kartId: attacker.id, kind: 'shatter', text: 'CRYO-SHATTER! 2X DMG' });
    }
    this.damageKart(s, victim, dmg, attacker, shatter ? 'CRYO_SHATTER' : 'PURSUIT_SLAM', nx * 310, ny * 310);
  }

  stepKartPhysics(room, s, kart, inp, packGap = 0, difficulty = 'normal', track) {
    let speedBias = 1.0;
    if (kart.isBot && !kart.finished && difficulty === 'easy') {
      if (packGap > 0.12) speedBias = 0.80;
      else if (packGap > 0.05) speedBias = 0.87;
      else if (packGap < -0.05) speedBias = 1.07;
    }

    const windForce = s.blizzardActive ? Math.sin(s.raceElapsedMs * 0.00055) * 145 : 0;
    let lastProj = null;
    const subDt = DT * 0.5;
    for (let sub = 0; sub < 2; sub += 1) {
      const stepRes = stepKartPhysicsCore(
        kart,
        inp,
        track,
        {
          speedBias,
          blizzardActive: s.blizzardActive,
          pondCracked: s.pondCrackedTimer > 0,
          windForce,
        },
        subDt
      );
      lastProj = stepRes.proj;
      if (stepRes.cliffFall) {
        kart.respawnTimer = 1.3;
        kart.killedBy = 'Canyon Cliff';
        kart.speed = 0;
        kart.vx = 0;
        kart.vy = 0;
        kart.soundEvents.push('hit');
        return;
      }
      if (stepRes.didLandAirtime) {
        s.kartEvents.push({ id: s.nextExpId++, kartId: kart.id, kind: 'airtime', text: 'AIRTIME! +20% NITRO' });
      }
    }

    const proj = lastProj || track.projectToTrack(kart.x, kart.y, kart.trackSegIdx);

    const ratio = proj.progressRatio;
    if (kart.lap >= 1) {
      if (ratio >= 0.22 && ratio <= 0.42) kart.sectorMask |= 1;
      if (ratio >= 0.46 && ratio <= 0.66) kart.sectorMask |= 2;
      if (ratio >= 0.72 && ratio <= 0.92) kart.sectorMask |= 4;
    }

    if (kart.lastS > track.trackLength * 0.85 && kart.s < track.trackLength * 0.15) {
      if (kart.lap === 0) {
        kart.lap = 1;
        kart.lapStartMs = s.raceElapsedMs;
        kart.lapGhostFrames = [];
        kart.ghostSampleCounter = 0;
      } else if (kart.sectorMask === 7) {
        const lapTime = Math.round(s.raceElapsedMs - kart.lapStartMs);
        if (lapTime > 4000) {
          const isBest = kart.bestLapMs === 0 || lapTime < kart.bestLapMs;
          kart.lastLapMs = lapTime;
          kart.isBestLap = isBest;
          if (isBest) {
            kart.bestLapMs = lapTime;
            if (room.requestedMode === 'time_trial' && !kart.isBot && kart.lapGhostFrames.length >= 4) {
              kart.bestGhostFrames = [...kart.lapGhostFrames];
              saveGhostLap(room.trackId, kart.name, lapTime, kart.bestGhostFrames).catch(() => {});
            }
          }
          kart.lapBannerTimer = 3.2;
        }
        kart.lapStartMs = s.raceElapsedMs;
        kart.lapGhostFrames = [];
        kart.ghostSampleCounter = 0;
        kart.currentLapKills = 0;
        kart.sectorMask = 0;
        kart.lap += 1;
        kart.soundEvents.push('lap_complete');

        if (s.mode !== 'takedown' && kart.lap > s.totalLaps && !kart.finished) {
          kart.finished = true;
          kart.finishTimeMs = Math.round(s.raceElapsedMs);
          kart.finishOrder = s.nextFinishOrder++;
          if (s.finishGraceTimer < 0) {
            s.finishGraceTimer = 15.0;
          }
        }
      }
    }
    kart.lastS = kart.s;

    if (kart.finished) {
      kart.raceProgress = s.totalLaps + 2 - kart.finishOrder * 0.01;
    } else if (kart.lap === 0) {
      kart.raceProgress = (kart.s - track.trackLength) / track.trackLength;
    } else {
      let effectiveS = kart.s;
      if (kart.sectorMask === 0 && kart.s > track.trackLength * 0.82) {
        effectiveS = kart.s - track.trackLength;
      } else if (kart.sectorMask === 7 && kart.s < track.trackLength * 0.18) {
        effectiveS = kart.s + track.trackLength;
      }
      kart.raceProgress = (kart.lap - 1) + effectiveS / track.trackLength;
    }

    const dirDot = Math.cos(kart.heading) * proj.tx + Math.sin(kart.heading) * proj.ty;
    kart.wrongWay = dirDot < -0.45 && kart.speed > 140;
  }

  fireWeapon(s, kart, track) {
    const w = kart.weapon;
    if (!w) return;
    kart.shotsFired += 1;

    if (w === 'SHIELD') {
      kart.shieldTimer = 4.5;
      kart.ammo -= 1;
      kart.fireCooldown = 0.4;
      kart.soundEvents.push('shield');
      let deflected = false;
      for (const p of s.projectiles) {
        if (p.kind === 'ICICLE' && p.targetId === kart.id) {
          p.targetId = null;
          p.life = Math.min(p.life, 0.25);
          deflected = true;
        }
      }
      if (deflected) {
        s.kartEvents.push({ id: s.nextExpId++, kartId: kart.id, kind: 'shield', text: 'FLARE DEFLECTED EMP!' });
      }
    } else if (w === 'YETI_PLOW') {
      kart.yetiTimer = 4.5;
      kart.boostTimer = Math.max(kart.boostTimer, 4.5);
      kart.ammo -= 1;
      kart.fireCooldown = 0.5;
      kart.soundEvents.push('yeti');
    } else if (w === 'ICE_MINE') {
      const proj = track.projectToTrack(kart.x, kart.y, kart.trackSegIdx);
      const dropPos = track.sampleTrackAtS(proj.s - 48, proj.lateral);
      s.mines.push({
        id: s.nextProjId++,
        ownerId: kart.id,
        ownerTeam: kart.team,
        x: dropPos.x,
        y: dropPos.y,
        z: dropPos.groundZ,
        angle: dropPos.tangentAngle,
        bank: dropPos.bank,
        slope: dropPos.slope,
        armTimer: 0.6,
        life: 26,
      });
      kart.ammo -= 1;
      kart.fireCooldown = 0.45;
      kart.soundEvents.push('mine');
    } else if (w === 'SHARDS') {
      for (const offset of [-0.28, -0.14, 0, 0.14, 0.28]) {
        const ang = kart.heading + offset;
        s.projectiles.push({
          id: s.nextProjId++,
          kind: 'SHARD',
          ownerId: kart.id,
          ownerTeam: kart.team,
          x: kart.x + Math.cos(ang) * 34,
          y: kart.y + Math.sin(ang) * 34,
          z: 18 + kart.z,
          vz: 0,
          heading: ang,
          speed: 1380,
          damage: 22,
          life: 0.5,
        });
      }
      kart.ammo -= 1;
      kart.fireCooldown = 0.45;
      kart.soundEvents.push('shards');
    } else if (w === 'AVALANCHE') {
      const proj = track.projectToTrack(kart.x, kart.y, kart.trackSegIdx);
      const landSpot = track.sampleTrackAtS(proj.s + 560, 0);
      const startZ = 24 + kart.z;
      const targetZ = landSpot.groundZ;
      const flightTime = 1.05;
      const g = 980;
      const vz = (targetZ - startZ + 0.5 * g * flightTime * flightTime) / flightTime;
      const dx = landSpot.x - kart.x;
      const dy = landSpot.y - kart.y;
      const speed = Math.hypot(dx, dy) / flightTime;
      const aimAng = Math.atan2(dy, dx);

      s.projectiles.push({
        id: s.nextProjId++,
        kind: 'AVALANCHE',
        ownerId: kart.id,
        ownerTeam: kart.team,
        x: kart.x,
        y: kart.y,
        z: startZ,
        vz,
        heading: aimAng,
        speed,
        damage: 65,
        life: flightTime + 0.15,
        targetX: landSpot.x,
        targetY: landSpot.y,
        targetZ,
      });
      kart.ammo -= 1;
      kart.fireCooldown = 0.5;
      kart.soundEvents.push('lob');
    } else if (w === 'ICICLE') {
      s.projectiles.push({
        id: s.nextProjId++,
        kind: 'ICICLE',
        ownerId: kart.id,
        ownerTeam: kart.team,
        targetId: kart.empTargetId,
        x: kart.x + Math.cos(kart.heading) * 38,
        y: kart.y + Math.sin(kart.heading) * 38,
        z: 20 + kart.z,
        vz: 0,
        heading: kart.heading,
        speed: 1200,
        damage: 45,
        life: 2.2,
      });
      kart.ammo -= 1;
      kart.fireCooldown = 0.45;
      kart.soundEvents.push('icicle');
    } else {
      s.projectiles.push({
        id: s.nextProjId++,
        kind: 'SNOWBALL',
        ownerId: kart.id,
        ownerTeam: kart.team,
        x: kart.x + Math.cos(kart.heading) * 38,
        y: kart.y + Math.sin(kart.heading) * 38,
        z: 18 + kart.z,
        vz: 0,
        heading: kart.heading,
        speed: 1520,
        damage: 35,
        life: 1.2,
      });
      kart.ammo -= 1;
      kart.fireCooldown = 0.25;
      kart.soundEvents.push('snowball');
    }

    if (kart.ammo <= 0) {
      kart.weapon = null;
      kart.ammo = 0;
    }
  }

  stepMines(s) {
    for (let i = s.mines.length - 1; i >= 0; i--) {
      const m = s.mines[i];
      m.armTimer = Math.max(0, m.armTimer - DT);
      m.life -= DT;
      if (m.life <= 0) {
        s.mines.splice(i, 1);
        continue;
      }
      if (m.armTimer > 0) continue;

      for (const k of s.karts) {
        if (k.eliminated || k.respawnTimer > 0 || k.shieldTimer > 0 || Math.abs(k.z - m.z) > 42) continue;
        if (s.mode === 'team' && m.ownerTeam && k.team === m.ownerTeam && k.id !== m.ownerId) continue;
        if (k.id === m.ownerId && m.life > 23.5) continue;
        if (Math.hypot(k.x - m.x, k.y - m.y) < KART_RADIUS + 34) {
          const owner = s.karts.find((o) => o.id === m.ownerId);
          k.spinTimer = 1.15;
          k.iceTiresTimer = 3.0;
          this.damageKart(s, k, 45, owner, 'ICE_MINE', 0, 0);
          s.explosions.push({ id: s.nextExpId++, x: m.x, y: m.y, z: m.z, radius: 95, kind: 'MINE', timer: 0.45 });
          s.mines.splice(i, 1);
          break;
        }
      }
    }
  }

  stepProjectiles(s, track) {
    const SUBSTEPS = 4;
    const subDt = DT / SUBSTEPS;

    for (let i = s.projectiles.length - 1; i >= 0; i--) {
      const p = s.projectiles[i];
      p.life -= DT;

      if (p.kind === 'ICICLE') {
        let best = p.targetId
          ? s.karts.find((k) => k.id === p.targetId && !k.eliminated && k.respawnTimer <= 0 && k.shieldTimer <= 0)
          : null;
        if (!best) {
          let bestDist = 900;
          for (const k of s.karts) {
            if (k.id === p.ownerId || k.eliminated || k.respawnTimer > 0 || k.shieldTimer > 0) continue;
            if (s.mode === 'team' && p.ownerTeam && k.team === p.ownerTeam) continue;
            const d = Math.hypot(k.x - p.x, k.y - p.y);
            if (d < bestDist) {
              bestDist = d;
              best = k;
            }
          }
        }
        if (best) {
          const want = Math.atan2(best.y - p.y, best.x - p.x);
          const diff = normalizeAngle(want - p.heading);
          p.heading = normalizeAngle(p.heading + clamp(diff, -4.6 * DT, 4.6 * DT));
        }
      }

      if (p.kind === 'AVALANCHE' || p.kind === 'ICICLE_DROP' || p.kind === 'MAGMA_BOMB') {
        p.z += p.vz * DT;
        p.vz -= 980 * DT;
        p.x += Math.cos(p.heading) * p.speed * DT;
        p.y += Math.sin(p.heading) * p.speed * DT;
        const floorZ = p.targetZ ?? 0;
        if (p.z <= floorZ || p.life <= 0) {
          p.z = floorZ;
          this.detonateHazard(s, p, track);
          s.projectiles.splice(i, 1);
        }
        continue;
      }

      let removed = false;
      for (let step = 0; step < SUBSTEPS; step++) {
        p.x += Math.cos(p.heading) * p.speed * subDt;
        p.y += Math.sin(p.heading) * p.speed * subDt;
        const proj = track.projectToTrack(p.x, p.y, -1);
        p.z = proj.groundZ + 18;

        if (p.kind !== 'ICICLE' && track.pointHitsTrackWall(p.x, p.y, 8)) {
          s.explosions.push({ id: s.nextExpId++, x: p.x, y: p.y, z: p.z, radius: 42, kind: p.kind, timer: 0.25 });
          s.projectiles.splice(i, 1);
          removed = true;
          break;
        }

        for (const k of s.karts) {
          if (k.id === p.ownerId || k.eliminated || k.respawnTimer > 0 || k.shieldTimer > 0) continue;
          if (s.mode === 'team' && p.ownerTeam && k.team === p.ownerTeam) continue;
          if (Math.abs(k.z - (p.z - 18)) > 65) continue;
          if (Math.hypot(k.x - p.x, k.y - p.y) < KART_RADIUS + 20) {
            const owner = s.karts.find((o) => o.id === p.ownerId);
            if (p.kind === 'ICICLE') {
              k.iceTiresTimer = 3.2;
              k.speed *= 0.55;
            }
            const kx = Math.cos(p.heading) * 260;
            const ky = Math.sin(p.heading) * 260;
            this.damageKart(s, k, p.damage, owner, p.kind, kx, ky);
            s.explosions.push({ id: s.nextExpId++, x: p.x, y: p.y, z: p.z, radius: 58, kind: p.kind, timer: 0.3 });
            s.projectiles.splice(i, 1);
            removed = true;
            break;
          }
        }
        if (removed) break;
      }

      if (!removed && p.life <= 0) {
        s.projectiles.splice(i, 1);
      }
    }
  }

  detonateHazard(s, p, track) {
    const owner = p.ownerId ? s.karts.find((o) => o.id === p.ownerId) : null;
    s.explosions.push({ id: s.nextExpId++, x: p.x, y: p.y, z: p.z, radius: 195, kind: p.kind, timer: 0.55 });
    const proj = track.projectToTrack(p.x, p.y, -1);
    if (proj.surface === 'ice') {
      s.pondCrackedTimer = 10;
    }

    for (const k of s.karts) {
      if (k.eliminated || k.respawnTimer > 0 || k.shieldTimer > 0) continue;
      if (s.mode === 'team' && p.ownerTeam && k.team === p.ownerTeam && k.id !== p.ownerId) continue;
      const dist = Math.hypot(k.x - p.x, k.y - p.y);
      if (dist < 195 && Math.abs(k.z - p.z) < 110) {
        const ang = Math.atan2(k.y - p.y, k.x - p.x);
        const dmg = k.id === p.ownerId ? Math.round(p.damage * 0.35) : p.damage;
        k.vz = 390;
        k.z = Math.max(k.z, p.z + 4);
        this.damageKart(
          s,
          k,
          dmg,
          k.id === p.ownerId ? null : owner,
          p.kind,
          Math.cos(ang) * 320,
          Math.sin(ang) * 320
        );
        if (k.hp > 0 && k.respawnTimer <= 0) {
          k.survivedAvalanche = true;
        }
      }
    }
  }

  damageKart(s, victim, amount, attacker, weaponName, pushX, pushY) {
    if (victim.eliminated || victim.shieldTimer > 0 || victim.respawnTimer > 0) return;
    if (s.mode === 'team' && attacker && attacker.team === victim.team) return;
    const scaledAmt = victim.spec === 'enforcer' && victim.perk === 'reactive_hull' ? Math.round(amount * 0.8) : amount;
    victim.hp = Math.max(0, victim.hp - scaledAmt);
    victim.knockVx += pushX;
    victim.knockVy += pushY;
    victim.soundEvents.push('hit');

    let isKo = false;
    let isLeaderBounty = false;
    if (attacker && attacker.id !== victim.id) {
      attacker.damageDealt += scaledAmt;
      attacker.soundEvents.push('hit_confirm');
      victim.lastHitBy = attacker.id;
      victim.lastHitAt = s.raceElapsedMs;
    }

    if (victim.hp <= 0) {
      isKo = true;
      isLeaderBounty = victim.position === 1 && s.raceElapsedMs > 5000;
      victim.deaths += 1;
      victim.streak = 0;
      victim.respawnTimer = 2.0;
      victim.killedBy = attacker ? attacker.name : 'Hazard';
      victim.weapon = null;
      victim.ammo = 0;
      victim.yetiTimer = 0;
      victim.iceTiresTimer = 0;
      victim.spinTimer = 0;
      victim.nitroActive = false;
      victim.speed = 0;
      s.explosions.push({ id: s.nextExpId++, x: victim.x, y: victim.y, z: victim.z, radius: 135, kind: 'KO', timer: 0.6 });

      if (attacker && attacker.id !== victim.id) {
        attacker.kills += 1;
        attacker.currentLapKills += 1;
        attacker.bestLapKills = Math.max(attacker.bestLapKills, attacker.currentLapKills);
        attacker.streak += 1;
        attacker.bestStreak = Math.max(attacker.bestStreak, attacker.streak);
        attacker.nitro = isLeaderBounty ? 100 : Math.min(100, attacker.nitro + 60);
        attacker.soundEvents.push(isLeaderBounty ? 'leader_takedown' : 'takedown');
      }

      s.killfeed.unshift({
        id: s.nextKillId++,
        killerName: attacker ? attacker.name : 'Storm Hazard',
        victimName: victim.name,
        weapon: weaponName,
        isLeaderBounty,
        atMs: Math.round(s.raceElapsedMs),
      });
      s.killfeed = s.killfeed.slice(0, 5);
    }

    if (attacker && attacker.id !== victim.id) {
      s.hitEvents.push({
        id: s.nextExpId++,
        attackerId: attacker.id,
        victimId: victim.id,
        victimName: victim.name,
        amount: scaledAmt,
        ko: isKo,
        isLeaderBounty,
        weapon: weaponName,
      });
    }
  }

  respawnKartOnTrack(s, kart, track) {
    const pt = track.sampleTrackAtS(kart.s, 0);
    kart.x = pt.x;
    kart.y = pt.y;
    kart.z = pt.groundZ;
    kart.vz = 0;
    kart.airTime = 0;
    kart.slope = pt.slope;
    kart.bank = pt.bank;
    kart.knockVx = 0;
    kart.knockVy = 0;
    kart.heading = pt.tangentAngle;
    kart.angularVel = 0;
    kart.steerAngle = 0;
    kart.trackSegIdx = pt.segIdx;
    kart.speed = 260;
    kart.vx = Math.cos(pt.tangentAngle) * 260;
    kart.vy = Math.sin(pt.tangentAngle) * 260;
    kart.vLat = 0;
    kart.gear = 2;
    kart.rpm = 3400;
    kart.suspZ = 0;
    kart.suspVz = 0;
    kart.pitch = 0;
    kart.roll = 0;
    kart.hp = kart.maxHp;
    kart.shieldTimer = 2.5;
    kart.iceTiresTimer = 0;
    kart.spinTimer = 0;
    kart.yetiTimer = 0;
    kart.killedBy = null;
  }

  async persistMatch(room) {
    const s = room.state;
    if (s.savedToDb) return;
    s.savedToDb = true;

    const sorted = [...s.karts].sort((a, b) => a.position - b.position);
    const teamWinner = s.mode === 'team' ? (s.teamScores.orange >= s.teamScores.blue ? 'orange' : 'blue') : null;
    const standings = sorted.map((k, idx) => {
      const isWinner = s.mode === 'team' ? k.team === teamWinner : s.mode === 'takedown' ? idx === 0 : idx < 3 && !k.eliminated;
      return {
        id: k.id,
        name: k.name,
        color: k.color,
        spec: k.spec,
        team: k.team,
        isBot: k.isBot,
        eliminated: k.eliminated,
        position: idx + 1,
        isWinner,
        finishTimeMs: k.finishTimeMs || Math.round(s.raceElapsedMs),
        bestLapMs: k.bestLapMs,
        kills: k.kills,
        deaths: k.deaths,
        bestStreak: k.bestStreak,
        damageDealt: Math.round(k.damageDealt),
      };
    });

    const progressionUpdates = {};
    const humans = sorted.filter((k) => !k.isBot);
    const toSave = humans.length > 0 ? humans : sorted.slice(0, 1);

    for (const kart of toSave) {
      const st = standings.find((r) => r.id === kart.id) || standings[0];
      const earnedAch = [];
      if (st.isWinner && kart.shotsFired === 0 && room.requestedMode !== 'time_trial') {
        earnedAch.push('PACIFIST_PODIUM');
      }
      if (kart.bestLapKills >= 3) {
        earnedAch.push('HAT_TRICK_LAP');
      }
      if (kart.survivedAvalanche && st.isWinner) {
        earnedAch.push('AVALANCHE_SURVIVOR');
      }

      try {
        await saveMatchResult({
          roomCode: room.code,
          mode: room.requestedMode,
          trackId: room.trackId,
          dailyDateKey: room.dailyDateKey,
          playerName: st.name,
          winnerName: standings[0]?.name || st.name,
          position: st.position,
          isWinner: st.isWinner,
          finishTimeMs: st.finishTimeMs,
          bestLapMs: st.bestLapMs,
          kills: st.kills,
          deaths: st.deaths,
          bestStreak: st.bestStreak,
          damageDealt: st.damageDealt,
          standings,
        });
        if (!kart.isBot) {
          const prog = await recordMatchProgression(kart.name, {
            trackId: room.trackId,
            position: st.position,
            isWinner: st.isWinner,
            kills: st.kills,
            deaths: st.deaths,
            bestLapMs: st.bestLapMs,
            newAchievements: earnedAch,
          });
          progressionUpdates[kart.id] = prog;
        }
      } catch (err) {
        console.error('Failed to persist race result:', err);
      }
    }

    this.completedMatches.set(room.code, {
      roomCode: room.code,
      mode: room.requestedMode,
      activeMode: room.mode,
      trackId: room.trackId,
      teamScores: s.teamScores,
      winnerName: standings[0]?.name || 'Winner',
      finishedAt: new Date().toISOString(),
      standings,
      progressionUpdates,
    });
  }

  buildPayload(room) {
    const s = room.state;
    return {
      type: 'state',
      roomCode: room.code,
      tickSeq: s.tickSeq,
      serverTimeMs: Date.now(),
      phase: s.phase,
      mode: room.requestedMode,
      activeMode: room.mode,
      trackId: room.trackId,
      difficulty: room.difficulty || 'normal',
      totalLaps: s.totalLaps,
      countdownSec: Math.max(0, Math.ceil(s.countdownMs / 1000)),
      raceElapsedMs: Math.round(s.raceElapsedMs),
      takedownGoal: s.mode === 'takedown' ? TAKEDOWN_GOAL : null,
      takedownTimeLeftSec: s.mode === 'takedown' ? Math.max(0, Math.ceil((TAKEDOWN_TIME_LIMIT_MS - s.raceElapsedMs) / 1000)) : null,
      teamScores: s.mode === 'team' ? s.teamScores : null,
      finishGraceSec: s.finishGraceTimer >= 0 ? Math.max(0, Math.ceil(s.finishGraceTimer)) : null,
      blizzardActive: s.blizzardActive,
      blizzardCountdownSec: Math.max(0, Math.ceil(s.blizzardCycleTimer)),
      windForce: s.blizzardActive ? Number((Math.sin(s.raceElapsedMs * 0.00055) * 145).toFixed(1)) : 0,
      pondCracked: s.pondCrackedTimer > 0,
      karts: s.karts.map((k) => ({
        id: k.id,
        name: k.name,
        isBot: k.isBot,
        spec: k.spec,
        team: k.team,
        trail: k.trail,
        color: k.color,
        x: Number(k.x.toFixed(1)),
        y: Number(k.y.toFixed(1)),
        z: Number(k.z.toFixed(1)),
        slope: Number(k.slope.toFixed(3)),
        bank: Number(k.bank.toFixed(3)),
        heading: Number(k.heading.toFixed(3)),
        angularVel: Number((k.angularVel || 0).toFixed(3)),
        vx: Number((k.vx || 0).toFixed(1)),
        vy: Number((k.vy || 0).toFixed(1)),
        vz: Number((k.vz || 0).toFixed(1)),
        vLat: Number((k.vLat || 0).toFixed(1)),
        speed: Math.round(k.speed),
        gear: k.gear || 1,
        rpm: k.rpm || 1400,
        suspZ: Number((k.suspZ || 0).toFixed(2)),
        pitch: Number((k.pitch || 0).toFixed(3)),
        roll: Number((k.roll || 0).toFixed(3)),
        steer: Number(k.steerVisual.toFixed(2)),
        driftAngle: Number(k.driftAngle.toFixed(3)),
        driftCharge: Number(Math.min(1, k.driftCharge / 0.9).toFixed(2)),
        driftTier: k.driftTier,
        nitro: Math.round(k.nitro),
        nitroActive: k.nitroActive,
        braking: Boolean(k.braking),
        slipstreaming: k.slipstreaming,
        wrongWay: k.wrongWay,
        eliminated: k.eliminated,
        hp: k.hp,
        maxHp: k.maxHp,
        weapon: k.weapon,
        ammo: k.ammo,
        empTargetId: k.empTargetId,
        incomingThreat: k.incomingThreat,
        lastInputSeq: k.lastInputSeq,
        boosted: k.boostTimer > 0 || k.yetiTimer > 0 || k.nitroActive,
        yetiActive: k.yetiTimer > 0,
        iceTires: k.iceTiresTimer > 0,
        shielded: k.shieldTimer > 0,
        respawning: k.respawnTimer > 0,
        respawnSec: Number(k.respawnTimer.toFixed(1)),
        killedBy: k.killedBy,
        lap: Math.min(s.totalLaps, Math.max(1, k.lap)),
        position: k.position,
        isLeader: k.position === 1 && k.lap >= 1,
        finished: k.finished,
        finishTimeMs: k.finishTimeMs,
        lastLapMs: k.lapBannerTimer > 0 ? k.lastLapMs : 0,
        isBestLap: k.lapBannerTimer > 0 ? k.isBestLap : false,
        bestLapMs: k.bestLapMs,
        kills: k.kills,
        deaths: k.deaths,
        streak: k.streak,
        damageDealt: Math.round(k.damageDealt),
        soundEvents: k.soundEvents,
      })),
      crates: room.requestedMode === 'time_trial' ? [] : s.crates.map((c) => ({
        id: c.id,
        x: c.x,
        y: c.y,
        z: c.z,
        active: c.active,
        golden: c.golden,
      })),
      projectiles: s.projectiles.map((p) => ({
        id: p.id,
        kind: p.kind,
        x: Number(p.x.toFixed(1)),
        y: Number(p.y.toFixed(1)),
        z: Number(p.z.toFixed(1)),
        heading: Number(p.heading.toFixed(3)),
        targetX: p.targetX,
        targetY: p.targetY,
        targetZ: p.targetZ,
      })),
      mines: s.mines.map((m) => ({
        id: m.id,
        x: Number(m.x.toFixed(1)),
        y: Number(m.y.toFixed(1)),
        z: Number(m.z.toFixed(1)),
        angle: Number(m.angle.toFixed(3)),
        bank: Number(m.bank.toFixed(3)),
        slope: Number(m.slope.toFixed(3)),
        armed: m.armTimer <= 0,
      })),
      explosions: s.explosions,
      hitEvents: s.hitEvents,
      kartEvents: s.kartEvents,
      chatEvents: s.chatEvents,
      killfeed: s.killfeed,
    };
  }

  sendToSocket(ws, obj) {
    if (ws && ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  broadcastRoomState(room) {
    const payload = this.buildPayload(room);
    const serialized = JSON.stringify(payload);
    for (const k of room.state.karts) {
      if (k.ws && k.ws.readyState === k.ws.OPEN) {
        k.ws.send(serialized);
      }
    }
    room.state.chatEvents = [];
  }
}
