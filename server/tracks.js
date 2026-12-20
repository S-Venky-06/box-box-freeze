import { resolveBarrierGlance } from './vehiclePhysics.js';

export const KART_RADIUS = 28;
export const TOTAL_LAPS = 3;
export const ROAD_HALF_WIDTH = 142;
export const WALL_HALF_WIDTH = 160;
export const WALL_KART_CLEARANCE = 17;
export const SHORTCUT_HALF_WIDTH = 72;

export const KART_PALETTE = [
  '#2563eb', // Cobalt
  '#ef4444', // Crimson
  '#f97316', // Ember
  '#10b981', // Pine
  '#eab308', // Gold
  '#8b5cf6', // Violet
];

const ALPINE_CONTROL_POINTS = [
  { x: -1100, y: 1650, z: 18, bank: 0 },
  { x: 0, y: 1650, z: 18, bank: 0 },
  { x: 1150, y: 1650, z: 52, bank: 0.04 },
  { x: 2150, y: 1350, z: 145, bank: 0.11 },
  { x: 2450, y: 500, z: 245, bank: 0.06 },
  { x: 1950, y: -320, z: 118, bank: 0.08 },
  { x: 1200, y: -480, z: 62, bank: -0.09 },
  { x: 1580, y: -1280, z: 122, bank: 0.10 },
  { x: 880, y: -1880, z: 32, bank: 0.08 },
  { x: -120, y: -1750, z: 4, bank: 0 },
  { x: -1080, y: -1880, z: 4, bank: 0 },
  { x: -1950, y: -1400, z: 92, bank: 0.09 },
  { x: -2350, y: -480, z: 195, bank: 0.07 },
  { x: -1720, y: 160, z: 130, bank: -0.11 },
  { x: -2220, y: 920, z: 72, bank: 0.09 },
  { x: -1820, y: 1560, z: 24, bank: 0.07 },
];

const CAVERN_CONTROL_POINTS = [
  { x: -950, y: 1550, z: 24, bank: 0 },
  { x: 150, y: 1580, z: 16, bank: 0.03 },
  { x: 1280, y: 1500, z: 8, bank: 0.09 },
  { x: 2080, y: 820, z: 6, bank: 0.11 },
  { x: 1640, y: -40, z: 54, bank: -0.09 },
  { x: 2240, y: -920, z: 95, bank: 0.10 },
  { x: 1360, y: -1780, z: 36, bank: 0.09 },
  { x: 180, y: -1580, z: 6, bank: 0 },
  { x: -820, y: -1840, z: 6, bank: 0 },
  { x: -1980, y: -1360, z: 44, bank: 0.08 },
  { x: -2260, y: -320, z: 112, bank: 0.06 },
  { x: -1440, y: 420, z: 145, bank: -0.10 },
  { x: -1920, y: 1240, z: 68, bank: 0.08 },
];

const CALDERA_CONTROL_POINTS = [
  { x: -1020, y: 1620, z: 32, bank: 0 },
  { x: 80, y: 1640, z: 46, bank: 0.02 },
  { x: 1260, y: 1480, z: 135, bank: 0.08 },
  { x: 2380, y: 780, z: 265, bank: 0.11 }, // Caldera Rim Summit
  { x: 2060, y: -160, z: 195, bank: -0.08 },
  { x: 1180, y: -620, z: 88, bank: 0.09 },
  { x: 1740, y: -1480, z: 142, bank: 0.10 },
  { x: 760, y: -1960, z: 28, bank: 0.07 },
  { x: -280, y: -1720, z: 12, bank: 0 }, // Glacier Melt Basin
  { x: -1340, y: -1820, z: 18, bank: 0.05 },
  { x: -2260, y: -960, z: 118, bank: 0.09 },
  { x: -2140, y: 140, z: 210, bank: 0.06 },
  { x: -1580, y: 880, z: 105, bank: -0.10 },
  { x: -1860, y: 1520, z: 42, bank: 0.06 },
];

function catmullValue(a, b, c, d, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * b +
      (-a + c) * t +
      (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3)
  );
}

