import { useCallback, useEffect, useRef, useState } from 'react';
import { KartPredictor } from '../engine/kartPredictor.js';

export function getApiBase() {
  return import.meta.env.VITE_API_URL || '';
}

function buildWsUrl(roomCode, name, color, spec, options = {}) {
  const configured = import.meta.env.VITE_WS_URL;
  const params = new URLSearchParams({
    room: String(roomCode || '').toUpperCase(),
    name: name || 'Racer',
  });
  if (color) params.set('color', color);
  if (spec) params.set('spec', spec);
  if (options.mode) params.set('mode', options.mode);
  if (options.track) params.set('track', options.track);
  if (options.perk) params.set('perk', options.perk);
  if (options.trail) params.set('trail', options.trail);
  if (options.difficulty) params.set('difficulty', options.difficulty);

  if (configured) {
    const sep = configured.includes('?') ? '&' : '?';
    return `${configured}${sep}${params.toString()}`;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?${params.toString()}`;
}

export function useGameSocket(
  roomCode,
  playerName = 'Racer',
  playerColor = '',
  playerSpec = 'interceptor',
  options = {}
) {
  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const latestStateRef = useRef(null);
  const packetQueueRef = useRef([]);
  const predictorRef = useRef(new KartPredictor());
  const seqRef = useRef(1);
  const playerIdRef = useRef(null);
  const lastHudFlushRef = useRef(0);
  const prevSnapshotMetaRef = useRef({ phase: null, lap: 0, weapon: null });

  const [connected, setConnected] = useState(false);
  const [initData, setInitData] = useState(null);
  const [arenaState, setArenaState] = useState(null);

  const modeOpt = options.mode || 'pursuit';
  const trackOpt = options.track || 'alpine_pass';
  const perkOpt = options.perk || '';
  const trailOpt = options.trail || 'standard';
  const diffOpt = options.difficulty || 'normal';

  useEffect(() => {
    if (!roomCode) return undefined;
    let disposed = false;

    function connect() {
      if (disposed) return;
      const url = buildWsUrl(roomCode, playerName, playerColor, playerSpec, {
        mode: modeOpt,
        track: trackOpt,
        perk: perkOpt,
        trail: trailOpt,
        difficulty: diffOpt,
      });
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!disposed) setConnected(true);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'init') {
            playerIdRef.current = msg.playerId;
            packetQueueRef.current = [];
            const nextPred = new KartPredictor();
            nextPred.setTrack(msg);
            predictorRef.current = nextPred;
            setInitData(msg);
          } else if (msg.type === 'ghost_data') {
            setInitData((prev) => (prev ? { ...prev, ghostFrames: msg.frames || [], ghostBestMs: msg.lapMs || 0 } : prev));
          } else if (msg.type === 'state') {
            latestStateRef.current = msg;
            packetQueueRef.current.push({ arrivalMs: performance.now(), state: msg });
            if (packetQueueRef.current.length > 20) {
              packetQueueRef.current.shift();
            }

            const now = performance.now();
            const myId = playerIdRef.current;
            const me = msg.karts?.find((k) => k.id === myId);
            const meta = prevSnapshotMetaRef.current;
            const myHit = msg.hitEvents?.some((ev) => ev.attackerId === myId || ev.victimId === myId);
            const myEvent = msg.kartEvents?.some((ev) => ev.kartId === myId);
            const criticalChange =
              msg.phase !== meta.phase ||
              Boolean(myHit) ||
              Boolean(myEvent) ||
              Boolean(msg.chatEvents && msg.chatEvents.length > 0) ||
              Boolean(me && (me.soundEvents?.length > 0 || me.lap !== meta.lap || me.weapon !== meta.weapon || me.eliminated));

            if (criticalChange || now - lastHudFlushRef.current >= 105) {
              lastHudFlushRef.current = now;
              prevSnapshotMetaRef.current = {
                phase: msg.phase,
                lap: me?.lap || 0,
                weapon: me?.weapon || null,
              };
              setArenaState(msg);
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setConnected(false);
        reconnectTimerRef.current = setTimeout(connect, 1200);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      disposed = true;
      clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [roomCode, playerName, playerColor, playerSpec, modeOpt, trackOpt, perkOpt, trailOpt, diffOpt]);

  const sendMessage = useCallback((payload) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const sendKartInput = useCallback(
    (input) => {
      const seq = seqRef.current++;
      predictorRef.current.pushInput(seq, input);
      sendMessage({ type: 'kart_input', seq, ...input });
    },
    [sendMessage]
  );

  const dropWeapon = useCallback(() => {
    sendMessage({ type: 'drop_weapon' });
  }, [sendMessage]);

  const sendQuickChat = useCallback(
    (code) => {
      sendMessage({ type: 'quick_chat', code });
    },
    [sendMessage]
  );

  const restartMatch = useCallback(() => {
    sendMessage({ type: 'restart_match' });
  }, [sendMessage]);

  return {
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
  };
}
