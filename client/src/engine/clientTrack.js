// Lightweight Client Track Projection & Boundary Helper reconstructed from WebSocket initData.
// Keeps client-side 60/120+ FPS prediction aligned with server hills, banking, shortcuts, and guardrails.

import { resolveBarrierGlance } from './vehiclePhysics.js';

const SHORTCUT_HALF_WIDTH = 72;

export function createClientTrack(initData) {
  const rawPts = initData?.trackPoints || [];
  const trackLength = Math.max(100, initData?.trackLength || 15000);
  const roadHalfWidth = initData?.roadHalfWidth || 142;
  const wallHalfWidth = initData?.wallHalfWidth || 160;
  const wallClearance = initData?.wallClearance || 17;
  const jumpPads = [];

  const trackPoints = [];
  let accumS = 0;
  for (let i = 0; i < rawPts.length; i += 1) {
    const p = rawPts[i];
    const next = rawPts[(i + 1) % rawPts.length];
    const prev = rawPts[(i - 1 + rawPts.length) % rawPts.length];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.max(0.001, Math.hypot(dx, dy));
    const tx = dx / len;
    const ty = dy / len;
    const nx = typeof p.nx === 'number' ? p.nx : -ty;
    const ny = typeof p.ny === 'number' ? p.ny : tx;

    if (i > 0) {
      accumS += Math.hypot(p.x - rawPts[i - 1].x, p.y - rawPts[i - 1].y);
    }

    trackPoints.push({
      x: p.x,
      y: p.y,
      z: p.z || 0,
      s: typeof p.s === 'number' ? p.s : accumS,
      slope: p.slope || 0,
      bank: p.bank || 0,
      tx,
      ty,
      nx,
      ny,
      tangentAngle: Math.atan2(ty, tx),
      surface: p.surface || 'road',
      inTunnel: Boolean(p.inTunnel),
    });
  }

  const shortcutPoints = (initData?.shortcutPoints || []).map((sp, i, arr) => {
    const prev = arr[Math.max(0, i - 1)];
    const next = arr[Math.min(arr.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.max(0.001, Math.hypot(dx, dy));
    return {
      x: sp.x,
      y: sp.y,
      z: sp.z || 0,
      nx: typeof sp.nx === 'number' ? sp.nx : -dy / len,
      ny: typeof sp.ny === 'number' ? sp.ny : dx / len,
      slope: sp.slope || 0,
    };
  });

  function samplePointAtIdx(idx, alongFraction, lateral) {
    const n = trackPoints.length;
    if (n === 0) {
      return { groundZ: 0, slope: 0, bank: 0, surface: 'road', inTunnel: false, tx: 1, ty: 0, nx: 0, ny: 1, tangentAngle: 0 };
    }
    const i0 = ((idx % n) + n) % n;
    const i1 = (i0 + 1) % n;
    const t = Math.max(0, Math.min(1, alongFraction));
    const a = trackPoints[i0];
    const b = trackPoints[i1];
    const zBase = a.z + (b.z - a.z) * t;
    const slope = a.slope + (b.slope - a.slope) * t;
    const bank = a.bank + (b.bank - a.bank) * t;
    return {
      groundZ: zBase + lateral * Math.sin(bank),
      slope,
      bank,
      surface: a.surface,
      inTunnel: a.inTunnel || b.inTunnel,
      tx: a.tx,
      ty: a.ty,
      nx: a.nx,
      ny: a.ny,
      tangentAngle: a.tangentAngle,
    };
  }

  function projectToTrack(x, y, hintIdx = -1) {
    const n = trackPoints.length;
    if (n === 0) {
      return {
        segIdx: 0,
        s: 0,
        lateral: 0,
        groundZ: 0,
        slope: 0,
        bank: 0,
        surface: 'road',
        inTunnel: false,
        onShortcut: false,
        tx: 1,
        ty: 0,
        nx: 0,
        ny: 1,
        tangentAngle: 0,
      };
    }

    let bestIdx = 0;
    let bestDistSq = Infinity;
    if (hintIdx >= 0 && hintIdx < n) {
      for (let off = -12; off <= 12; off += 1) {
        const idx = (hintIdx + off + n) % n;
        const p = trackPoints[idx];
        const dSq = (x - p.x) ** 2 + (y - p.y) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }
    if (bestDistSq > 260 * 260 || hintIdx < 0) {
      bestDistSq = Infinity;
      for (let i = 0; i < n; i += 1) {
        const p = trackPoints[i];
        const dSq = (x - p.x) ** 2 + (y - p.y) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const p = trackPoints[bestIdx];
    const next = trackPoints[(bestIdx + 1) % n];
    const segLen = Math.max(1, Math.hypot(next.x - p.x, next.y - p.y));
    const dx = x - p.x;
    const dy = y - p.y;
    const along = dx * p.tx + dy * p.ty;
    const lateral = dx * p.nx + dy * p.ny;

    // Check shortcut proximity
    if (shortcutPoints.length >= 4) {
      let bestScIdx = -1;
      let bestScDistSq = Infinity;
      for (let i = 0; i < shortcutPoints.length; i += 1) {
        const sp = shortcutPoints[i];
        const dSq = (x - sp.x) ** 2 + (y - sp.y) ** 2;
        if (dSq < bestScDistSq) {
          bestScDistSq = dSq;
          bestScIdx = i;
        }
      }
      if (bestScIdx > 1 && bestScIdx < shortcutPoints.length - 1) {
        const sp = shortcutPoints[bestScIdx];
        const scLat = (x - sp.x) * sp.nx + (y - sp.y) * sp.ny;
        if (Math.abs(scLat) <= SHORTCUT_HALF_WIDTH + 34 && bestScDistSq < bestDistSq * 0.78) {
          return {
            segIdx: bestIdx,
            s: p.s,
            lateral: scLat,
            groundZ: sp.z,
            slope: sp.slope,
            bank: 0,
            surface: 'road',
            inTunnel: false,
            onShortcut: true,
            tx: p.tx,
            ty: p.ty,
            nx: sp.nx,
            ny: sp.ny,
            tangentAngle: p.tangentAngle,
          };
        }
      }
    }

    let segStartIdx = bestIdx;
    let tFrac = along / segLen;
    if (along < 0) {
      const prevIdx = (bestIdx - 1 + n) % n;
      const prevPt = trackPoints[prevIdx];
      const prevLen = Math.max(1, Math.hypot(p.x - prevPt.x, p.y - prevPt.y));
      segStartIdx = prevIdx;
      tFrac = 1 + along / prevLen;
    }

    const smooth = samplePointAtIdx(segStartIdx, tFrac, lateral);
    return {
      segIdx: bestIdx,
      s: ((p.s + along) % trackLength + trackLength) % trackLength,
      lateral,
      ...smooth,
      onShortcut: false,
    };
  }

  function resolveTrackBoundary(kart) {
    const proj = projectToTrack(kart.x, kart.y, kart.trackSegIdx ?? -1);
    kart.trackSegIdx = proj.segIdx;

    if (proj.onShortcut) {
      return { hit: false, cliffFall: Math.abs(proj.lateral) > SHORTCUT_HALF_WIDTH + 8, proj };
    }

    const res = resolveBarrierGlance(kart, proj, wallHalfWidth, wallClearance);
    return { hit: res.hit, impactSpeed: res.impactSpeed, cliffFall: false, proj };
  }

  return {
    trackLength,
    roadHalfWidth,
    jumpPads,
    projectToTrack,
    resolveTrackBoundary,
  };
}
