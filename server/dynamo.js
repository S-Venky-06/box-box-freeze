import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { TRACK_CATALOG } from './tracks.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_FILE = path.join(__dirname, '.local-leaderboard.json');
const LOCAL_PROFILES_FILE = path.join(__dirname, '.local-profiles.json');

const TABLE_NAME = process.env.DYNAMODB_TABLE || '';
const AWS_REGION = process.env.AWS_REGION || 'ap-southeast-2';

let docClient = null;
if (TABLE_NAME) {
  const baseClient = new DynamoDBClient({ region: AWS_REGION });
  docClient = DynamoDBDocumentClient.from(baseClient, {
    marshallOptions: { removeUndefinedValues: true },
  });
}

let memoryFallback = [];
let memoryProfiles = { profiles: {}, ghosts: {} };

const BASE_LIVERIES = ['#f97316', '#ef4444', '#eab308', '#e5e7eb', '#2563eb', '#10b981'];

export function normalizeCallsign(name) {
  return (String(name || 'Racer').trim().slice(0, 18) || 'Racer').toUpperCase();
}

function createDefaultProfile(callsign) {
  return {
    callsign: normalizeCallsign(callsign),
    wins: 0,
    podiums: 0,
    races: 0,
    kills: 0,
    deaths: 0,
    bestLaps: {},
    unlockedLiveries: [...BASE_LIVERIES],
    unlockedTrails: ['standard'],
    selectedTrail: 'standard',
    selectedPerks: {
      interceptor: 'aero_slip',
      apex: 'ice_blades',
      enforcer: 'slam_repair',
    },
    achievements: [],
    updatedAt: new Date().toISOString(),
  };
}

function evaluateUnlocks(profile) {
  const livSet = new Set([...BASE_LIVERIES, ...(profile.unlockedLiveries || [])]);
  if (profile.races >= 1) livSet.add('#334155'); // Carbon Stealth
  if (profile.podiums >= 3) livSet.add('#cbd5e1'); // Arctic Chrome
  if (profile.kills >= 10) livSet.add('#84cc16'); // Hazard Lime
  if (profile.wins >= 3) livSet.add('#facc15'); // Champion Gold
  profile.unlockedLiveries = [...livSet];

  const trailSet = new Set(['standard', ...(profile.unlockedTrails || [])]);
  if (profile.kills >= 5) trailSet.add('frost_mist');
  if (profile.podiums >= 2) trailSet.add('ember_sparks');
  if (profile.wins >= 3) trailSet.add('gold_plasma');
  profile.unlockedTrails = [...trailSet];
  if (!trailSet.has(profile.selectedTrail)) {
    profile.selectedTrail = 'standard';
  }
}

async function readLocalRecords() {
  try {
    const raw = await fs.readFile(LOCAL_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : memoryFallback;
  } catch {
    return memoryFallback;
  }
}

async function writeLocalRecords(records) {
  memoryFallback = records;
  try {
    await fs.writeFile(LOCAL_FILE, JSON.stringify(records, null, 2), 'utf8');
  } catch {
    // Fallback in memory if read-only
  }
}

async function readLocalStore() {
  try {
    const raw = await fs.readFile(LOCAL_PROFILES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      memoryProfiles = {
        profiles: parsed.profiles || {},
        ghosts: parsed.ghosts || {},
      };
    }
  } catch {
    // Use existing memoryProfiles
  }
  return memoryProfiles;
}

async function writeLocalStore(store) {
  memoryProfiles = store;
  try {
    await fs.writeFile(LOCAL_PROFILES_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Keep in-memory fallback
  }
}

export function isDynamoEnabled() {
  return Boolean(docClient && TABLE_NAME);
}

export function getUtcDateKey() {
  return new Date().toISOString().slice(0, 10);
}

export function getDailyChallengeConfig(dateKey = getUtcDateKey()) {
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i += 1) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash);
  const track = TRACK_CATALOG[idx % TRACK_CATALOG.length];
  const modes = ['pursuit', 'elimination', 'takedown'];
  const diffs = ['normal', 'hard'];
  const mode = modes[Math.floor(idx / 7) % modes.length];
  const difficulty = diffs[Math.floor(idx / 13) % diffs.length];
  return {
    dateKey,
    seed: idx,
    trackId: track.id,
    trackName: track.name,
    mode,
    difficulty,
    totalLaps: mode === 'takedown' ? 3 : 3,
  };
}

