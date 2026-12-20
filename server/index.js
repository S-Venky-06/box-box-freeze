import http from 'node:http';
import { WebSocketServer } from 'ws';
import { GameManager, MAX_ROOMS } from './gameEngine.js';
import {
  getDailyChallengeConfig,
  getGhostLap,
  getLeaderboard,
  getProfile,
  isDynamoEnabled,
  saveGhostLap,
  saveProfilePrefs,
} from './dynamo.js';
import { TRACK_CATALOG } from './tracks.js';

const PORT = Number(process.env.PORT || 8080);
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';
const WS_MAX_PAYLOAD_BYTES = 4096;
const WS_MAX_MSGS_PER_SEC = 65;
const WS_MAX_VIOLATIONS = 5;
const ALLOWED_WS_TYPES = new Set(['kart_input', 'drop_weapon', 'restart_match', 'quick_chat', 'ghost_lap']);

const gameManager = new GameManager();
gameManager.start();

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(body));
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) {
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    return sendJson(res, 200, {
      ok: true,
      service: 'box-box-freeze-circuit',
      region: process.env.AWS_REGION || 'local',
      activeRooms: gameManager.rooms.size,
      dynamoEnabled: isDynamoEnabled(),
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/tracks') {
    return sendJson(res, 200, { tracks: TRACK_CATALOG });
  }

  if (req.method === 'GET' && url.pathname === '/api/daily') {
    try {
      const challenge = getDailyChallengeConfig();
      const leaderboard = await getLeaderboard(10, { dailyDateKey: challenge.dateKey });
      return sendJson(res, 200, { challenge, leaderboard });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/matchmaking') {
    try {
      const body = await readJsonBody(req);
      const room = gameManager.findOrCreatePublicRoom({
        mode: body.mode ?? 'pursuit',
        trackId: body.trackId ?? 'alpine_pass',
        difficulty: body.difficulty ?? 'normal',
        totalLaps: body.totalLaps ?? 3,
      });
      return sendJson(res, 200, {
        roomCode: room.code,
        mode: room.mode,
        trackId: room.trackId,
        difficulty: room.difficulty,
        totalLaps: room.totalLaps,
      });
    } catch (err) {
      return sendJson(res, err.statusCode || 400, { error: err.message });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/rooms') {
    try {
      const body = await readJsonBody(req);
      const room = gameManager.createRoom({
        botCount: body.botCount ?? 5,
        totalLaps: body.totalLaps ?? 3,
        difficulty: body.difficulty ?? 'normal',
        mode: body.mode ?? 'pursuit',
        trackId: body.trackId ?? 'alpine_pass',
        isPublic: Boolean(body.isPublic),
        dailyDateKey: body.dailyDateKey || null,
      });
      return sendJson(res, 201, {
        roomCode: room.code,
        totalLaps: room.totalLaps,
        difficulty: room.difficulty,
        mode: room.mode,
        trackId: room.trackId,
      });
    } catch (err) {
      return sendJson(res, err.statusCode || 400, { error: err.message });
    }
  }

  if (url.pathname.startsWith('/api/profile/')) {
    const parts = url.pathname.split('/').filter(Boolean);
    const callsign = decodeURIComponent(parts[2] || 'Racer');
    const sub = parts[3];
    try {
      if (req.method === 'GET' && !sub) {
        const profile = await getProfile(callsign);
        return sendJson(res, 200, profile);
      }
      if (req.method === 'POST' && sub === 'prefs') {
        const body = await readJsonBody(req);
        const updated = await saveProfilePrefs(callsign, body);
        return sendJson(res, 200, updated);
      }
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (url.pathname.startsWith('/api/ghost/')) {
    const parts = url.pathname.split('/').filter(Boolean);
    const trackId = parts[2] || 'alpine_pass';
    const callsign = decodeURIComponent(parts[3] || 'Racer');
    try {
      if (req.method === 'GET') {
        const ghost = await getGhostLap(trackId, callsign);
        return sendJson(res, 200, ghost || { trackId, callsign, frames: [], lapMs: 0 });
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req, 128 * 1024);
        const saved = await saveGhostLap(trackId, callsign, body.lapMs, body.frames);
        return sendJson(res, 200, saved || { ok: false });
      }
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/rooms/')) {
    const parts = url.pathname.split('/').filter(Boolean);
    const code = parts[2];
    const sub = parts[3];

    if (sub === 'result') {
      const result = gameManager.getRoomResult(code);
      if (result) {
        return sendJson(res, 200, result);
      }
      const room = gameManager.getRoom(code);
      if (room && room.state.karts.length > 0) {
        const sorted = [...room.state.karts].sort((a, b) => a.position - b.position);
        return sendJson(res, 200, {
          roomCode: room.code,
          mode: room.mode,
          trackId: room.trackId,
          teamScores: room.state.teamScores,
          winnerName: sorted[0]?.name || 'Racer',
          standings: sorted.map((k, idx) => ({
            id: k.id,
            name: k.name,
            color: k.color,
            spec: k.spec,
            team: k.team,
            isBot: k.isBot,
            position: idx + 1,
            isWinner: idx < 3,
            finishTimeMs: k.finishTimeMs || Math.round(room.state.raceElapsedMs),
            bestLapMs: k.bestLapMs,
            kills: k.kills,
            deaths: k.deaths,
            bestStreak: k.bestStreak,
            damageDealt: Math.round(k.damageDealt),
          })),
        });
      }
      return sendJson(res, 404, { error: 'Race result not found' });
    }

    const room = gameManager.getRoom(code);
    if (!room) {
      return sendJson(res, 404, { error: 'Room not found' });
    }
    return sendJson(res, 200, {
      roomCode: room.code,
      mode: room.mode,
      trackId: room.trackId,
      difficulty: room.difficulty,
      phase: room.state.phase,
      kartCount: room.state.karts.length,
      humanCount: room.state.karts.filter((k) => !k.isBot).length,
      totalLaps: room.totalLaps,
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/leaderboard') {
    try {
      const limit = Math.min(25, Math.max(1, Number(url.searchParams.get('limit') || 10)));
      const dailyKey = url.searchParams.get('daily') || null;
      const data = await getLeaderboard(limit, { dailyDateKey: dailyKey });
      return sendJson(res, 200, data);
    } catch (err) {
      console.error('Leaderboard fetch error:', err);
      return sendJson(res, 500, { error: 'Failed to load leaderboard' });
    }
  }

  return sendJson(res, 404, { error: 'Not found' });
});

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: WS_MAX_PAYLOAD_BYTES,
  perMessageDeflate: false,
});

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }

  const requestedRoom = (url.searchParams.get('room') || '').toUpperCase();
  if (!gameManager.getRoom(requestedRoom) && gameManager.rooms.size >= MAX_ROOMS) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    const roomCode = requestedRoom;
    const name = url.searchParams.get('name') || 'Racer';
    const color = url.searchParams.get('color') || '';
    const spec = url.searchParams.get('spec') || 'interceptor';
    const mode = url.searchParams.get('mode') || 'pursuit';
    const trackId = url.searchParams.get('track') || 'alpine_pass';
    const perk = url.searchParams.get('perk') || '';
    const trail = url.searchParams.get('trail') || 'standard';

    const { room, playerId } = gameManager.attachSocket(roomCode, ws, name, color, spec, {
      mode,
      trackId,
      perk,
      trail,
    });
    const rate = {
      tokens: WS_MAX_MSGS_PER_SEC,
      lastRefill: Date.now(),
      violations: 0,
    };

    ws.on('message', (data) => {
      const now = Date.now();
      const elapsedSec = Math.max(0, (now - rate.lastRefill) / 1000);
      rate.tokens = Math.min(WS_MAX_MSGS_PER_SEC, rate.tokens + elapsedSec * WS_MAX_MSGS_PER_SEC);
      rate.lastRefill = now;

      if (rate.tokens < 1) {
        rate.violations += 1;
        if (rate.violations >= WS_MAX_VIOLATIONS) {
          ws.close(1008, 'Rate limit exceeded');
        }
        return;
      }
      rate.tokens -= 1;

      try {
        const raw = typeof data === 'string' ? data : data.toString('utf8');
        if (raw.length > WS_MAX_PAYLOAD_BYTES) return;
        const msg = JSON.parse(raw);
        if (!msg || typeof msg !== 'object' || !ALLOWED_WS_TYPES.has(msg.type)) return;
        gameManager.handleMessage(ws, room, playerId, msg);
      } catch {
        // Ignore malformed messages
      }
    });

    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('close', () => {
      gameManager.detachSocket(ws);
    });
  });
});

// Keep WebSocket connections alive behind ALB/CloudFront and sweep stale sockets
const wsHeartbeat = setInterval(() => {
  for (const client of wss.clients) {
    if (client.isAlive === false) {
      client.terminate();
      continue;
    }
    client.isAlive = false;
    client.ping();
  }
}, 20000);

function shutdownGracefully(signal) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  clearInterval(wsHeartbeat);
  gameManager.stop();
  for (const client of wss.clients) {
    try {
      client.close(1001, 'Server shutting down');
    } catch {
      // Ignore close errors
    }
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', () => shutdownGracefully('SIGTERM'));
process.on('SIGINT', () => shutdownGracefully('SIGINT'));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Box, Box, Freeze! Hot Pursuit server listening on port ${PORT} (dynamo=${isDynamoEnabled()})`);
});