function catmullRom4D(p0, p1, p2, p3, t) {
  return {
    x: catmullValue(p0.x, p1.x, p2.x, p3.x, t),
    y: catmullValue(p0.y, p1.y, p2.y, p3.y, t),
    z: catmullValue(p0.z, p1.z, p2.z, p3.z, t),
    bank: catmullValue(p0.bank, p1.bank, p2.bank, p3.bank, t),
  };
}

function buildUniformTrack(controlPoints, config, sampleCount = 300) {
  const n = controlPoints.length;
  const dense = [];
  const subPerSeg = 40;

  for (let i = 0; i < n; i++) {
    const p0 = controlPoints[(i - 1 + n) % n];
    const p1 = controlPoints[i];
    const p2 = controlPoints[(i + 1) % n];
    const p3 = controlPoints[(i + 2) % n];
    for (let j = 0; j < subPerSeg; j++) {
      dense.push(catmullRom4D(p0, p1, p2, p3, j / subPerSeg));
    }
  }

  const cum = [0];
  let totalLen = 0;
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i % dense.length];
    totalLen += Math.hypot(b.x - a.x, b.y - a.y);
    cum.push(totalLen);
  }

  const points = [];
  let cursor = 0;
  for (let k = 0; k < sampleCount; k++) {
    const targetS = (k / sampleCount) * totalLen;
    while (cursor < dense.length - 1 && cum[cursor + 1] < targetS) {
      cursor++;
    }
    const s0 = cum[cursor];
    const s1 = cum[cursor + 1];
    const frac = s1 > s0 ? (targetS - s0) / (s1 - s0) : 0;
    const a = dense[cursor];
    const b = dense[(cursor + 1) % dense.length];
    points.push({
      idx: k,
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
      z: Math.max(4, a.z + (b.z - a.z) * frac),
      bank: a.bank + (b.bank - a.bank) * frac,
      s: targetS,
    });
  }

  const segArcStep = (2 * totalLen) / sampleCount;
  for (let k = 0; k < sampleCount; k++) {
    const prev = points[(k - 1 + sampleCount) % sampleCount];
    const next = points[(k + 1) % sampleCount];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const ratio = k / sampleCount;

    points[k].tx = tx;
    points[k].ty = ty;
    points[k].nx = -ty;
    points[k].ny = tx;
    points[k].angle = Math.atan2(ty, tx);
    points[k].slope = (next.z - prev.z) / Math.max(1, segArcStep);
    points[k].surface = config.iceRanges.some(([a, b]) => ratio >= a && ratio <= b) ? 'ice' : 'road';
    points[k].inTunnel = config.tunnelRanges.some(([a, b]) => ratio >= a && ratio <= b);
  }

  return { points, totalLen };
}

