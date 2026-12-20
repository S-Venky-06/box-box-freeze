// Synthesized Web Audio Motorsport Garage Soundtrack, UI Clicks & Race Audio Engine

const BASE_BPM = 114;
const FAST_BPM = 128;
const stepSecForBpm = (bpm) => 60 / bpm / 4;

const CHORD_BARS = [
  {
    root: 73.42, // D2 (Dm9)
    pad: [146.83, 220.0, 261.63, 329.63],
    arp: [293.66, null, 349.23, 440.0, null, 523.25, 440.0, null, 329.63, null, 349.23, null, 440.0, null, 392.0, 349.23],
  },
  {
    root: 58.27, // Bb1 (Bbmaj7)
    pad: [116.54, 174.61, 220.0, 293.66],
    arp: [233.08, null, 293.66, 349.23, null, 440.0, 349.23, null, 293.66, null, 349.23, null, 440.0, null, 523.25, 440.0],
  },
  {
    root: 65.41, // C2 (Csus2 / C6)
    pad: [130.81, 196.0, 293.66, 392.0],
    arp: [261.63, null, 329.63, 392.0, null, 440.0, 392.0, null, 329.63, null, 293.66, null, 392.0, null, 523.25, 440.0],
  },
  {
    root: 55.0, // A1 (Am7 turnaround)
    altBassStep12: 61.74, // B1 leading tone
    pad: [110.0, 164.81, 261.63, 329.63],
    arp: [220.0, null, 261.63, 329.63, null, 392.0, 329.63, null, 293.66, null, 261.63, null, 329.63, null, 392.0, 440.0],
  },
];

class SoundFXEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.masterVol = 0.9;
    this.musicVol = 0.85;
    this.sfxVol = 0.9;
    this.engineOsc = null;
    this.engineGain = null;

    // Noise & music bus
    this.noiseBuffer = null;
    this.musicBus = null;
    this.musicFilter = null;
    this.musicEchoDelay = null;
    this.musicEchoSend = null;
    this.musicWanted = false;
    this.musicMode = 'lobby'; // lobby | race
    this.musicIntense = false;
    this.musicSchedulerId = 0;
    this.nextStepTime = 0;
    this.stepIndex = 0;
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    const snap = this.getStatus();
    for (const fn of this.listeners) fn(snap);
  }

  getStatus() {
    return {
      muted: this.muted,
      musicWanted: this.musicWanted,
      unlocked: Boolean(this.ctx && this.ctx.state === 'running'),
      musicPlaying: Boolean(!this.muted && this.musicWanted && this.ctx && this.ctx.state === 'running'),
    };
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
      this.setupMusicBus();
    }
    if (!this.engineOsc && this.ctx) {
      this.setupEngineLoop();
    }
    return this.ctx;
  }

  createNoiseBuffer() {
    const ctx = this.ctx;
    if (!ctx || this.noiseBuffer) return;
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  setupMusicBus() {
    const ctx = this.ctx;
    if (!ctx || this.musicBus) return;

    const bus = ctx.createGain();
    bus.gain.value = 0;

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = 5400;

    bus.connect(masterFilter);
    masterFilter.connect(ctx.destination);

    // Dotted-8th studio echo bus for melodic motifs
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = stepSecForBpm(BASE_BPM) * 3;
    const fbFilter = ctx.createBiquadFilter();
    fbFilter.type = 'lowpass';
    fbFilter.frequency.value = 1750;
    const fbGain = ctx.createGain();
    fbGain.gain.value = 0.28;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.34;

    delay.connect(fbFilter);
    fbFilter.connect(fbGain);
    fbGain.connect(delay);
    fbFilter.connect(wetGain);
    wetGain.connect(bus);

    this.musicBus = bus;
    this.musicFilter = masterFilter;
    this.musicEchoDelay = delay;
    this.musicEchoSend = delay;
  }

  unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          this.syncMusicBus();
          this.notify();
        })
        .catch(() => {});
    } else {
      this.syncMusicBus();
      this.notify();
    }
    return ctx.state === 'running';
  }

  setMuted(val) {
    this.muted = Boolean(val);
    if (!this.muted) {
      this.unlock();
    }
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(val ? 0 : 0.02, this.ctx.currentTime, 0.05);
    }
    this.syncMusicBus();
    this.notify();
  }

  setVolumes({ masterVol, musicVol, sfxVol } = {}) {
    if (masterVol !== undefined) this.masterVol = Math.max(0, Math.min(1, Number(masterVol)));
    if (musicVol !== undefined) this.musicVol = Math.max(0, Math.min(1, Number(musicVol)));
    if (sfxVol !== undefined) this.sfxVol = Math.max(0, Math.min(1, Number(sfxVol)));
    this.syncMusicBus();
    this.notify();
  }

  getSfxMultiplier() {
    return this.masterVol * this.sfxVol;
  }

  syncMusicBus() {
    if (!this.ctx || !this.musicBus) return;
    const baseGain = (this.musicMode === 'race' ? 0.21 : 0.44) * this.masterVol * this.musicVol;
    const target = !this.muted && this.musicWanted ? baseGain : 0;
    this.musicBus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    if (this.musicFilter) {
      this.musicFilter.frequency.setTargetAtTime(this.musicIntense ? 6800 : 5400, this.ctx.currentTime, 0.12);
    }

    if (!this.muted && this.musicWanted && this.ctx.state === 'running' && !this.musicSchedulerId) {
      this.startSchedulerLoop();
    } else if ((!this.musicWanted || this.muted) && this.musicSchedulerId) {
      clearInterval(this.musicSchedulerId);
      this.musicSchedulerId = 0;
    }
  }

  setMusicIntensity({ finalLap = false, blizzard = false } = {}) {
    const nextIntense = Boolean(finalLap || blizzard);
    if (nextIntense === this.musicIntense) return;
    this.musicIntense = nextIntense;
    if (this.ctx && this.musicEchoDelay) {
      const bpm = nextIntense ? FAST_BPM : BASE_BPM;
      this.musicEchoDelay.delayTime.setTargetAtTime(stepSecForBpm(bpm) * 3, this.ctx.currentTime, 0.15);
    }
    this.syncMusicBus();
  }

  startLobbyMusic(mode = 'lobby') {
    this.musicMode = mode;
    this.musicIntense = false;
    this.musicWanted = true;
    this.ensureContext();
    this.syncMusicBus();
    this.notify();
  }

  stopLobbyMusic() {
    this.musicWanted = false;
    this.musicIntense = false;
    if (this.musicSchedulerId) {
      clearInterval(this.musicSchedulerId);
      this.musicSchedulerId = 0;
    }
    if (this.ctx && this.musicBus) {
      this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
    this.notify();
  }

  startSchedulerLoop() {
    if (!this.ctx || this.musicSchedulerId) return;
    this.nextStepTime = this.ctx.currentTime + 0.04;
    this.stepIndex = 0;
    const scheduleAhead = () => {
      if (!this.ctx || this.ctx.state !== 'running' || !this.musicWanted || this.muted) return;
      const horizon = this.ctx.currentTime + 0.18;
      const stepSec = stepSecForBpm(this.musicIntense ? FAST_BPM : BASE_BPM);
      while (this.nextStepTime < horizon) {
        this.scheduleMusicStep(this.stepIndex, this.nextStepTime, stepSec);
        this.nextStepTime += stepSec;
        this.stepIndex = (this.stepIndex + 1) % 64;
      }
    };
    scheduleAhead();
    this.musicSchedulerId = setInterval(scheduleAhead, 55);
  }

  scheduleMusicStep(globalStep, time, stepSec = stepSecForBpm(BASE_BPM)) {
    if (!this.ctx || !this.musicBus) return;
    const barIdx = Math.floor(globalStep / 16);
    const step = globalStep % 16;
    const chord = CHORD_BARS[barIdx];

    // 1. Warm harmonic pad on downbeat of each bar
    if (step === 0) {
      for (const freq of chord.pad) {
        this.triggerPadVoice(freq, time, stepSec * 15.5, 0.026);
      }
    }

    // 2. Breakbeat garage kick
    const kickSteps = barIdx % 2 === 1 ? [0, 3, 6, 10, 14] : [0, 6, 10];
    if (kickSteps.includes(step)) {
      this.triggerKick(time, step === 14 ? 0.24 : 0.34);
    }

    // 3. Crisp rim/snare backbeat
    if (step === 4 || step === 12) {
      this.triggerSnare(time);
    }

    // 4. Crisp offbeat, closed, & intense final-lap/blizzard hi-hats
    if (step % 2 === 0 || step === 7 || step === 15 || (this.musicIntense && step % 2 === 1)) {
      const open = step === 14;
      const accent = step % 4 === 2 ? 0.052 : step % 2 === 1 ? 0.022 : 0.028;
      this.triggerHat(time, open ? 0.075 : 0.028, accent);
    }

    // 5. Analog Reese/saw bassline (driving 8ths + pickup)
    if (step % 2 === 0 || step === 15) {
      const freq = barIdx === 3 && step >= 12 && chord.altBassStep12 ? chord.altBassStep12 : chord.root;
      const boostOct = step === 15 ? freq * 2 : freq;
      this.triggerBassPluck(boostOct, time, step % 4 === 0 ? 0.16 : 0.12, stepSec);
    }

    // 6. Dorian synth/guitar motif sent into dotted-8th delay
    const arpFreq = chord.arp[step];
    if (arpFreq) {
      this.triggerArpPluck(arpFreq, time);
    }
  }

  triggerKick(time, vol = 0.34) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(126, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.19);
  }

  triggerSnare(time) {
    const ctx = this.ctx;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1950, time);
      bp.Q.value = 1.3;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.11, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.095);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.musicBus);
      src.start(time);
      src.stop(time + 0.1);
    }

    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(210, time);
    body.frequency.exponentialRampToValueAtTime(120, time + 0.06);
    bGain.gain.setValueAtTime(0.09, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.075);
    body.connect(bGain);
    bGain.connect(this.musicBus);
    body.start(time);
    body.stop(time + 0.08);
  }

  triggerHat(time, dur, vol) {
    const ctx = this.ctx;
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7800, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.musicBus);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  triggerBassPluck(freq, time, vol, stepSec = stepSecForBpm(BASE_BPM)) {
    const ctx = this.ctx;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'triangle';
    oscA.frequency.setValueAtTime(freq, time);
    oscB.frequency.setValueAtTime(freq * 1.003, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1080, time);
    filter.frequency.exponentialRampToValueAtTime(220, time + 0.14);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + stepSec * 1.6);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);

    oscA.start(time);
    oscB.start(time);
    oscA.stop(time + stepSec * 1.65);
    oscB.stop(time + stepSec * 1.65);
  }

  triggerPadVoice(freq, time, dur, vol) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(680, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0008, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.32);
    gain.gain.setValueAtTime(vol, time + dur - 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  triggerArpPluck(freq, time) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, time);
    lp.frequency.exponentialRampToValueAtTime(680, time + 0.16);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.068, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.21);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.musicBus);
    if (this.musicEchoSend) {
      gain.connect(this.musicEchoSend);
    }

    osc.start(time);
    osc.stop(time + 0.22);
  }

  // Tactile mechanical button & switch SFX
  playUiClick(kind = 'click') {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    if (kind === 'ignite') {
      // Heavy toggle latch + starter spool chime
      this.playNoiseTick(now, 2400, 0.024, 0.08);
      this.playTone(210, 460, 0.13, 'sawtooth', 0.065);
      this.playTone(440, 659.25, 0.16, 'triangle', 0.08);
      return;
    }

    if (kind === 'spec') {
      // Solid metal chassis pin lock
      this.playNoiseTick(now, 2800, 0.018, 0.075);
      this.playTone(250, 115, 0.055, 'sawtooth', 0.055);
      this.playTone(1160, 880, 0.022, 'triangle', 0.045);
      return;
    }

    if (kind === 'chip') {
      // Clean paint-booth / switch ratchet detent
      this.playNoiseTick(now, 3600, 0.012, 0.06);
      this.playTone(540, 920, 0.024, 'triangle', 0.06);
      return;
    }

    // Default machined steel UI button click
    this.playNoiseTick(now, 3200, 0.015, 0.065);
    this.playTone(720, 340, 0.028, 'triangle', 0.055);
  }

  playNoiseTick(time, centerHz, dur, vol) {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(centerHz, time);
    bp.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  setupEngineLoop() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const oscOver = ctx.createOscillator();
    const overGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.value = 58;
    oscOver.type = 'triangle';
    oscOver.frequency.value = 116;
    overGain.gain.value = 0.42;

    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 1.6;
    gain.gain.value = 0;

    osc.connect(filter);
    oscOver.connect(overGain);
    overGain.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    oscOver.start();

    this.engineOsc = osc;
    this.engineOscOver = oscOver;
    this.engineFilter = filter;
    this.engineGain = gain;

    if (this.noiseBuffer) {
      const skidSrc = ctx.createBufferSource();
      skidSrc.buffer = this.noiseBuffer;
      skidSrc.loop = true;
      const skidBp = ctx.createBiquadFilter();
      skidBp.type = 'bandpass';
      skidBp.frequency.value = 1280;
      skidBp.Q.value = 2.4;
      const skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidBp);
      skidBp.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSrc.start();
      this.skidFilter = skidBp;
      this.skidGain = skidGain;
    }
  }

  updateEngineRpm(rpm = 1400, gear = 1, throttling = false, vLatMag = 0, active = false) {
    if (!this.ctx || !this.engineOsc || this.muted) {
      if (this.skidGain && this.ctx) {
        this.skidGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.skidGain) this.skidGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const rpmNorm = Math.max(0, Math.min(1, (rpm - 1100) / 7300));
    const rpmHz = 48 + rpmNorm * 132 + Math.min(6, Math.max(0, gear)) * 3.5;
    this.engineOsc.frequency.setTargetAtTime(rpmHz, now, 0.032);
    if (this.engineOscOver) {
      this.engineOscOver.frequency.setTargetAtTime(rpmHz * 2.01, now, 0.032);
    }
    if (this.engineFilter) {
      const cutHz = (throttling ? 680 : 380) + rpmNorm * (throttling ? 1680 : 720);
      this.engineFilter.frequency.setTargetAtTime(cutHz, now, 0.04);
    }
    const sfxMul = this.getSfxMultiplier();
    const loadVol = throttling ? 1.15 : 0.72;
    const engineVol = (0.015 + rpmNorm * 0.034) * loadVol * sfxMul;
    this.engineGain.gain.setTargetAtTime(engineVol, now, 0.045);

    if (this.skidGain) {
      const slipNorm = Math.max(0, Math.min(1, (vLatMag - 115) / 260));
      const skidVol = slipNorm * 0.052 * sfxMul;
      this.skidGain.gain.setTargetAtTime(skidVol, now, 0.04);
      if (this.skidFilter) {
        this.skidFilter.frequency.setTargetAtTime(980 + slipNorm * 820, now, 0.05);
      }
    }
  }

  updateEngine(speedRatio = 0, active = false) {
    const s = Math.min(1.35, Math.abs(speedRatio));
    const gearFloat = Math.min(5.99, s * 4.8);
    const gear = Math.floor(gearFloat) + 1;
    const gearFrac = gearFloat - Math.floor(gearFloat);
    const syntheticRpm = 1400 + gear * 450 + gearFrac * 5200;
    this.updateEngineRpm(syntheticRpm, gear, s > 0.1, 0, active);
  }

  playTone(freq, endFreq, duration, type = 'sine', volume = 0.1) {
    if (!this.ctx || this.muted) return;
    const scaledVol = Math.max(0.001, volume * this.getSfxMultiplier());
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + duration);
    gain.gain.setValueAtTime(scaledVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playEvents(events = []) {
    for (const ev of events) {
      if (ev === 'pickup') this.playTone(540, 990, 0.14, 'triangle', 0.11);
      else if (ev === 'snowball') this.playTone(320, 140, 0.11, 'triangle', 0.1);
      else if (ev === 'icicle') this.playTone(960, 520, 0.18, 'sine', 0.1);
      else if (ev === 'lob') this.playTone(210, 490, 0.22, 'sawtooth', 0.1);
      else if (ev === 'shards') this.playTone(720, 220, 0.14, 'square', 0.08);
      else if (ev === 'yeti') this.playTone(170, 560, 0.32, 'sawtooth', 0.12);
      else if (ev === 'mine') this.playTone(440, 260, 0.12, 'sine', 0.09);
      else if (ev === 'jump') this.playTone(260, 760, 0.22, 'triangle', 0.11);
      else if (ev === 'airtime') this.playTone(620, 940, 0.16, 'triangle', 0.1);
      else if (ev === 'boost' || ev === 'nitro') this.playTone(380, 840, 0.2, 'sawtooth', 0.09);
      else if (ev === 'near_miss') this.playTone(540, 960, 0.11, 'triangle', 0.085);
      else if (ev === 'slam') {
        if (this.ctx) this.playNoiseTick(this.ctx.currentTime, 1100, 0.055, 0.11);
        this.playTone(165, 52, 0.14, 'sawtooth', 0.13);
      } else if (ev === 'shield') {
        this.playTone(460, 1020, 0.2, 'triangle', 0.11);
      } else if (ev === 'shatter') {
        if (this.ctx) this.playNoiseTick(this.ctx.currentTime, 4200, 0.08, 0.14);
        this.playTone(1240, 290, 0.22, 'sawtooth', 0.12);
      } else if (ev === 'threat_beep') this.playTone(840, 620, 0.08, 'square', 0.055);
      else if (ev === 'hit') this.playTone(185, 65, 0.16, 'sawtooth', 0.13);
      else if (ev === 'hit_confirm') this.playTone(900, 1220, 0.06, 'triangle', 0.08);
      else if (ev === 'drift_ready') this.playTone(640, 920, 0.08, 'sine', 0.07);
      else if (ev === 'countdown_beep') this.playTone(440, 440, 0.14, 'square', 0.08);
      else if (ev === 'go_horn') {
        this.playTone(660, 880, 0.22, 'triangle', 0.12);
        setTimeout(() => this.playTone(880, 1175, 0.28, 'triangle', 0.12), 110);
      } else if (ev === 'lap_complete') {
        this.playTone(587, 880, 0.15, 'triangle', 0.1);
        setTimeout(() => this.playTone(880, 1175, 0.22, 'triangle', 0.1), 110);
      } else if (ev === 'leader_takedown') {
        this.playTone(587, 880, 0.12, 'triangle', 0.13);
        setTimeout(() => this.playTone(880, 1318, 0.26, 'triangle', 0.13), 90);
      } else if (ev === 'takedown' || ev === 'ko') {
        this.playTone(523, 784, 0.12, 'triangle', 0.12);
        setTimeout(() => this.playTone(784, 1046, 0.24, 'triangle', 0.13), 95);
      }
    }
  }
}

export const soundFX = new SoundFXEngine();
