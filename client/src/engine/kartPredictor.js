import { createClientTrack } from './clientTrack.js';
import { clamp, normalizeAngle, stepKartPhysicsCore } from './vehiclePhysics.js';

function createFlatFallbackTrack() {
  return {
    jumpPads: [],
    projectToTrack: () => ({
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
    }),
    resolveTrackBoundary(k) {
      return { hit: false, cliffFall: false, proj: this.projectToTrack(k.x, k.y) };
    },
  };
}

export class KartPredictor {
  constructor() {
    this.track = createFlatFallbackTrack();
    this.pendingInputs = [];
    this.history = [];
    this.latestSeq = 0;
    this.lastServerTick = -1;
    this.lastAckSeq = -1;
    this.pred = null;
    this.errX = 0;
    this.errY = 0;
    this.errZ = 0;
    this.errH = 0;
  }

  setTrack(initData) {
    if (initData?.trackPoints?.length >= 3) {
      this.track = createClientTrack(initData);
    }
    this.reset();
  }

  reset() {
    this.pendingInputs = [];
    this.history = [];
    this.pred = null;
    this.lastServerTick = -1;
    this.lastAckSeq = -1;
    this.errX = 0;
    this.errY = 0;
    this.errZ = 0;
    this.errH = 0;
  }

  pushInput(seq, input) {
    this.latestSeq = Math.max(this.latestSeq, seq);
    this.pendingInputs.push({
      seq,
      atMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      input: { ...input },
    });
    if (this.pendingInputs.length > 240) {
      this.pendingInputs.shift();
    }
  }

  createStateFromServer(k) {
    const vx = typeof k.vx === 'number' ? k.vx : Math.cos(k.heading || 0) * (k.speed || 0);
    const vy = typeof k.vy === 'number' ? k.vy : Math.sin(k.heading || 0) * (k.speed || 0);
    return {
      id: k.id,
      spec: k.spec || 'interceptor',
      perk: k.perk || '',
      isBot: Boolean(k.isBot),
      x: k.x,
      y: k.y,
      z: k.z || 0,
      vx,
      vy,
      vz: k.vz || 0,
      vLat: k.vLat || 0,
      speed: k.speed || 0,
      heading: k.heading || 0,
      angularVel: k.angularVel || 0,
      steerAngle: k.steer || 0,
      steerVisual: k.steer || 0,
      driftAngle: k.driftAngle || 0,
      driftCharge: k.driftCharge || 0,
      driftTier: k.driftTier || 0,
      gear: k.gear || 1,
      rpm: k.rpm || 1400,
      shiftTimer: 0,
      gearCooldown: 0,
      suspZ: k.suspZ || 0,
      suspVz: 0,
      pitch: k.pitch || 0,
      roll: k.roll || 0,
      nitro: k.nitro ?? 40,
      nitroActive: Boolean(k.nitroActive),
      boostTimer: k.boosted && !k.nitroActive && !k.yetiActive ? 0.5 : 0,
      yetiTimer: k.yetiActive ? 1.0 : 0,
      iceTiresTimer: k.iceTires ? 0.5 : 0,
      spinTimer: 0,
      slipstreaming: Boolean(k.slipstreaming),
      airTime: 0,
      trackSegIdx: -1,
      soundEvents: [],
    };
  }

  syncAuthoritativeState(serverKart, tickSeq) {
    this.pred = this.createStateFromServer(serverKart);
    this.lastServerTick = tickSeq ?? this.lastServerTick;
    this.errX = 0;
    this.errY = 0;
    this.errZ = 0;
    this.errH = 0;
    this.history = [];
  }

