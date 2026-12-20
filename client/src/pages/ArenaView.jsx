import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useGameSocket } from '../hooks/useGameSocket.js';
import { ArenaRenderer3D, PodiumScene3D } from '../engine/arenaRenderer3D.js';
import { soundFX } from '../engine/soundFX.js';
import { WeaponIcon } from '../components/WeaponIcon.jsx';
import { DEFAULT_SETTINGS, formatKeyCode, loadSettings, saveSettings } from '../utils/settings.js';

const QUICK_CHAT_OPTIONS = [
  { code: 1, label: 'Nice Pass!' },
  { code: 2, label: 'Watch the Ice!' },
  { code: 3, label: 'Box, Box!' },
  { code: 4, label: 'GG!' },
];

const KEY_ACTION_LABELS = [
  ['throttle', 'Throttle'],
  ['brake', 'Brake / Reverse'],
  ['left', 'Steer Left'],
  ['right', 'Steer Right'],
  ['drift', 'Drift (Nitro Charge)'],
  ['nitro', 'Activate Nitrous'],
  ['fire', 'Fire Pursuit Tech'],
  ['drop', 'Discard Weapon'],
];

function readGamepadInput() {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
  const pads = navigator.getGamepads();
  let gp = null;
  for (let i = 0; i < pads.length; i += 1) {
    if (pads[i] && pads[i].connected) {
      gp = pads[i];
      break;
    }
  }
  if (!gp) return null;
  const rawSteer = gp.axes?.[0] || 0;
  const steerStick = Math.abs(rawSteer) < 0.16 ? 0 : rawSteer;
  const dpadLeft = Boolean(gp.buttons?.[14]?.pressed);
  const dpadRight = Boolean(gp.buttons?.[15]?.pressed);
  const steer = dpadLeft ? -1 : dpadRight ? 1 : Math.max(-1, Math.min(1, steerStick));
  const throttle = (gp.buttons?.[7]?.value || 0) > 0.2 || Boolean(gp.buttons?.[0]?.pressed);
  const brake = (gp.buttons?.[6]?.value || 0) > 0.2 || Boolean(gp.buttons?.[1]?.pressed);
  const drift = Boolean(gp.buttons?.[5]?.pressed) || Boolean(gp.buttons?.[4]?.pressed);
  const nitro = Boolean(gp.buttons?.[3]?.pressed);
  const fire = Boolean(gp.buttons?.[2]?.pressed);
  return {
    active: throttle || brake || Math.abs(steer) > 0.16 || drift || nitro || fire,
    throttle,
    brake,
    steer,
    drift,
    nitro,
    fire,
  };
}

const WEAPON_LABELS = {
  SNOWBALL: 'Cryo Cannon',
  ICICLE: 'Cryo-EMP Lock',
  AVALANCHE: 'Avalanche Strike',
  SHARDS: 'Frost Jammer',
  YETI_PLOW: 'Yeti Turbo Ram',
  ICE_MINE: 'Ice Spike Strip',
  SHIELD: 'Cryo-Flare Shield',
  CRYO_SHATTER: 'Cryo-Shatter 2X',
  PURSUIT_SLAM: 'Pursuit Slam',
  ELIMINATED: 'Knockout Cut',
};