function buildShortcutSpline(points, totalLen, entryRatio, exitRatio, midOffset = { x: 165, y: 145, z: 22 }) {
  const entryS = totalLen * entryRatio;
  const exitS = totalLen * exitRatio;
  const startPt = points[Math.floor(entryRatio * points.length) % points.length];
  const endPt = points[Math.floor(exitRatio * points.length) % points.length];
  const midPt = {
    x: (startPt.x + endPt.x) * 0.5 + midOffset.x,
    y: (startPt.y + endPt.y) * 0.5 + midOffset.y,
    z: Math.max(8, (startPt.z + endPt.z) * 0.5 + midOffset.z),
  };
  const prePt = { x: startPt.x - startPt.tx * 220, y: startPt.y - startPt.ty * 220, z: Math.max(4, startPt.z - 14) };
  const postPt = { x: endPt.x + endPt.tx * 220, y: endPt.y + endPt.ty * 220, z: endPt.z + 14 };

  const raw = [];
  for (let i = 0; i < 22; i += 1) {
    raw.push(catmullRom4D({ ...prePt, bank: 0 }, { ...startPt, bank: 0 }, { ...midPt, bank: 0 }, { ...endPt, bank: 0 }, i / 22));
  }
  for (let i = 0; i <= 22; i += 1) {
    raw.push(catmullRom4D({ ...startPt, bank: 0 }, { ...midPt, bank: 0 }, { ...endPt, bank: 0 }, { ...postPt, bank: 0 }, i / 22));
  }

  const shortcutPoints = [];
  for (let k = 0; k < raw.length; k += 1) {
    const prev = raw[Math.max(0, k - 1)];
    const next = raw[Math.min(raw.length - 1, k + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const stepLen = Math.hypot(dx, dy) || 1;
    const tx = dx / stepLen;
    const ty = dy / stepLen;
    const u = k / (raw.length - 1);
    shortcutPoints.push({
      idx: k,
      x: raw[k].x,
      y: raw[k].y,
      z: Math.max(4, raw[k].z),
      bank: 0,
      tx,
      ty,
      nx: -ty,
      ny: tx,
      angle: Math.atan2(ty, tx),
      slope: (next.z - prev.z) / Math.max(1, stepLen * (k === 0 || k === raw.length - 1 ? 1 : 2)),
      mappedS: entryS + u * (exitS - entryS),
    });
  }
  return { shortcutPoints, entryRatio, exitRatio };
}

function createTrackInstance(def) {
  const { points: trackPoints, totalLen: trackLength } = buildUniformTrack(def.controlPoints, def, 300);
  const { shortcutPoints, entryRatio, exitRatio } = buildShortcutSpline(
    trackPoints,
    trackLength,
    def.shortcut.entryRatio,
    def.shortcut.exitRatio,
    def.shortcut.midOffset
  );

  function wrapS(s) {
    let r = s % trackLength;
    if (r < 0) r += trackLength;
    return r;
  }

  function sampleTrackAtS(s, lateral = 0) {
    const ws = wrapS(s);
    const floatIdx = (ws / trackLength) * trackPoints.length;
    const i0 = Math.floor(floatIdx) % trackPoints.length;
    const i1 = (i0 + 1) % trackPoints.length;
    const frac = floatIdx - Math.floor(floatIdx);
    const p0 = trackPoints[i0];
    const p1 = trackPoints[i1];

    const cx = p0.x + (p1.x - p0.x) * frac;
    const cy = p0.y + (p1.y - p0.y) * frac;
    const cz = p0.z + (p1.z - p0.z) * frac;
    const bank = p0.bank + (p1.bank - p0.bank) * frac;
    const slope = p0.slope + (p1.slope - p0.slope) * frac;
    const nx = p0.nx + (p1.nx - p0.nx) * frac;
    const ny = p0.ny + (p1.ny - p0.ny) * frac;
    const nLen = Math.hypot(nx, ny) || 1;
    const groundZ = cz + lateral * Math.sin(bank);

    return {
      x: cx + (nx / nLen) * lateral,
      y: cy + (ny / nLen) * lateral,
      z: cz,
      groundZ,
      bank,
      slope,
      tangentAngle: Math.atan2(
        p0.ty + (p1.ty - p0.ty) * frac,
        p0.tx + (p1.tx - p0.tx) * frac
      ),
      segIdx: i0,
      surface: p0.surface,
      inTunnel: p0.inTunnel,
    };
  }

  function projectToTrack(x, y, hintIdx = -1) {
    const n = trackPoints.length;
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIdx >= 0 && hintIdx < n) {
      for (let offset = -24; offset <= 24; offset++) {
        const idx = (hintIdx + offset + n) % n;
        const p = trackPoints[idx];
        const dSq = (x - p.x) * (x - p.x) + (y - p.y) * (y - p.y);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    if (hintIdx < 0 || bestDistSq > 420 * 420) {
      bestDistSq = Infinity;
      for (let idx = 0; idx < n; idx++) {
        const p = trackPoints[idx];
        const dSq = (x - p.x) * (x - p.x) + (y - p.y) * (y - p.y);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    const p = trackPoints[bestIdx];
    const dx = x - p.x;
    const dy = y - p.y;
    const along = dx * p.tx + dy * p.ty;
    const lateral = dx * p.nx + dy * p.ny;
    const s = wrapS(p.s + along);
    const smooth = sampleTrackAtS(s, lateral);
    const ratio = s / trackLength;

    if (ratio >= entryRatio - 0.02 && ratio <= exitRatio + 0.02) {
      let bestScIdx = -1;
      let bestScDistSq = Infinity;
      for (let i = 0; i < shortcutPoints.length; i += 1) {
        const sp = shortcutPoints[i];
        const dSq = (x - sp.x) * (x - sp.x) + (y - sp.y) * (y - sp.y);
        if (dSq < bestScDistSq) {
          bestScDistSq = dSq;
          bestScIdx = i;
        }
      }
      if (bestScIdx >= 0) {
        const sp = shortcutPoints[bestScIdx];
        const scLat = (x - sp.x) * sp.nx + (y - sp.y) * sp.ny;
        const inWindow =
          Math.abs(scLat) <= SHORTCUT_HALF_WIDTH + 34 &&
          bestScIdx > 2 &&
          bestScIdx < shortcutPoints.length - 2;
        if (inWindow && bestScDistSq < bestDistSq * 0.78) {
          return {
            segIdx: bestIdx,
            s: sp.mappedS,
            progressRatio: sp.mappedS / trackLength,
            lateral: scLat,
            tx: sp.tx,
            ty: sp.ty,
            nx: sp.nx,
            ny: sp.ny,
            tangentAngle: sp.angle,
            z: sp.z,
            groundZ: sp.z,
            bank: 0,
            slope: sp.slope,
            surface: 'road',
            inTunnel: false,
            onShortcut: true,
          };
        }
      }
    }

    return {
      segIdx: bestIdx,
      s,
      progressRatio: ratio,
      lateral,
      tx: p.tx,
      ty: p.ty,
      nx: p.nx,
      ny: p.ny,
      tangentAngle: smooth.tangentAngle,
      z: smooth.z,
      groundZ: smooth.groundZ,
      bank: smooth.bank,
      slope: smooth.slope,
      surface: smooth.surface,
      inTunnel: smooth.inTunnel,
      onShortcut: false,
    };
  }

  function resolveTrackBoundary(kart) {
    const proj = projectToTrack(kart.x, kart.y, kart.trackSegIdx ?? -1);
    kart.trackSegIdx = proj.segIdx;

    if (proj.onShortcut) {
      if (Math.abs(proj.lateral) > SHORTCUT_HALF_WIDTH + 8) {
        return { hit: true, cliffFall: true, proj };
      }
      return { hit: false, cliffFall: false, proj };
    }

    const res = resolveBarrierGlance(kart, proj, WALL_HALF_WIDTH, WALL_KART_CLEARANCE);
    return { hit: res.hit, impactSpeed: res.impactSpeed, cliffFall: false, proj };
  }

  function pointHitsTrackWall(x, y, radius = 0) {
    const proj = projectToTrack(x, y, -1);
    return Math.abs(proj.lateral) > WALL_HALF_WIDTH - radius;
  }

  const jumpPads = [];

  const startGrid = [
    sampleTrackAtS(trackLength - 110, -56),
    sampleTrackAtS(trackLength - 165, 56),
    sampleTrackAtS(trackLength - 230, -56),
    sampleTrackAtS(trackLength - 285, 56),
    sampleTrackAtS(trackLength - 350, -56),
    sampleTrackAtS(trackLength - 405, 56),
  ];

  const crateSpawns = [];
  def.crateRatios.forEach((ratio, gIdx) => {
    [-68, 0, 68].forEach((lat, lIdx) => {
      const pt = sampleTrackAtS(trackLength * ratio, lat);
      crateSpawns.push({
        id: `${def.id}-gate-${gIdx}-${lIdx}`,
        x: pt.x,
        y: pt.y,
        z: pt.groundZ,
        goldenOnly: false,
      });
    });
  });

  def.goldenRatios.forEach((ratio, idx) => {
    const pt = sampleTrackAtS(trackLength * ratio, idx % 2 === 0 ? -48 : 48);
    crateSpawns.push({
      id: `${def.id}-golden-${idx}`,
      x: pt.x,
      y: pt.y,
      z: pt.groundZ,
      goldenOnly: true,
    });
  });

  return {
    id: def.id,
    name: def.name,
    subtitle: def.subtitle,
    theme: def.theme,
    hazardKind: def.hazardKind,
    shortcutEntryRatio: entryRatio,
    shortcutExitRatio: exitRatio,
    trackPoints,
    trackLength,
    shortcutPoints,
    jumpPads,
    startGrid,
    crateSpawns,
    wrapS,
    sampleTrackAtS,
    projectToTrack,
    resolveTrackBoundary,
    pointHitsTrackWall,
  };
}

const TRACK_DEFS = [
  {
    id: 'alpine_pass',
    name: 'Alpine Pass',
    subtitle: 'Frozen Lake • Snow-Shed Gallery • Cliff Shortcut',
    theme: 'alpine',
    hazardKind: 'AVALANCHE',
    controlPoints: ALPINE_CONTROL_POINTS,
    iceRanges: [[0.45, 0.62]],
    tunnelRanges: [[0.72, 0.8]],
    shortcut: { entryRatio: 0.61, exitRatio: 0.72, midOffset: { x: 165, y: 145, z: 22 } },
    jumpRatios: [],
    crateRatios: [0.09, 0.28, 0.43, 0.67, 0.88],
    goldenRatios: [0.51, 0.57],
  },
  {
    id: 'alpine_reverse',
    name: 'Alpine Reverse',
    subtitle: 'Inverted Elevation • Canyon Plunge • Summit Climb',
    theme: 'alpine_dusk',
    hazardKind: 'AVALANCHE',
    controlPoints: [...ALPINE_CONTROL_POINTS].reverse().map((p) => ({ ...p, bank: -p.bank })),
    iceRanges: [[0.38, 0.55]],
    tunnelRanges: [[0.2, 0.28]],
    shortcut: { entryRatio: 0.28, exitRatio: 0.39, midOffset: { x: 165, y: 145, z: 22 } },
    jumpRatios: [],
    crateRatios: [0.1, 0.33, 0.57, 0.72, 0.91],
    goldenRatios: [0.43, 0.49],
  },
  {
    id: 'midnight_cavern',
    name: 'Midnight Ice Cave',
    subtitle: 'Bioluminescent Cavern • Black-Ice Mirror • Falling Icicles',
    theme: 'cavern',
    hazardKind: 'ICICLE_DROP',
    controlPoints: CAVERN_CONTROL_POINTS,
    iceRanges: [[0.18, 0.34], [0.48, 0.66]],
    tunnelRanges: [[0.36, 0.62], [0.74, 0.88]],
    shortcut: { entryRatio: 0.66, exitRatio: 0.78, midOffset: { x: 210, y: 130, z: 18 } },
    jumpRatios: [],
    crateRatios: [0.08, 0.26, 0.46, 0.69, 0.9],
    goldenRatios: [0.24, 0.56],
  },
  {
    id: 'caldera_glacier',
    name: 'Caldera & Glacier',
    subtitle: 'Obsidian Climb • Molten Updrafts • Magma Bomb Hazards',
    theme: 'caldera',
    hazardKind: 'MAGMA_BOMB',
    controlPoints: CALDERA_CONTROL_POINTS,
    iceRanges: [[0.52, 0.7]],
    tunnelRanges: [[0.76, 0.83]],
    shortcut: { entryRatio: 0.14, exitRatio: 0.27, midOffset: { x: -160, y: -140, z: 32 } },
    jumpRatios: [],
    crateRatios: [0.1, 0.34, 0.5, 0.72, 0.91],
    goldenRatios: [0.58, 0.64],
  },
];

const TRACK_CACHE = new Map();
for (const def of TRACK_DEFS) {
  TRACK_CACHE.set(def.id, createTrackInstance(def));
}

export const TRACK_CATALOG = TRACK_DEFS.map((d) => {
  const inst = TRACK_CACHE.get(d.id);
  const minZ = Math.min(...inst.trackPoints.map((p) => p.z));
  const maxZ = Math.max(...inst.trackPoints.map((p) => p.z));
  return {
    id: d.id,
    name: d.name,
    subtitle: d.subtitle,
    theme: d.theme,
    hazardKind: d.hazardKind,
    lengthKm: Number((inst.trackLength / 1000).toFixed(1)),
    climbMeters: Math.round(maxZ - minZ),
  };
});

export function getTrack(trackId = 'alpine_pass') {
  const key = String(trackId || 'alpine_pass').toLowerCase();
  return TRACK_CACHE.get(key) || TRACK_CACHE.get('alpine_pass');
}