export async function getProfile(callsign) {
  const key = normalizeCallsign(callsign);
  if (isDynamoEnabled()) {
    try {
      const res = await docClient.send(
        new GetCommand({
          TableName: TABLE_NAME,
          Key: { pk: `PLAYER#${key}`, sk: 'PROFILE' },
        })
      );
      if (res.Item) {
        evaluateUnlocks(res.Item);
        return res.Item;
      }
    } catch {
      // Fall back to default
    }
    const fresh = createDefaultProfile(key);
    evaluateUnlocks(fresh);
    return fresh;
  }

  const store = await readLocalStore();
  const found = store.profiles[key] || createDefaultProfile(key);
  evaluateUnlocks(found);
  return found;
}

export async function saveProfilePrefs(callsign, { selectedTrail, selectedPerks } = {}) {
  const profile = await getProfile(callsign);
  if (selectedTrail && profile.unlockedTrails.includes(selectedTrail)) {
    profile.selectedTrail = selectedTrail;
  }
  if (selectedPerks && typeof selectedPerks === 'object') {
    profile.selectedPerks = {
      ...profile.selectedPerks,
      ...(selectedPerks.interceptor ? { interceptor: String(selectedPerks.interceptor) } : {}),
      ...(selectedPerks.apex ? { apex: String(selectedPerks.apex) } : {}),
      ...(selectedPerks.enforcer ? { enforcer: String(selectedPerks.enforcer) } : {}),
    };
  }
  profile.updatedAt = new Date().toISOString();

  if (isDynamoEnabled()) {
    await docClient.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: { pk: `PLAYER#${profile.callsign}`, sk: 'PROFILE', ...profile },
      })
    );
    return profile;
  }

  const store = await readLocalStore();
  store.profiles[profile.callsign] = profile;
  await writeLocalStore(store);
  return profile;
}

export async function recordMatchProgression(callsign, stats) {
  const profile = await getProfile(callsign);
  const beforeUnlocks = new Set([...profile.unlockedLiveries, ...profile.unlockedTrails]);
  const beforeAch = new Set(profile.achievements || []);

  profile.races += 1;
  if (stats.isWinner) profile.podiums += 1;
  if (stats.position === 1) profile.wins += 1;
  profile.kills += Math.max(0, Math.round(stats.kills || 0));
  profile.deaths += Math.max(0, Math.round(stats.deaths || 0));

  if (stats.trackId && stats.bestLapMs > 0) {
    const prevBest = profile.bestLaps[stats.trackId] || 0;
    if (!prevBest || stats.bestLapMs < prevBest) {
      profile.bestLaps[stats.trackId] = Math.round(stats.bestLapMs);
    }
  }

  const achSet = new Set(profile.achievements || []);
  for (const a of stats.newAchievements || []) {
    achSet.add(a);
  }
  profile.achievements = [...achSet];
  evaluateUnlocks(profile);
  profile.updatedAt = new Date().toISOString();

  if (isDynamoEnabled()) {
    await docClient.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: { pk: `PLAYER#${profile.callsign}`, sk: 'PROFILE', ...profile },
      })
    );
  } else {
    const store = await readLocalStore();
    store.profiles[profile.callsign] = profile;
    await writeLocalStore(store);
  }

  const newUnlocks = [...profile.unlockedLiveries, ...profile.unlockedTrails].filter((x) => !beforeUnlocks.has(x));
  const unlockedAchievements = profile.achievements.filter((a) => !beforeAch.has(a));
  return { profile, newUnlocks, unlockedAchievements };
}

export async function getGhostLap(trackId, callsign) {
  const track = String(trackId || 'alpine_pass').toLowerCase();
  const key = normalizeCallsign(callsign);

  if (isDynamoEnabled()) {
    try {
      const res = await docClient.send(
        new GetCommand({
          TableName: TABLE_NAME,
          Key: { pk: `GHOST#${track}`, sk: `PLAYER#${key}` },
        })
      );
      return res.Item || null;
    } catch {
      return null;
    }
  }

  const store = await readLocalStore();
  return store.ghosts[`${track}:${key}`] || null;
}