  replayUnackedFromServer(serverKart, envState, ackSeq, fallbackInput) {
    const sim = this.createStateFromServer(serverKart);
    const trackEnv = {
      speedBias: 1.0,
      blizzardActive: Boolean(envState?.blizzardActive),
      pondCracked: Boolean(envState?.pondCracked),
      windForce: envState?.windForce || 0,
    };

    const unacked = this.pendingInputs;
    const DT = 1 / 30;
    const maxReplay = Math.min(unacked.length, 15);
    for (let i = 0; i < maxReplay; i += 1) {
      const inp = unacked[i].input || fallbackInput;
      sim.boostTimer = Math.max(0, (sim.boostTimer || 0) - DT);
      sim.yetiTimer = Math.max(0, (sim.yetiTimer || 0) - DT);
      sim.iceTiresTimer = Math.max(0, (sim.iceTiresTimer || 0) - DT);
      stepKartPhysicsCore(sim, inp, this.track, trackEnv, DT * 0.5);
      stepKartPhysicsCore(sim, inp, this.track, trackEnv, DT * 0.5);
    }
    return sim;
  }

  getDisplayTelemetry() {
    if (!this.pred) return null;
    const spd = Math.hypot(this.pred.vx || 0, this.pred.vy || 0) * Math.sign(this.pred.speed >= -20 ? 1 : -1);
    return {
      speed: Math.round(spd),
      gear: this.pred.gear ?? 1,
      rpm: this.pred.rpm ?? 1400,
      nitro: Math.round(this.pred.nitro ?? 0),
      vLat: this.pred.vLat || 0,
      driftTier: this.pred.driftTier || 0,
      driftCharge: clamp((this.pred.driftCharge || 0) / 0.9, 0, 1),
    };
  }