function ordinal(n) {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n || 1}TH`;
}

function formatRaceClock(ms) {
  const safe = Math.max(0, ms || 0);
  const totalSec = safe / 1000;
  const m = Math.floor(totalSec / 60);
  const rem = (totalSec % 60).toFixed(1).padStart(4, '0');
  return `${m}:${rem}`;
}

function buildMinimapCache(initData, w, h) {
  const pts = initData?.trackPoints || [];
  if (pts.length < 3) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const pad = 16;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
  const offX = (w - spanX * scale) * 0.5 - minX * scale;
  const offY = (h - spanY * scale) * 0.5 - minY * scale;

  const toMap = (vx, vy) => ({
    mx: vx * scale + offX,
    my: vy * scale + offY,
  });

  const bg = document.createElement('canvas');
  bg.width = w;
  bg.height = h;
  const ctx = bg.getContext('2d');

  // Circuit outline
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(148, 210, 255, 0.34)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  pts.forEach((p, idx) => {
    const mp = toMap(p.x, p.y);
    if (idx === 0) ctx.moveTo(mp.mx, mp.my);
    else ctx.lineTo(mp.mx, mp.my);
  });
  ctx.closePath();
  ctx.stroke();

  // Frozen Lake highlight segments
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  let drawingIce = false;
  for (const p of pts) {
    if (p.surface === 'ice') {
      const mp = toMap(p.x, p.y);
      if (!drawingIce) {
        ctx.moveTo(mp.mx, mp.my);
        drawingIce = true;
      } else {
        ctx.lineTo(mp.mx, mp.my);
      }
    } else {
      drawingIce = false;
    }
  }
  ctx.stroke();

  // Snow-Shed Tunnel highlight segments
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  let drawingTunnel = false;
  for (const p of pts) {
    if (p.inTunnel) {
      const mp = toMap(p.x, p.y);
      if (!drawingTunnel) {
        ctx.moveTo(mp.mx, mp.my);
        drawingTunnel = true;
      } else {
        ctx.lineTo(mp.mx, mp.my);
      }
    } else {
      drawingTunnel = false;
    }
  }
  ctx.stroke();

  // Start/Finish marker
  const startP = toMap(pts[0].x, pts[0].y);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(startP.mx - 4, startP.my - 4, 8, 8);

  return { bg, toMap };
}

function drawCircuitMinimap(canvas, cache, state, myId) {
  if (!canvas || !cache || !state) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(cache.bg, 0, 0);

  const { toMap } = cache;

  for (const c of state.crates || []) {
    if (!c.active) continue;
    const cp = toMap(c.x, c.y);
    ctx.fillStyle = c.golden ? '#facc15' : 'rgba(239, 68, 68, 0.75)';
    ctx.fillRect(cp.mx - 1.8, cp.my - 1.8, 3.6, 3.6);
  }

  for (const k of state.karts || []) {
    if (k.respawning) continue;
    const kp = toMap(k.x, k.y);
    if (k.isLeader) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(kp.mx, kp.my, 6.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (k.id === myId) {
      ctx.save();
      ctx.translate(kp.mx, kp.my);
      ctx.rotate(k.heading);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-4.5, -4);
      ctx.lineTo(-2.5, 0);
      ctx.lineTo(-4.5, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = k.color || '#fb923c';
      ctx.beginPath();
      ctx.arc(kp.mx, kp.my, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function ArenaView() {
  const { code } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const roomCode = useMemo(() => (code || 'BRAWL').toUpperCase(), [code]);
  const playerName = searchParams.get('name') || 'Racer';
  const playerColor = searchParams.get('color') || '';
  const playerSpec = searchParams.get('spec') || 'interceptor';
  const roomMode = searchParams.get('mode') || '';
  const roomTrack = searchParams.get('track') || '';
  const roomPerk = searchParams.get('perk') || '';
  const roomTrail = searchParams.get('trail') || 'standard';
  const roomDifficulty = searchParams.get('difficulty') || 'normal';

  const stageRef = useRef(null);
  const minimapRef = useRef(null);
  const minimapCacheRef = useRef(null);
  const rendererRef = useRef(null);
  const finishPodiumRef = useRef(null);
  const initDataRef = useRef(null);
  const tachArcRef = useRef(null);
  const tachSpeedRef = useRef(null);
  const tachGearRef = useRef(null);
  const keysRef = useRef({
    throttle: false,
    brake: false,
    left: false,
    right: false,
    drift: false,
    nitro: false,
    fire: false,
  });
  const inputNetRef = useRef({
    lastSentAt: 0,
    prevKey: '',
    prevSteer: 0,
  });
  const prevDriftTierRef = useRef(0);
  const prevThreatRef = useRef(null);
  const seenEventIdsRef = useRef(new Set());

  const [settings, setSettings] = useState(() => loadSettings());
  const settingsRef = useRef(settings);
  const [listeningKey, setListeningKey] = useState(null);
  const [muted, setMuted] = useState(() => soundFX.muted);
  const [showHelp, setShowHelp] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [hitmarker, setHitmarker] = useState(null);
  const [callouts, setCallouts] = useState([]);
  const [chatFeed, setChatFeed] = useState([]);
  const [spectateId, setSpectateId] = useState(null);
  const spectateIdRef = useRef(null);
  const [showFinishModal, setShowFinishModal] = useState(false);

  const {
    connected,
    initData,
    arenaState,
    latestStateRef,
    packetQueueRef,
    predictorRef,
    sendKartInput,
    dropWeapon,
    sendQuickChat,
    restartMatch,
  } = useGameSocket(roomCode, playerName, playerColor, playerSpec, {
    mode: roomMode,
    track: roomTrack,
    perk: roomPerk,
    trail: roomTrail,
    difficulty: roomDifficulty,
  });

  useEffect(() => {
    settingsRef.current = settings;
    soundFX.setVolumes({
      masterVol: settings.masterVol,
      musicVol: settings.musicVol,
      sfxVol: settings.sfxVol,
    });
    if (rendererRef.current) {
      rendererRef.current.setGraphicsQuality(settings.graphics);
    }
  }, [settings]);

  useEffect(() => {
    initDataRef.current = initData;
    if (rendererRef.current && initData) {
      rendererRef.current.initData = initData;
    }
  }, [initData]);

  const initSceneKey = initData
    ? `${initData.playerId || ''}:${initData.trackId || ''}:${initData.trackPoints?.length || 0}`
    : '';

  // Initialize Three.js 3D Circuit Renderer & Offscreen Minimap Cache (without tearing down on async ghost_data)
  useEffect(() => {
    const bootData = initDataRef.current;
    if (!initSceneKey || !bootData || !stageRef.current) return undefined;
    minimapCacheRef.current = buildMinimapCache(bootData, 150, 150);
    const renderer = new ArenaRenderer3D(stageRef.current, bootData, {
      graphics: settingsRef.current.graphics,
    });
    rendererRef.current = renderer;

    const onResize = () => renderer.resize();
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let prevLoopMs = performance.now();
    let lastGamepadMs = 0;
    let cachedGp = null;
    let lastAudioRpmMs = 0;
    let lastTachMs = 0;
    let lastTachKmh = -1;
    let lastTachGear = '';

    const loop = (now) => {
      const frameDt = Math.max(0.001, Math.min(0.05, (now - prevLoopMs) / 1000));
      prevLoopMs = now;

      if (now - lastGamepadMs >= 32) {
        lastGamepadMs = now;
        cachedGp = readGamepadInput();
      }
      const k = keysRef.current;
      const gp = cachedGp;
      const kbSteer = (k.right ? 1 : 0) - (k.left ? 1 : 0);
      const localInput = {
        throttle: Boolean(k.throttle || gp?.throttle),
        brake: Boolean(k.brake || gp?.brake),
        steer: Math.abs(gp?.steer || 0) > 0.16 ? gp.steer : kbSteer,
        drift: Boolean(k.drift || gp?.drift),
        nitro: Boolean(k.nitro || gp?.nitro),
        fire: Boolean(k.fire || gp?.fire),
      };

      // Fixed 30Hz input cadence (+ debounced discrete button edge transitions <= 45Hz)
      const btnKey = `${+localInput.throttle}${+localInput.brake}${+localInput.drift}${+localInput.nitro}${+localInput.fire}`;
      const buttonsChanged = btnKey !== inputNetRef.current.prevKey;
      const steerChanged = Math.abs(localInput.steer - inputNetRef.current.prevSteer) > 0.08;
      const elapsedSend = now - inputNetRef.current.lastSentAt;

      if (elapsedSend >= 33.33 || (buttonsChanged && elapsedSend >= 22) || (steerChanged && elapsedSend >= 33.33)) {
        inputNetRef.current.lastSentAt = now;
        inputNetRef.current.prevKey = btnKey;
        inputNetRef.current.prevSteer = localInput.steer;
        sendKartInput(localInput);
      }

      if (latestStateRef.current || packetQueueRef.current.length > 0) {
        renderer.syncAndRender(
          packetQueueRef.current,
          latestStateRef.current,
          initDataRef.current?.playerId,
          now,
          localInput,
          {
            predictor: predictorRef.current,
            latestState: latestStateRef.current,
            spectateId: spectateIdRef.current,
          }
        );
      }

      // Throttled live HUD tachometer DOM writes & 25Hz WebAudio RPM automation
      const latestSt = latestStateRef.current;
      const liveTel = predictorRef.current?.getDisplayTelemetry();
      const fallbackKart = latestSt?.karts?.find((kt) => kt.id === initDataRef.current?.playerId);
      const activeRace = latestSt?.phase === 'racing' && !fallbackKart?.respawning && !fallbackKart?.eliminated;
      if (liveTel && activeRace) {
        if (now - lastTachMs >= 45) {
          lastTachMs = now;
          const liveKmh = Math.abs(Math.round(liveTel.speed * 0.293));
          const liveGearLabel = liveTel.gear === 0 || liveTel.speed < -20 ? 'R' : `G${liveTel.gear || 1}`;
          if (liveKmh !== lastTachKmh) {
            lastTachKmh = liveKmh;
            if (tachSpeedRef.current) tachSpeedRef.current.textContent = String(liveKmh);
            if (tachArcRef.current) {
              const fill = Math.max(0, Math.min(1, liveKmh / 340)) * 144.5;
              tachArcRef.current.setAttribute('stroke-dasharray', `${fill.toFixed(1)} 144.5`);
            }
          }
          if (liveGearLabel !== lastTachGear) {
            lastTachGear = liveGearLabel;
            if (tachGearRef.current) tachGearRef.current.textContent = liveGearLabel;
          }
        }
        if (now - lastAudioRpmMs >= 40) {
          lastAudioRpmMs = now;
          soundFX.updateEngineRpm?.(
            liveTel.rpm,
            liveTel.gear,
            localInput.throttle,
            Math.abs(liveTel.vLat || 0),
            activeRace,
            frameDt
          );
        }
      } else if (fallbackKart && now - lastAudioRpmMs >= 40) {
        lastAudioRpmMs = now;
        soundFX.updateEngineRpm?.(
          fallbackKart.rpm || 1400,
          fallbackKart.gear || 1,
          false,
          0,
          Boolean(latestSt?.phase === 'racing' && !fallbackKart.respawning),
          frameDt
        );
      }

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      soundFX.stopLobbyMusic();
      soundFX.updateEngine(0, false);
      renderer.dispose();
      rendererRef.current = null;
      minimapCacheRef.current = null;
    };
  }, [initSceneKey, latestStateRef, packetQueueRef, predictorRef, sendKartInput]);

  useEffect(() => {
    if (arenaState && initData) {
      drawCircuitMinimap(
        minimapRef.current,
        minimapCacheRef.current,
        arenaState,
        spectateId || initData.playerId
      );
    }
  }, [arenaState, initData, spectateId]);

  // Delay finish podium modal ~2.1s so the slow-motion orbit replay is visible
  useEffect(() => {
    if (arenaState?.phase === 'finished') {
      const t = setTimeout(() => setShowFinishModal(true), 2100);
      return () => clearTimeout(t);
    }
    setShowFinishModal(false);
    setSpectateId(null);
    return undefined;
  }, [arenaState?.phase]);

  // Audio, Drift Ready, Airtime & Takedown Callouts
  useEffect(() => {
    if (!arenaState || !initData) return;
    const myId = initData.playerId;
    const me = arenaState.karts?.find((k) => k.id === myId);
    if (arenaState.phase === 'racing') {
      if (!soundFX.musicWanted) soundFX.startLobbyMusic('race');
      soundFX.setMusicIntensity({
        finalLap: (me?.lap || 1) >= (arenaState.totalLaps || 3),
        blizzard: Boolean(arenaState.blizzardActive),
      });
    } else if (arenaState.phase === 'finished') {
      soundFX.stopLobbyMusic();
    }
    if (me) {
      if (me.soundEvents?.length) {
        soundFX.playEvents(me.soundEvents);
      }
      if (me.driftTier > prevDriftTierRef.current) {
        soundFX.playEvents(['drift_ready']);
      }
      prevDriftTierRef.current = me.driftTier || 0;
      if (me.incomingThreat && me.incomingThreat !== prevThreatRef.current) {
        soundFX.playEvents(['threat_beep']);
      }
      prevThreatRef.current = me.incomingThreat || null;
    }

    const myHits = (arenaState.hitEvents || []).filter(
      (ev) => ev.attackerId === myId && !seenEventIdsRef.current.has(ev.id)
    );
    const myKartEvents = (arenaState.kartEvents || []).filter(
      (ev) => ev.kartId === myId && !seenEventIdsRef.current.has(ev.id)
    );
    const incomingChats = (arenaState.chatEvents || []).filter(
      (ev) => !seenEventIdsRef.current.has(`chat-${ev.id}`)
    );

    if (incomingChats.length > 0) {
      const now = Date.now();
      for (const ce of incomingChats) {
        seenEventIdsRef.current.add(`chat-${ce.id}`);
      }
      setChatFeed((prev) => [
        ...prev.slice(-3),
        ...incomingChats.map((ce) => ({ ...ce, expiresAt: now + 3800 })),
      ]);
    }

    if (myHits.length > 0 || myKartEvents.length > 0) {
      const now = Date.now();
      let anyKo = false;
      const newCallouts = [];
      for (const h of myHits) {
        seenEventIdsRef.current.add(h.id);
        if (h.ko) anyKo = true;
        newCallouts.push({
          id: h.id,
          expiresAt: now + 1050,
          text: h.isLeaderBounty
            ? `LEADER TAKEDOWN! (+100% NITRO)`
            : h.ko
              ? `TAKEDOWN! ${h.victimName} (+60% NITRO)`
              : `+${h.amount} DMG`,
          ko: h.ko,
        });
      }
      for (const ke of myKartEvents) {
        seenEventIdsRef.current.add(ke.id);
        newCallouts.push({
          id: ke.id,
          expiresAt: now + 1050,
          text: ke.text,
          ko: ke.kind === 'eliminated',
        });
      }
      if (seenEventIdsRef.current.size > 160) seenEventIdsRef.current.clear();

      if (myHits.length > 0) {
        setHitmarker({ id: now, ko: anyKo });
      }
      setCallouts((prev) => [...prev.slice(-2), ...newCallouts]);
    }
  }, [arenaState, initData]);

  useEffect(() => {
    if (chatFeed.length === 0) return undefined;
    const nextDelay = Math.max(80, Math.min(...chatFeed.map((c) => c.expiresAt - Date.now())));
    const t = setTimeout(() => {
      const now = Date.now();
      setChatFeed((prev) => prev.filter((c) => c.expiresAt > now));
    }, nextDelay);
    return () => clearTimeout(t);
  }, [chatFeed]);

  // Independent timers so high-rate arenaState ticks never cancel hitmarker / callout cleanup
  useEffect(() => {
    if (!hitmarker) return undefined;
    const t = setTimeout(() => setHitmarker(null), 220);
    return () => clearTimeout(t);
  }, [hitmarker]);

  useEffect(() => {
    if (callouts.length === 0) return undefined;
    const nextDelay = Math.max(40, Math.min(...callouts.map((c) => c.expiresAt - Date.now())));
    const t = setTimeout(() => {
      const now = Date.now();
      setCallouts((prev) => prev.filter((c) => c.expiresAt > now));
    }, nextDelay);
    return () => clearTimeout(t);
  }, [callouts]);

  const emitKeys = useCallback(() => {
    const k = keysRef.current;
    const steer = (k.right ? 1 : 0) - (k.left ? 1 : 0);
    const payload = {
      throttle: k.throttle,
      brake: k.brake,
      steer,
      drift: k.drift,
      nitro: k.nitro,
      fire: k.fire,
    };
    inputNetRef.current.lastSentAt = performance.now();
    inputNetRef.current.prevKey = `${+payload.throttle}${+payload.brake}${+payload.drift}${+payload.nitro}${+payload.fire}`;
    inputNetRef.current.prevSteer = steer;
    sendKartInput(payload);
  }, [sendKartInput]);

  const resetAllKeys = useCallback(() => {
    keysRef.current = {
      throttle: false,
      brake: false,
      left: false,
      right: false,
      drift: false,
      nitro: false,
      fire: false,
    };
    setShowScoreboard(false);
    emitKeys();
  }, [emitKeys]);

  useEffect(() => {
    const matchKey = (eCode, action) => {
      const bound = settingsRef.current.keys[action];
      if (eCode === bound) return true;
      if (action === 'throttle' && bound === 'KeyW' && eCode === 'ArrowUp') return true;
      if (action === 'brake' && bound === 'KeyS' && eCode === 'ArrowDown') return true;
      if (action === 'left' && bound === 'KeyA' && eCode === 'ArrowLeft') return true;
      if (action === 'right' && bound === 'KeyD' && eCode === 'ArrowRight') return true;
      if (action === 'drift' && bound === 'ShiftLeft' && eCode === 'ShiftRight') return true;
      if (action === 'nitro' && bound === 'KeyE' && eCode === 'KeyF') return true;
      if (action === 'fire' && bound === 'Space' && eCode === 'Enter') return true;
      return false;
    };

    const onKeyDown = (e) => {
      if (listeningKey) {
        e.preventDefault();
        if (e.code !== 'Escape') {
          setSettings((prev) => {
            const next = saveSettings({
              ...prev,
              keys: { ...prev.keys, [listeningKey]: e.code },
            });
            return next;
          });
        }
        setListeningKey(null);
        return;
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) {
        e.preventDefault();
      }
      soundFX.unlock();

      if (e.code === 'Escape') {
        if (!e.repeat) setShowHelp((v) => !v);
        return;
      }
      if (e.code === 'Tab') {
        setShowScoreboard(true);
        return;
      }
      if (e.repeat) return;

      if (!showHelp) {
        if (e.code === 'Digit1' || e.code === 'Numpad1') { sendQuickChat(1); return; }
        if (e.code === 'Digit2' || e.code === 'Numpad2') { sendQuickChat(2); return; }
        if (e.code === 'Digit3' || e.code === 'Numpad3') { sendQuickChat(3); return; }
        if (e.code === 'Digit4' || e.code === 'Numpad4') { sendQuickChat(4); return; }
      }

      if (matchKey(e.code, 'throttle')) keysRef.current.throttle = true;
      if (matchKey(e.code, 'brake')) keysRef.current.brake = true;
      if (matchKey(e.code, 'left')) keysRef.current.left = true;
      if (matchKey(e.code, 'right')) keysRef.current.right = true;
      if (matchKey(e.code, 'drift')) keysRef.current.drift = true;
      if (matchKey(e.code, 'nitro')) keysRef.current.nitro = true;
      if (matchKey(e.code, 'fire')) keysRef.current.fire = true;
      if (matchKey(e.code, 'drop')) {
        dropWeapon();
        return;
      }
      emitKeys();
    };

    const onKeyUp = (e) => {
      if (e.code === 'Tab') {
        setShowScoreboard(false);
        return;
      }
      if (matchKey(e.code, 'throttle')) keysRef.current.throttle = false;
      if (matchKey(e.code, 'brake')) keysRef.current.brake = false;
      if (matchKey(e.code, 'left')) keysRef.current.left = false;
      if (matchKey(e.code, 'right')) keysRef.current.right = false;
      if (matchKey(e.code, 'drift')) keysRef.current.drift = false;
      if (matchKey(e.code, 'nitro')) keysRef.current.nitro = false;
      if (matchKey(e.code, 'fire')) keysRef.current.fire = false;
      emitKeys();
    };

    const onVisibility = () => {
      if (document.hidden) resetAllKeys();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', resetAllKeys);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', resetAllKeys);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [emitKeys, resetAllKeys, dropWeapon, sendQuickChat, listeningKey, showHelp]);

  const setTouchKey = (key, val) => {
    soundFX.unlock();
    keysRef.current[key] = val;
    emitKeys();
  };

  const myKart = arenaState?.karts?.find((k) => k.id === initData?.playerId);
  const standings = useMemo(
    () => [...(arenaState?.karts || [])].sort((a, b) => a.position - b.position),
    [arenaState?.karts]
  );

  const activeMode = arenaState?.activeMode || arenaState?.mode || 'pursuit';
  const canSpectate = Boolean(arenaState?.phase === 'racing' && (myKart?.finished || myKart?.eliminated));
  const spectateTargets = useMemo(() => {
    const live = standings.filter((k) => !k.eliminated && !k.finished && k.id !== myKart?.id);
    return live.length ? live : standings.filter((k) => k.id !== myKart?.id);
  }, [standings, myKart?.id]);
  const effectiveSpectateId = canSpectate
    ? spectateTargets.some((k) => k.id === spectateId)
      ? spectateId
      : spectateTargets[0]?.id || null
    : null;
  spectateIdRef.current = effectiveSpectateId;
  const spectatedKart = effectiveSpectateId
    ? standings.find((k) => k.id === effectiveSpectateId)
    : null;

  const podiumTop3 = useMemo(() => standings.slice(0, 3), [standings]);

  useEffect(() => {
    if (!showFinishModal || !finishPodiumRef.current || podiumTop3.length === 0) return undefined;
    const scene = new PodiumScene3D(finishPodiumRef.current, podiumTop3);
    return () => scene.dispose();
  }, [showFinishModal, podiumTop3.length]);

  function cycleSpectate(dir) {
    if (!spectateTargets.length) return;
    const curIdx = Math.max(0, spectateTargets.findIndex((k) => k.id === effectiveSpectateId));
    const nextIdx = (curIdx + dir + spectateTargets.length) % spectateTargets.length;
    setSpectateId(spectateTargets[nextIdx].id);
  }

  // Calibrated KM/H (~248 KM/H cruise, ~285 downhill, ~330 Nitrous)
  const rawSpeed = myKart?.speed || 0;
  const kmh = Math.abs(Math.round(rawSpeed * 0.293));
  const gear = rawSpeed < -20 ? 'R' : Math.min(6, Math.max(1, Math.ceil((kmh / 330) * 6)));
  const maxHp = myKart?.maxHp || 100;
  const hpPct = Math.max(0, Math.min(100, Math.round(((myKart?.hp ?? maxHp) / maxHp) * 100)));
  const nitroPct = Math.max(0, Math.min(100, myKart?.nitro ?? 0));

  // SVG Arc Math (180-deg semi-circle gauge, radius 46, length ~144.5)
  const speedArcLen = 144.5;
  const speedFill = clamp01(kmh / 340) * speedArcLen;
  const nitroArcLen = 113.1;
  const nitroFill = (nitroPct / 100) * nitroArcLen;

  function handleCopyRoom() {
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopiedRoom(true);
    setTimeout(() => setCopiedRoom(false), 1200);
  }

  return (
    <div className="arena-shell" onClick={() => soundFX.unlock()}>
      <div ref={stageRef} className="arena-stage" aria-label="3D winter mountain highway race" />

      {/* Screen-Space Vignettes & High-Speed Streaks */}
      {myKart?.iceTires ? <div className="arena-vignette arena-vignette--frost" /> : null}
      {myKart?.nitroActive || myKart?.yetiActive ? <div className="arena-vignette arena-vignette--boost" /> : null}
      {arenaState?.blizzardActive ? <div className="arena-vignette arena-vignette--blizzard" /> : null}
      {(myKart?.nitroActive || kmh >= 265) && arenaState?.phase === 'racing' ? <div className="arena-speed-lines" /> : null}

      {/* Top HUD */}
      <div className="hud-top">
        <div className="hud-top__left">
          <div className="hud-pos-badge">
            <span className="hud-pos-badge__rank">{ordinal(myKart?.position || 1)}</span>
            <span className="hud-pos-badge__total">/ {standings.length || 6}</span>
          </div>
          <div className="hud-pill">
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
              {activeMode === 'takedown' ? 'KO Goal' : 'Lap'}
            </span>
            <strong className="num" style={{ fontFamily: 'var(--font-display)', fontSize: '1.45rem' }}>
              {activeMode === 'takedown'
                ? `${myKart?.kills || 0} / ${arenaState?.takedownGoal || 5}`
                : `${myKart?.lap || 1} / ${arenaState?.totalLaps || 3}`}
            </strong>
          </div>
          <div className="hud-pill">
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', textTransform: 'uppercase' }}>Takedowns</span>
            <strong className="num" style={{ fontFamily: 'var(--font-display)', fontSize: '1.45rem' }}>
              {myKart?.kills || 0}
            </strong>
          </div>
        </div>

        <div className="hud-top__center">
          <div className="hud-pill hud-pill--timer">
            <span className="hud-timer-val">
              {activeMode === 'takedown'
                ? formatRaceClock((arenaState?.takedownTimeLeftSec ?? 150) * 1000)
                : formatRaceClock(arenaState?.raceElapsedMs ?? 0)}
            </span>
            <span className="hud-ko-goal">
              {activeMode === 'takedown'
                ? `First to ${arenaState?.takedownGoal || 5} KOs`
                : activeMode === 'team'
                  ? '3v3 Team Clash'
                  : activeMode === 'elimination'
                    ? 'Last Out / Lap'
                    : arenaState?.mode === 'daily'
                      ? 'Daily Challenge'
                      : arenaState?.mode === 'time_trial'
                        ? 'Time Trial Ghost'
                        : 'Top 3 Win'}
            </span>
          </div>
          {activeMode === 'team' && arenaState?.teamScores ? (
            <div className="hud-team-bar">
              <span style={{ color: '#fb923c' }}>
                ORANGE {arenaState.teamScores.orange}
              </span>
              <span style={{ opacity: 0.45 }}>VS</span>
              <span style={{ color: '#38bdf8' }}>
                {arenaState.teamScores.blue} BLUE
              </span>
            </div>
          ) : null}
          {canSpectate && spectatedKart ? (
            <div className="hud-spectate-bar">
              <button type="button" className="hud-btn" onClick={() => cycleSpectate(-1)}>
                ◀
              </button>
              <span>
                {myKart?.eliminated ? 'ELIMINATED • ' : 'FINISHED • '}
                Spectating <strong>#{spectatedKart.position} {spectatedKart.name}</strong>
              </span>
              <button type="button" className="hud-btn" onClick={() => cycleSpectate(1)}>
                ▶
              </button>
            </div>
          ) : null}
          {myKart?.lastLapMs > 0 ? (
            <div className={`hud-lap-banner ${myKart.isBestLap ? 'is-best' : ''}`}>
              Lap Split: {formatRaceClock(myKart.lastLapMs)} {myKart.isBestLap ? '• NEW BEST LAP!' : ''}
            </div>
          ) : null}
          {myKart?.wrongWay ? <div className="hud-wrong-way">Wrong Way! Turn Around</div> : null}
          {myKart?.incomingThreat ? (
            <div className="hud-threat-banner" role="alert">
              {myKart.incomingThreat === 'EMP'
                ? '▲ EMP LOCK INCOMING! SWERVE / BOOST ▲'
                : '▲ YETI RAMMER CLOSING BEHIND! ▲'}
            </div>
          ) : null}
          {arenaState?.finishGraceSec !== null && arenaState?.finishGraceSec !== undefined ? (
            <div className="hud-squall-banner">
              Leader Finished! Race ends in {arenaState.finishGraceSec}s
            </div>
          ) : arenaState?.blizzardActive ? (
            <div className="hud-squall-banner">
              Blizzard Squall • Golden Crates & Avalanche Drops ({arenaState.blizzardCountdownSec}s)
            </div>
          ) : arenaState?.blizzardCountdownSec <= 7 ? (
            <div className="hud-squall-banner hud-squall-banner--calm">
              Blizzard incoming in {arenaState.blizzardCountdownSec}s
            </div>
          ) : null}
        </div>

        <div className="hud-top__right">
          <button type="button" className="hud-btn" onClick={handleCopyRoom} title="Copy room code">
            {copiedRoom ? 'Copied!' : connected ? `Room ${roomCode}` : 'Connecting…'}
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              soundFX.setMuted(next);
            }}
          >
            {muted ? 'Muted' : 'SFX On'}
          </button>
          <button type="button" className="hud-btn" onClick={() => setShowHelp((v) => !v)} title="Controls">
            ?
          </button>
          <button type="button" className="hud-btn" onClick={() => navigate('/')}>
            Lobby
          </button>
        </div>
      </div>

      {/* Live Race Order Strip with Top-3 Podium Cutline */}
      <aside className="hud-standings" aria-label="Live race order">
        {standings.slice(0, 4).map((k, idx) => (
          <React.Fragment key={k.id}>
            {idx === 3 ? <div className="hud-standings__cutline">▲ Podium Winner Cutoff ▲</div> : null}
            <div className={`hud-standings__row ${k.id === myKart?.id ? 'is-me' : ''}`}>
              <span className="hud-standings__name">
                <span className="hud-dot" style={{ background: k.color }} />
                {k.position}. {k.isLeader ? '👑 ' : ''}
                {k.name}
                {activeMode === 'team' ? ` [${k.team === 'blue' ? 'BLU' : 'ORG'}]` : ''}
              </span>
              <span className="num">
                {k.eliminated ? 'OUT' : k.finished ? 'FIN' : activeMode === 'takedown' ? `${k.kills} KO` : `L${k.lap}`}
              </span>
            </div>
          </React.Fragment>
        ))}
        <div style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', marginTop: 4 }}>
          Tab Board • [1-4] Quick Chat
        </div>
      </aside>

      {/* Takedown & Quick-Chat Feed */}
      <div className="hud-killfeed" aria-live="polite">
        {(arenaState?.killfeed || []).map((item) => (
          <div key={item.id} className="kill-pill">
            {item.isLeaderBounty ? '👑 ' : ''}
            <strong>{item.killerName}</strong>{' '}
            {item.weapon === 'ELIMINATED' ? 'knocked out' : 'wrecked'}{' '}
            <strong>{item.victimName}</strong> ·{' '}
            {WEAPON_LABELS[item.weapon] || item.weapon}
          </div>
        ))}
        <div className="hud-chatfeed">
          {chatFeed.map((c) => (
            <div key={c.id} className="chat-pill">
              <strong style={{ color: c.color || 'var(--accent-amber)' }}>{c.senderName}:</strong> {c.text}
            </div>
          ))}
        </div>
      </div>

      {arenaState?.phase === 'finished' && !showFinishModal ? (
        <div className="hud-slowmo-banner" role="status">
          SLOW-MO FINISH REPLAY
        </div>
      ) : null}

      {/* Starting Grid Countdown */}
      {arenaState?.phase === 'countdown' ? (
        <div className="hud-countdown" role="status">
          <div className="hud-countdown__num">
            {arenaState.countdownSec > 0 ? arenaState.countdownSec : 'GO!'}
          </div>
          <div className="hud-countdown__sub">
            {arenaState.countdownSec > 0 ? 'Hold W Near GO! for Perfect Launch' : 'Full Throttle!'}
          </div>
        </div>
      ) : null}

      {/* Reticle, Hitmarker & Callouts */}
      {arenaState?.phase === 'racing' && !myKart?.respawning ? <div className="hud-reticle" /> : null}
      {hitmarker ? (
        <svg className={`hud-hitmarker ${hitmarker.ko ? 'is-ko' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M4 4l5 5M20 4l-5 5M4 20l5-5M20 20l-5-5"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
      ) : null}
      <div className="hud-callouts" aria-live="polite">
        {callouts.map((c) => (
          <div key={c.id} className={`callout-badge ${c.ko ? 'is-ko' : ''}`}>
            {c.text}
          </div>
        ))}
      </div>

      {/* Wrecked / Respawn Banner */}
      {myKart?.respawning && arenaState?.phase === 'racing' ? (
        <div className="hud-respawn-banner" role="status">
          <div className="hud-respawn-banner__title">
            Wrecked by {myKart.killedBy || 'Rival'}
          </div>
          <div className="hud-respawn-banner__sub num">
            Recovering onto highway in {myKart.respawnSec}s…
          </div>
        </div>
      ) : null}

      {/* Drift Charge Pill above bottom dock when actively drifting */}
      {myKart && (myKart.driftCharge || 0) > 0.06 && arenaState?.phase === 'racing' ? (
        <div className={`hud-drift-pill tier-${myKart.driftTier || 0}`}>
          <span className="hud-drift-pill__label">
            {myKart.driftTier >= 2
              ? 'DRIFT OVERDRIVE READY!'
              : myKart.driftTier >= 1
                ? 'MINI-TURBO READY!'
                : 'CHARGING DRIFT…'}
          </span>
          <div className="hud-drift-pill__track">
            <div
              className="hud-drift-pill__fill"
              style={{ width: `${Math.round(clamp01(myKart.driftCharge) * 100)}%` }}
            />
          </div>
        </div>
      ) : null}

      {/* Bottom NFS Pursuit Telemetry & Curved Tachometer Dock */}
      <div className="hud-bottom-dock">
        <div className="dock-card dock-card--weapon">
          <div className={`dock-weapon-icon ${myKart?.yetiActive ? 'is-yeti' : ''}`}>
            <WeaponIcon weapon={myKart?.yetiActive ? 'YETI_PLOW' : myKart?.weapon} size={26} />
          </div>
          <div>
            <div className="dock-weapon-title">
              {myKart?.respawning
                ? 'Recovering…'
                : myKart?.yetiActive
                  ? 'Yeti Turbo Ram'
                  : myKart?.weapon
                    ? WEAPON_LABELS[myKart.weapon]
                    : 'Hit a Weapon Gate'}
            </div>
            {myKart?.weapon && !myKart?.yetiActive ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  <div className="ammo-pips" aria-label={`Ammo ${myKart.ammo}`}>
                    {Array.from({ length: Math.min(8, myKart.ammo) }).map((_, idx) => (
                      <span key={idx} className="ammo-pip" />
                    ))}
                  </div>
                  {myKart.empTargetId ? (
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--accent-ice)' }}>
                      EMP LOCKED! [SPACE]
                    </span>
                  ) : null}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)', marginTop: 3 }}>
                  [{formatKeyCode(settings.keys.fire)}] Fire • [{formatKeyCode(settings.keys.drop)}] Drop
                </div>
              </div>
            ) : (
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: 2 }}>
                {myKart?.shieldTimer > 0
                  ? 'Cryo-Flare Shield ACTIVE (EMP Blocked)'
                  : myKart?.iceTires
                    ? 'Frozen lake/ice tires! Swerve carefully'
                    : myKart?.slipstreaming
                      ? 'Slipstream drafting! +Nitro'
                      : `${formatKeyCode(settings.keys.fire)} Fire • ${formatKeyCode(settings.keys.nitro)} Nitro • 1-4 Chat`}
              </div>
            )}
          </div>
        </div>

        <div className="hud-tachometer">
          <div className="dock-meters" style={{ minWidth: 150 }}>
            <div className="meter-row">
              <div className="meter-label">
                <span>Armor</span>
                <span className="num">{myKart?.hp ?? maxHp} HP</span>
              </div>
              <div className="meter-track">
                <div
                  className="meter-fill"
                  style={{
                    width: `${hpPct}%`,
                    background:
                      hpPct > 55 ? 'var(--accent-ok)' : hpPct > 25 ? 'var(--accent-gold)' : 'var(--accent-danger)',
                  }}
                />
              </div>
            </div>

            <div className="meter-row">
              <div className="meter-label">
                <span>
                  {myKart?.nitroActive
                    ? 'NITROUS ON!'
                    : myKart?.slipstreaming
                      ? 'SLIPSTREAM'
                      : 'Nitro (E/F)'}
                </span>
                <span className="num">{nitroPct}%</span>
              </div>
              <div className="meter-track">
                <div
                  className="meter-fill"
                  style={{
                    width: `${nitroPct}%`,
                    background: myKart?.nitroActive
                      ? 'var(--accent-nitro)'
                      : nitroPct > 25
                        ? 'var(--accent-ice)'
                        : 'rgba(148, 210, 255, 0.4)',
                  }}
                />
              </div>
            </div>
          </div>

          <div className="tach-gauge" aria-label={`Speed ${kmh} kilometers per hour`}>
            <svg className="tach-svg" viewBox="0 0 112 76" aria-hidden="true">
              {/* Outer Speed Arc */}
              <path
                d="M 10 62 A 46 46 0 0 1 102 62"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <path
                ref={tachArcRef}
                d="M 10 62 A 46 46 0 0 1 102 62"
                fill="none"
                stroke={myKart?.nitroActive ? '#f97316' : '#38bdf8'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={`${speedFill} ${speedArcLen}`}
              />
              {/* Inner Nitrous Arc */}
              <path
                d="M 20 62 A 36 36 0 0 1 92 62"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <path
                d="M 20 62 A 36 36 0 0 1 92 62"
                fill="none"
                stroke="#facc15"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={`${nitroFill} ${nitroArcLen}`}
              />
            </svg>
            <span className="tach-speed" ref={tachSpeedRef}>{kmh}</span>
            <div className="tach-meta">
              <span>KM/H</span>
              <span className="tach-gear" ref={tachGearRef}>G{gear}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Circuit Loop Radar */}
      <canvas
        ref={minimapRef}
        width={150}
        height={150}
        className="arena-minimap"
        aria-label="Alpine circuit radar minimap"
      />

      {/* Touch Controls */}
      <div className="touch-controls">
        <div className="touch-pad">
          <button
            type="button"
            className="touch-btn"
            onPointerDown={() => setTouchKey('left', true)}
            onPointerUp={() => setTouchKey('left', false)}
            onPointerCancel={() => setTouchKey('left', false)}
          >
            ◀
          </button>
          <button
            type="button"
            className="touch-btn"
            onPointerDown={() => setTouchKey('right', true)}
            onPointerUp={() => setTouchKey('right', false)}
            onPointerCancel={() => setTouchKey('right', false)}
          >
            ▶
          </button>
        </div>
        <div className="touch-pad">
          <button
            type="button"
            className="touch-btn"
            onPointerDown={() => setTouchKey('drift', true)}
            onPointerUp={() => setTouchKey('drift', false)}
            onPointerCancel={() => setTouchKey('drift', false)}
          >
            DRIFT
          </button>
          <button
            type="button"
            className="touch-btn"
            onPointerDown={() => setTouchKey('nitro', true)}
            onPointerUp={() => setTouchKey('nitro', false)}
            onPointerCancel={() => setTouchKey('nitro', false)}
          >
            NOS
          </button>
          <button
            type="button"
            className="touch-btn"
            onPointerDown={() => setTouchKey('throttle', true)}
            onPointerUp={() => setTouchKey('throttle', false)}
            onPointerCancel={() => setTouchKey('throttle', false)}
          >
            GAS
          </button>
          <button
            type="button"
            className="touch-btn touch-btn--fire"
            onPointerDown={() => setTouchKey('fire', true)}
            onPointerUp={() => setTouchKey('fire', false)}
            onPointerCancel={() => setTouchKey('fire', false)}
          >
            FIRE
          </button>
        </div>
      </div>

      {/* Tab Full Race Board */}
      {showScoreboard && arenaState?.phase !== 'finished' ? (
        <div className="overlay-scrim" style={{ pointerEvents: 'none' }}>
          <div className="overlay-box">
            <h2>Live Pursuit Standings (Top 3 Win)</h2>
            <div className="table-shell">
              <table className="timing-table">
                <thead>
                  <tr>
                    <th>Pos</th>
                    <th>Racer</th>
                    <th>Lap</th>
                    <th>Takedowns</th>
                    <th>Damage</th>
                  </tr>
                </thead>
                <tbody>
                  {standings.map((k) => (
                    <tr key={k.id} className={k.id === myKart?.id ? 'is-current' : ''}>
                      <td className="num">#{k.position}</td>
                      <td>{k.isLeader ? '👑 ' : ''}{k.name}</td>
                      <td className="num">{k.finished ? 'Finished' : `Lap ${k.lap}/${arenaState.totalLaps}`}</td>
                      <td className="num">{k.kills}</td>
                      <td className="num">{k.damageDealt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Controls / Settings Modal (Esc) */}
      {showHelp ? (
        <div
          className="overlay-scrim"
          onClick={() => {
            setListeningKey(null);
            setShowHelp(false);
          }}
        >
          <div className="overlay-box" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2>Race Controls & Settings</h2>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={() => {
                  setListeningKey(null);
                  setShowHelp(false);
                }}
              >
                Resume
              </button>
            </div>

            <div className="chip-group" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', fontWeight: 700 }}>
                Graphics Quality
              </span>
              <div className="chip-group">
                {['low', 'medium', 'high'].map((q) => (
                  <button
                    key={q}
                    type="button"
                    className={`chip-btn ${settings.graphics === q ? 'is-active' : ''}`}
                    onClick={() => setSettings((prev) => saveSettings({ ...prev, graphics: q }))}
                  >
                    {q.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-sliders">
              <label>
                <span>Master Volume ({Math.round(settings.masterVol * 100)}%)</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={settings.masterVol}
                  onChange={(e) =>
                    setSettings((prev) => saveSettings({ ...prev, masterVol: Number(e.target.value) }))
                  }
                />
              </label>
              <label>
                <span>Music ({Math.round(settings.musicVol * 100)}%)</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={settings.musicVol}
                  onChange={(e) =>
                    setSettings((prev) => saveSettings({ ...prev, musicVol: Number(e.target.value) }))
                  }
                />
              </label>
              <label>
                <span>SFX ({Math.round(settings.sfxVol * 100)}%)</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={settings.sfxVol}
                  onChange={(e) =>
                    setSettings((prev) => saveSettings({ ...prev, sfxVol: Number(e.target.value) }))
                  }
                />
              </label>
            </div>

            <div className="controls-grid">
              {KEY_ACTION_LABELS.map(([action, label]) => (
                <button
                  key={action}
                  type="button"
                  className={`control-row control-row--btn ${listeningKey === action ? 'is-listening' : ''}`}
                  onClick={() => setListeningKey(listeningKey === action ? null : action)}
                >
                  <span>{label}</span>
                  <span className="kbd">
                    {listeningKey === action ? 'Press Key…' : formatKeyCode(settings.keys[action])}
                  </span>
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {QUICK_CHAT_OPTIONS.map((q) => (
                  <button
                    key={q.code}
                    type="button"
                    className="btn btn--sm btn--ghost"
                    onClick={() => sendQuickChat(q.code)}
                  >
                    [{q.code}] {q.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={() => {
                  setListeningKey(null);
                  setSettings(saveSettings(structuredClone(DEFAULT_SETTINGS)));
                }}
              >
                Reset Defaults
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Race Finish / 3D Podium Overlay */}
      {arenaState?.phase === 'finished' && showFinishModal ? (
        <div className="overlay-scrim">
          <div className="overlay-box" role="dialog" aria-modal="true" aria-label="Race finished">
            <span className="eyebrow-pill" style={{ alignSelf: 'flex-start' }}>
              {activeMode === 'team' && arenaState?.teamScores
                ? arenaState.teamScores.orange >= arenaState.teamScores.blue
                  ? `Orange Squad Victory (${arenaState.teamScores.orange}–${arenaState.teamScores.blue})`
                  : `Blue Squad Victory (${arenaState.teamScores.blue}–${arenaState.teamScores.orange})`
                : myKart && myKart.position <= 3 && !myKart.eliminated
                  ? `Podium Winner — ${ordinal(myKart.position)} Place!`
                  : 'Race Complete'}
            </span>
            <h2>
              {activeMode === 'team'
                ? '3v3 Team Clash Results'
                : activeMode === 'takedown'
                  ? 'Takedown Hunt Podium'
                  : 'Top 3 Podium Winners'}
            </h2>

            {podiumTop3.length > 0 ? (
              <div className="podium-3d-shell" ref={finishPodiumRef} aria-label="Top 3 Winners 3D Podium" />
            ) : null}

            <div className="podium-grid" style={{ marginBottom: 4 }}>
              {podiumTop3.map((k, idx) => (
                <div key={k.id} className={`podium-card podium-card--${idx + 1}`} style={{ padding: 12 }}>
                  <div className="podium-rank" style={{ fontSize: '0.95rem' }}>
                    #{idx + 1} {idx === 0 ? 'Gold' : idx === 1 ? 'Silver' : 'Bronze'}
                  </div>
                  <strong style={{ fontSize: '1rem' }}>{k.name}</strong>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }} className="num">
                    {k.finishTimeMs ? formatRaceClock(k.finishTimeMs) : '—'} • {k.kills} KO
                  </div>
                </div>
              ))}
            </div>

            <div className="table-shell">
              <table className="timing-table">
                <thead>
                  <tr>
                    <th>Pos</th>
                    <th>Racer</th>
                    <th>Status</th>
                    <th>Time</th>
                    <th>Takedowns</th>
                  </tr>
                </thead>
                <tbody>
                  {standings.map((k) => (
                    <tr key={k.id} className={k.id === myKart?.id ? 'is-current' : ''}>
                      <td className="num">#{k.position}</td>
                      <td>{k.name}</td>
                      <td>
                        {k.eliminated ? 'Knockout' : k.position <= 3 ? '🏆 Winner' : 'Finished'}
                      </td>
                      <td className="num">{k.finishTimeMs ? formatRaceClock(k.finishTimeMs) : '—'}</td>
                      <td className="num">{k.kills}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="scorecard-actions">
              <button type="button" className="btn btn--primary" onClick={restartMatch}>
                Race Again
              </button>
              <button
                type="button"
                className="btn btn--ice"
                onClick={() => navigate(`/scorecard/${roomCode}`)}
              >
                Podium Scorecard
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => navigate('/')}>
                Lobby
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}