export async function saveGhostLap(trackId, callsign, lapMs, frames) {
  const track = String(trackId || 'alpine_pass').toLowerCase();
  const key = normalizeCallsign(callsign);
  if (!lapMs || !Array.isArray(frames) || frames.length < 4) return null;
  const cleanFrames = frames.slice(0, 360);
  const existing = await getGhostLap(track, key);
  if (existing && existing.lapMs <= lapMs) {
    return existing;
  }

  const item = {
    trackId: track,
    callsign: key,
    lapMs: Math.round(lapMs),
    frames: cleanFrames,
    updatedAt: new Date().toISOString(),
  };

  if (isDynamoEnabled()) {
    await docClient.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: { pk: `GHOST#${track}`, sk: `PLAYER#${key}`, ...item },
      })
    );
    return item;
  }

  const store = await readLocalStore();
  store.ghosts[`${track}:${key}`] = item;
  await writeLocalStore(store);
  return item;
}

export async function saveMatchResult(result) {
  const createdAt = new Date().toISOString();
  const roomCode = String(result.roomCode || 'XXXX').toUpperCase();
  const position = Math.max(1, Math.round(result.position || 6));
  const kills = Math.max(0, Math.round(result.kills || 0));
  const damageDealt = Math.max(0, Math.round(result.damageDealt || 0));
  const finishTimeMs = Math.max(0, Math.round(result.finishTimeMs || 0));
  const bestLapMs = Math.max(0, Math.round(result.bestLapMs || 0));
  const mode = result.mode || 'pursuit';
  const trackId = result.trackId || 'alpine_pass';
  const dailyDateKey = result.dailyDateKey || null;

  const podiumBonus = position === 1 ? 5000 : position === 2 ? 3200 : position === 3 ? 2000 : 600;
  const score = podiumBonus + kills * 600 + damageDealt;
  const invertedScore = String(Math.max(0, 99999999 - score)).padStart(8, '0');

  const item = {
    pk: 'ARENA_LEADERBOARD',
    sk: `SCORE#${invertedScore}#${roomCode}#${createdAt}`,
    roomCode,
    mode,
    trackId,
    dailyDateKey,
    playerName: result.playerName || 'Racer',
    winnerName: result.winnerName || 'Racer',
    position,
    isWinner: Boolean(result.isWinner ?? position <= 3),
    finishTimeMs,
    bestLapMs,
    kills,
    deaths: Math.max(0, Math.round(result.deaths || 0)),
    bestStreak: Math.max(0, Math.round(result.bestStreak || 0)),
    damageDealt,
    score,
    standings: result.standings || [],
    createdAt,
  };

  if (isDynamoEnabled()) {
    await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));
    await docClient.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: { ...item, pk: `ROOM#${roomCode}`, sk: `MATCH#${createdAt}` },
      })
    );
    if (dailyDateKey) {
      await docClient.send(
        new PutCommand({
          TableName: TABLE_NAME,
          Item: { ...item, pk: `DAILY#${dailyDateKey}`, sk: `SCORE#${invertedScore}#${roomCode}` },
        })
      );
    }
    return { saved: true, source: 'dynamodb', item };
  }

  const existing = await readLocalRecords();
  existing.push(item);
  existing.sort((a, b) => (b.score || 0) - (a.score || 0));
  await writeLocalRecords(existing.slice(0, 100));
  return { saved: true, source: 'local', item };
}

export async function getLeaderboard(limit = 10, { dailyDateKey = null } = {}) {
  const pk = dailyDateKey ? `DAILY#${dailyDateKey}` : 'ARENA_LEADERBOARD';
  if (isDynamoEnabled()) {
    const res = await docClient.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': pk },
        ScanIndexForward: true,
        Limit: limit,
      })
    );
    return { source: 'dynamodb', items: res.Items || [] };
  }

  const records = await readLocalRecords();
  const filtered = dailyDateKey ? records.filter((r) => r.dailyDateKey === dailyDateKey) : records;
  const sorted = [...filtered].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, limit);
  return { source: 'local', items: sorted };
}