  updateFrame(serverKart, envState, liveInput, dtFrame) {
    if (!serverKart || serverKart.respawning || serverKart.eliminated) {
      this.pred = null;
      this.history = [];
      this.errX = 0;
      this.errY = 0;
      this.errZ = 0;
      this.errH = 0;
      return serverKart;
    }

    const phase = envState?.phase || 'racing';
    const tickSeq = envState?.tickSeq ?? 0;

    if (phase !== 'racing') {
      this.syncAuthoritativeState(serverKart, tickSeq);
      return serverKart;
    }

    const ackSeq = serverKart.lastInputSeq || 0;
    while (this.pendingInputs.length > 0 && this.pendingInputs[0].seq <= ackSeq) {
      this.pendingInputs.shift();
    }

    if (!this.pred) {
      this.syncAuthoritativeState(serverKart, tickSeq);
    }

    const inp = {
      throttle: Boolean(liveInput?.throttle),
      brake: Boolean(liveInput?.brake),
      steer:
        typeof liveInput?.steer === 'number'
          ? clamp(liveInput.steer, -1, 1)
          : (liveInput?.right ? 1 : 0) - (liveInput?.left ? 1 : 0),
      drift: Boolean(liveInput?.drift),
      nitro: Boolean(liveInput?.nitro),
      fire: Boolean(liveInput?.fire),
    };

    // Reconcile once per newly arrived server tick via unacked-input replay (stable at any RTT)
    if (tickSeq > this.lastServerTick) {
      this.lastServerTick = tickSeq;
      this.lastAckSeq = ackSeq;

      // Sync server-authoritative combat & resource state onto local predictor
      this.pred.spec = serverKart.spec || this.pred.spec;
      this.pred.slipstreaming = Boolean(serverKart.slipstreaming);
      if (serverKart.yetiActive) this.pred.yetiTimer = Math.max(this.pred.yetiTimer || 0, 0.5);
      else this.pred.yetiTimer = 0;
      if (serverKart.iceTires) this.pred.iceTiresTimer = Math.max(this.pred.iceTiresTimer || 0, 0.3);
      else this.pred.iceTiresTimer = 0;
      if (serverKart.boosted && !serverKart.nitroActive && !serverKart.yetiActive) {
        this.pred.boostTimer = Math.max(this.pred.boostTimer || 0, 0.3);
      } else if (!serverKart.boosted) {
        this.pred.boostTimer = 0;
      }
      if (typeof serverKart.nitro === 'number') {
        if (serverKart.nitro > (this.pred.nitro || 0) + 4 || Math.abs(serverKart.nitro - (this.pred.nitro || 0)) > 18) {
          this.pred.nitro = serverKart.nitro;
        }
      }

      const sim = this.replayUnackedFromServer(serverKart, envState, ackSeq, inp);
      const dx = sim.x - this.pred.x;
      const dy = sim.y - this.pred.y;
      const dz = sim.z - this.pred.z;
      const dh = normalizeAngle(sim.heading - this.pred.heading);
      const dvx = sim.vx - this.pred.vx;
      const dvy = sim.vy - this.pred.vy;
      const distErr = Math.hypot(dx, dy);

      if (distErr > 420) {
        this.pred = sim;
        this.errX = 0;
        this.errY = 0;
        this.errZ = 0;
        this.errH = 0;
      } else if (distErr >= 18 || Math.abs(dz) >= 12 || Math.abs(dh) >= 0.08) {
        const blend = distErr > 120 ? 0.55 : 0.28;
        this.pred.x += dx * blend;
        this.pred.y += dy * blend;
        this.pred.z += dz * blend;
        this.pred.vx += dvx * blend;
        this.pred.vy += dvy * blend;
        this.pred.heading = normalizeAngle(this.pred.heading + dh * blend);

        // Cancel visible step by feeding opposite delta into exponential error smoother
        this.errX -= dx * blend;
        this.errY -= dy * blend;
        this.errZ -= dz * blend;
        this.errH = normalizeAngle(this.errH - dh * blend);
      }
    }

    const safeDt = clamp(dtFrame || 1 / 60, 0.001, 0.05);
    const subCount = safeDt > 0.011 ? Math.ceil(safeDt / (1 / 120)) : 1;
    const subDt = safeDt / subCount;
    for (let sIdx = 0; sIdx < subCount; sIdx += 1) {
      this.pred.boostTimer = Math.max(0, (this.pred.boostTimer || 0) - subDt);
      this.pred.yetiTimer = Math.max(0, (this.pred.yetiTimer || 0) - subDt);
      this.pred.iceTiresTimer = Math.max(0, (this.pred.iceTiresTimer || 0) - subDt);
      const res = stepKartPhysicsCore(
        this.pred,
        inp,
        this.track,
        {
          speedBias: 1.0,
          blizzardActive: Boolean(envState?.blizzardActive),
          pondCracked: Boolean(envState?.pondCracked),
          windForce: envState?.windForce || 0,
        },
        subDt
      );
      if (res.cliffFall) break;
    }

    this.history.push({
      seq: this.latestSeq,
      x: this.pred.x,
      y: this.pred.y,
      z: this.pred.z,
      vx: this.pred.vx,
      vy: this.pred.vy,
      heading: this.pred.heading,
    });
    if (this.history.length > 240) {
      this.history.shift();
    }

    const decay = Math.exp(-13.5 * safeDt);
    this.errX *= decay;
    this.errY *= decay;
    this.errZ *= decay;
    this.errH *= decay;

    return {
      ...serverKart,
      ...this.pred,
      x: this.pred.x + this.errX,
      y: this.pred.y + this.errY,
      z: this.pred.z + this.errZ,
      heading: normalizeAngle(this.pred.heading + this.errH),
      slope: serverKart.slope ?? this.pred.slope ?? 0,
      bank: serverKart.bank ?? this.pred.bank ?? 0,
      steer: this.pred.steerVisual,
    };
  }

  // Backward-compatible signature for unit tests / lightweight callers
  reconcile(serverKart, liveInput, dtFrame = 1 / 60, envState = null) {
    return this.updateFrame(
      serverKart,
      envState || { phase: 'racing', tickSeq: (this.lastServerTick || 0) + 1 },
      liveInput,
      dtFrame
    );
  }
}
