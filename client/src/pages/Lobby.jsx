import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getApiBase } from '../hooks/useGameSocket.js';
import { KartShowcase3D } from '../engine/arenaRenderer3D.js';
import { soundFX } from '../engine/soundFX.js';
import { WeaponIcon } from '../components/WeaponIcon.jsx';
import { formatKeyCode, loadSettings, saveSettings } from '../utils/settings.js';

const LIVERY_COLORS = [
  { name: 'Works Orange', hex: '#f97316', unlockHint: null },
  { name: 'Corsa Red', hex: '#ef4444', unlockHint: null },
  { name: 'Sulfur Gold', hex: '#eab308', unlockHint: null },
  { name: 'Chalk White', hex: '#e5e7eb', unlockHint: null },
  { name: 'Pit Cobalt', hex: '#2563eb', unlockHint: null },
  { name: 'Signal Pine', hex: '#10b981', unlockHint: null },
  { name: 'Carbon Stealth', hex: '#334155', unlockHint: '1 Race' },
  { name: 'Arctic Chrome', hex: '#cbd5e1', unlockHint: '3 Podiums' },
  { name: 'Hazard Lime', hex: '#84cc16', unlockHint: '10 KOs' },
  { name: 'Champion Gold', hex: '#facc15', unlockHint: '3 Wins' },
];

const TRAIL_OPTIONS = [
  { id: 'standard', name: 'Snow Dust', hint: null },
  { id: 'frost_mist', name: 'Frost Mist', hint: '5 KOs' },
  { id: 'ember_sparks', name: 'Ember Sparks', hint: '2 Podiums' },
  { id: 'gold_plasma', name: 'Gold Plasma', hint: '3 Wins' },
];

const PURSUIT_SPECS = [
  {
    id: 'interceptor',
    name: 'Interceptor',
    tag: 'Hyper-Proto • 330 KM/H',
    speedLabel: '330 KM/H',
    nitroLabel: 'SLIP+',
    armorLabel: '100 HP',
    speed: 96,
    nitro: 80,
    armor: 74,
    perks: [
      { id: 'aero_slip', label: 'Aero Draft (+20 Slip Spd)' },
      { id: 'rapid_cool', label: 'Eco Nitro (-17% Burn)' },
    ],
  },
  {
    id: 'apex',
    name: 'Apex Drift',
    tag: 'Rally Coupe • +45% Nitro',
    speedLabel: '315 KM/H',
    nitroLabel: '+45%',
    armorLabel: '100 HP',
    speed: 85,
    nitro: 98,
    armor: 76,
    perks: [
      { id: 'ice_blades', label: 'Carbide Tires (+Grip on Ice)' },
      { id: 'drift_hold', label: 'Boost Extend (+0.35s Turbo)' },
    ],
  },
  {
    id: 'enforcer',
    name: 'Enforcer',
    tag: 'Armored Rig • 125 HP Ram',
    speedLabel: '305 KM/H',
    nitroLabel: 'RAM+',
    armorLabel: '125 HP',
    speed: 78,
    nitro: 76,
    armor: 98,
    perks: [
      { id: 'slam_repair', label: 'Slam Repair (+12 HP Hit)' },
      { id: 'reactive_hull', label: 'Reactive Armor (-20% DMG)' },
    ],
  },
];

const GAME_MODES = [
  { id: 'pursuit', name: 'Hot Pursuit', desc: 'Top 3 Podium Win' },
  { id: 'elimination', name: 'Elimination', desc: 'Last Place Cut Per Lap' },
  { id: 'takedown', name: 'Takedown Hunt', desc: 'First to 5 KOs Wins' },
  { id: 'time_trial', name: 'Time Trial', desc: 'Solo Best-Lap + Ghost' },
  { id: 'daily', name: 'Daily Seed', desc: 'Global Seeded Challenge' },
  { id: 'team', name: '3v3 Team', desc: 'Orange Works vs Cryo Blue' },
];

const DEFAULT_TRACKS = [
  { id: 'alpine_pass', name: 'Alpine Pass', subtitle: 'Frozen Lake • Snow-Shed Gallery • Shortcut', lengthKm: 15.3, climbMeters: 241 },
  { id: 'alpine_reverse', name: 'Alpine Reverse', subtitle: 'Inverted Elevation • Canyon Plunge', lengthKm: 15.3, climbMeters: 241 },
  { id: 'midnight_cavern', name: 'Midnight Ice Cave', subtitle: 'Bioluminescent Cave • Falling Icicles', lengthKm: 14.2, climbMeters: 139 },
  { id: 'caldera_glacier', name: 'Caldera & Glacier', subtitle: 'Molten Updrafts • Magma Bombs', lengthKm: 15.6, climbMeters: 253 },
];

const WEAPONS_GUIDE = [
  { id: 'SNOWBALL', code: 'MOD-01', name: 'Cryo Cannon', ammo: '3 SHOTS', desc: 'Rapid forward cryo rounds dealing 35 DMG and knocking rivals into snowbanks.' },
  { id: 'ICICLE', code: 'MOD-02', name: 'Cryo-EMP Lock', ammo: '1 LOCK', desc: 'Locks onto the racer ahead, cutting speed and freezing wheels into square ice cubes.' },
  { id: 'AVALANCHE', code: 'MOD-03', name: 'Avalanche Strike', ammo: '1 STRIKE', desc: 'Launches an arcing snow-boulder ahead down the highway and cracks the Frozen Lake.' },
  { id: 'SHARDS', code: 'MOD-04', name: 'Frost Jammer', ammo: '2 BLASTS', desc: 'Five-shard ice shockwave built for side-by-side corner overtakes.' },
  { id: 'YETI_PLOW', code: 'MOD-05', name: 'Yeti Turbo Ram', ammo: '4.5S RAM', desc: 'Overdrive nitro + snowplow armor. Slamming any rival triggers an instant Takedown.' },
  { id: 'ICE_MINE', code: 'MOD-06', name: 'Ice Spike Strip', ammo: '2 STRIPS', desc: 'Drops a lane-wide black-ice spike strip behind you to spin out and freeze chasers.' },
  { id: 'SHIELD', code: 'MOD-07', name: 'Cryo-Flare Shield', ammo: '4.5S FLARE', desc: 'Deflects locked Cryo-EMP missiles on trigger and blocks rams, mines, and hits for 4.5s.' },
  { id: 'CRYO_SHATTER', code: 'COMBO-08', name: 'Cryo-Shatter 2X', ammo: 'COMBO KO', desc: 'Ramming a rival with frozen square ice tires deals double Slam or instant Yeti KO damage.' },
];

const ACHIEVEMENT_LABELS = {
  PACIFIST_PODIUM: 'Pacifist Podium',
  HAT_TRICK_LAP: '3 KOs / 1 Lap',
  AVALANCHE_SURVIVOR: 'Avalanche Survivor',
};

function formatRaceTime(ms) {
  if (!ms) return '—';
  const sec = ms / 1000;
  const m = Math.floor(sec / 60);
  const rem = (sec % 60).toFixed(1).padStart(4, '0');
  return `${m}:${rem}`;
}

export function Lobby() {
  const navigate = useNavigate();
  const showcaseMountRef = useRef(null);
  const showcaseRef = useRef(null);

  const [playerName, setPlayerName] = useState(() => localStorage.getItem('bbf_callsign') || 'Racer 1');
  const [kartColor, setKartColor] = useState(LIVERY_COLORS[0].hex);
  const [kartSpec, setKartSpec] = useState('interceptor');
  const [gameMode, setGameMode] = useState('pursuit');
  const [trackId, setTrackId] = useState('alpine_pass');
  const [tracks, setTracks] = useState(DEFAULT_TRACKS);
  const [sessionMode, setSessionMode] = useState('solo'); // solo | quick | multi
  const [botCount, setBotCount] = useState(5);
  const [totalLaps, setTotalLaps] = useState(3);
  const [difficulty, setDifficulty] = useState('normal');

  const [profile, setProfile] = useState(null);
  const [dailyInfo, setDailyInfo] = useState(null);
  const [boardTab, setBoardTab] = useState('global'); // global | daily
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState(() => loadSettings());
  const [rebindingKey, setRebindingKey] = useState(null);

  const [joinCode, setJoinCode] = useState('');
  const [createdCode, setCreatedCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [leaderboard, setLeaderboard] = useState({ items: [], source: 'local' });
  const [cloudHealth, setCloudHealth] = useState(null);
  const [audioStatus, setAudioStatus] = useState(() => soundFX.getStatus());

  const activeSpec = PURSUIT_SPECS.find((s) => s.id === kartSpec) || PURSUIT_SPECS[0];
  const activeTrack = tracks.find((t) => t.id === trackId) || tracks[0];
  const activePerk = profile?.selectedPerks?.[kartSpec] || activeSpec.perks[0].id;
  const activeTrail = profile?.selectedTrail || 'standard';

  useEffect(() => {
    soundFX.setVolumes(settings);
  }, [settings]);

  useEffect(() => {
    const unsub = soundFX.subscribe(setAudioStatus);
    soundFX.startLobbyMusic('lobby');
    setAudioStatus(soundFX.getStatus());
    return () => {
      unsub();
      soundFX.stopLobbyMusic();
    };
  }, []);

  useEffect(() => {
    fetch(`${getApiBase()}/api/tracks`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.tracks?.length) setTracks(d.tracks);
      })
      .catch(() => {});

    fetch(`${getApiBase()}/api/leaderboard?limit=10`)
      .then((r) => (r.ok ? r.json() : { items: [], source: 'local' }))
      .then((data) => setLeaderboard(data))
      .catch(() => {});

    fetch(`${getApiBase()}/api/daily`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setDailyInfo(d);
      })
      .catch(() => {});

    fetch(`${getApiBase()}/health`)
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => {
        if (h) setCloudHealth(h);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    localStorage.setItem('bbf_callsign', playerName);
    const t = setTimeout(() => {
      fetch(`${getApiBase()}/api/profile/${encodeURIComponent(playerName.trim() || 'Racer')}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((p) => {
          if (p) setProfile(p);
        })
        .catch(() => {});
    }, 280);
    return () => clearTimeout(t);
  }, [playerName]);

  useEffect(() => {
    if (!rebindingKey) return undefined;
    const onKey = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const updated = {
        ...settings,
        keys: { ...settings.keys, [rebindingKey]: e.code },
      };
      setSettings(saveSettings(updated));
      setRebindingKey(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [rebindingKey, settings]);

  useEffect(() => {
    if (!showcaseMountRef.current) return undefined;
    const mountEl = showcaseMountRef.current;
    const showcase = new KartShowcase3D(mountEl, LIVERY_COLORS[0].hex, 'interceptor');
    showcaseRef.current = showcase;
    const onResize = () => showcase.resize();
    window.addEventListener('resize', onResize);

    let observer = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const visible = entries[0]?.isIntersecting ?? true;
          showcase.setPaused(!visible);
        },
        { threshold: 0.05 }
      );
      observer.observe(mountEl);
    }

    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', onResize);
      showcase.dispose();
      showcaseRef.current = null;
    };
  }, []);

  useEffect(() => {
    showcaseRef.current?.setColor(kartColor);
  }, [kartColor]);

  useEffect(() => {
    showcaseRef.current?.setSpec(kartSpec);
  }, [kartSpec]);

  function handleToggleAudio() {
    if (audioStatus.muted) {
      soundFX.setMuted(false);
      soundFX.startLobbyMusic('lobby');
      return;
    }
    if (!audioStatus.unlocked) {
      soundFX.unlock();
      soundFX.startLobbyMusic('lobby');
      return;
    }
    soundFX.setMuted(true);
  }

  function updatePref({ nextTrail, nextPerk }) {
    const nextPerks = nextPerk
      ? { ...(profile?.selectedPerks || {}), [kartSpec]: nextPerk }
      : profile?.selectedPerks;
    const trail = nextTrail || activeTrail;
    fetch(`${getApiBase()}/api/profile/${encodeURIComponent(playerName.trim() || 'Racer')}/prefs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selectedTrail: trail, selectedPerks: nextPerks }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => {
        if (p) setProfile(p);
      })
      .catch(() => {});
  }

  function buildArenaUrl(code, extra = {}) {
    const params = new URLSearchParams({
      name: playerName.trim() || 'Racer',
      color: kartColor,
      spec: kartSpec,
      mode: extra.mode || gameMode,
      track: extra.trackId || trackId,
      perk: activePerk,
      trail: activeTrail,
      difficulty,
    });
    return `/arena/${code}?${params.toString()}`;
  }

  async function handlePlaySolo() {
    soundFX.unlock();
    setError('');
    setCreating(true);
    try {
      const res = await fetch(`${getApiBase()}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botCount, totalLaps, difficulty, mode: gameMode, trackId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start race.');
      navigate(buildArenaUrl(data.roomCode, { mode: data.mode, trackId: data.trackId }));
    } catch (err) {
      setError(err.message);
      setCreating(false);
    }
  }

  async function handleQuickMatch() {
    soundFX.unlock();
    setError('');
    setCreating(true);
    try {
      const res = await fetch(`${getApiBase()}/api/matchmaking`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: gameMode, trackId, difficulty, totalLaps }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Quick match failed.');
      navigate(buildArenaUrl(data.roomCode, { mode: data.mode, trackId: data.trackId }));
    } catch (err) {
      setError(err.message);
      setCreating(false);
    }
  }

  async function handleCreateRoom() {
    soundFX.unlock();
    setError('');
    setCreating(true);
    try {
      const res = await fetch(`${getApiBase()}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botCount: 5, totalLaps, difficulty, mode: gameMode, trackId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create room.');
      setCreatedCode(data.roomCode);
      setJoinCode(data.roomCode);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  function handleJoinRoom() {
    soundFX.unlock();
    const target = String(joinCode || createdCode).trim().toUpperCase();
    if (target.length !== 4) {
      setError('Enter a 4-character room code first.');
      return;
    }
    navigate(buildArenaUrl(target));
  }

  function handleCopyCode() {
    if (!createdCode) return;
    navigator.clipboard?.writeText(createdCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  const displayedItems = boardTab === 'daily' ? dailyInfo?.leaderboard?.items || [] : leaderboard.items || [];
  const unlockedSet = new Set(profile?.unlockedLiveries || LIVERY_COLORS.slice(0, 6).map((c) => c.hex));
  const unlockedTrails = new Set(profile?.unlockedTrails || ['standard']);

  return (
    <div className="garage-page">
      <header className="pit-header">
        <div className="container pit-header__inner">
          <Link to="/" className="pit-brand">
            <span className="pit-brand__bay mono">BAY 07</span>
            <span className="pit-brand__name">Box, Box, Freeze!</span>
            <span className="pit-brand__sub mono">WINTER WORKS PADDOCK</span>
          </Link>

          <nav className="pit-nav" aria-label="Primary">
            <a href="#bay" className="pit-nav__link mono">01 SERVICE BAY</a>
            <a href="#armory" className="pit-nav__link mono">02 TECH RACK</a>
            <a href="#leaderboard" className="pit-nav__link mono">03 TIMING</a>
            <button
              type="button"
              className="pit-audio-btn mono"
              onClick={() => setShowSettings(true)}
            >
              SETTINGS
            </button>
            <button
              type="button"
              className={`pit-audio-btn mono ${
                audioStatus.muted ? 'is-muted' : audioStatus.musicPlaying ? 'is-playing' : 'is-standby'
              }`}
              onClick={handleToggleAudio}
            >
              {audioStatus.musicPlaying ? (
                <span className="audio-eq" aria-hidden="true"><span /><span /><span /></span>
              ) : (
                <span className="pit-audio-dot" aria-hidden="true" />
              )}
              <span>{audioStatus.muted ? 'AUDIO OFF' : audioStatus.musicPlaying ? 'MUSIC ON' : 'PLAY MUSIC'}</span>
            </button>
            <button type="button" className="btn btn--sm btn--steel" onClick={handleQuickMatch} disabled={creating}>
              Quick Match
            </button>
          </nav>
        </div>
      </header>

      <main>
        <section id="bay" className="workbench-section">
          <div className="container workbench-grid">
            {/* Left: Interactive 3D Service Bay & Track Selector */}
            <div className="bay-viewport">
              <div className="bay-topbar">
                <div className="bay-topbar__left">
                  <span className="bay-status-led" aria-hidden="true" />
                  <span className="mono bay-id">SERVICE BAY 07 // {activeTrack.name.toUpperCase()}</span>
                </div>
                <div className="bay-topbar__right mono">
                  <span>DRAG TO ROTATE</span>
                  <span className="bay-spec-stamp">{activeSpec.name.toUpperCase()}</span>
                </div>
              </div>

              <div
                ref={showcaseMountRef}
                className="bay-stage"
                aria-label="Interactive 3D winter racing kart in service bay"
              />

              {/* Track Selection Strip */}
              <div className="track-strip" role="radiogroup" aria-label="Select race track">
                {tracks.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    role="radio"
                    aria-checked={trackId === tr.id}
                    disabled={gameMode === 'daily'}
                    className={`track-chip ${trackId === tr.id ? 'is-active' : ''}`}
                    onClick={() => setTrackId(tr.id)}
                  >
                    <span className="track-chip__name">{tr.name}</span>
                    <span className="track-chip__meta mono">{tr.lengthKm}KM • +{tr.climbMeters}M</span>
                  </button>
                ))}
              </div>

              <div className="bay-dyno-strip">
                <div className="dyno-cell">
                  <div className="dyno-cell__head mono"><span>TOP SPEED</span><strong>{activeSpec.speedLabel}</strong></div>
                  <div className="dyno-track"><div className="dyno-fill dyno-fill--amber" style={{ width: `${activeSpec.speed}%` }} /></div>
                </div>
                <div className="dyno-cell">
                  <div className="dyno-cell__head mono"><span>NITRO CHARGE</span><strong>{activeSpec.nitroLabel}</strong></div>
                  <div className="dyno-track"><div className="dyno-fill dyno-fill--orange" style={{ width: `${activeSpec.nitro}%` }} /></div>
                </div>
                <div className="dyno-cell">
                  <div className="dyno-cell__head mono"><span>ARMOR PLATE</span><strong>{activeSpec.armorLabel}</strong></div>
                  <div className="dyno-track"><div className="dyno-fill dyno-fill--ok" style={{ width: `${activeSpec.armor}%` }} /></div>
                </div>
              </div>

              <div className="bay-footer">
                <div className="keyhints-row mono">
                  <span><span className="kbd">{formatKeyCode(settings.keys.throttle)}</span> GAS</span>
                  <span><span className="kbd">{formatKeyCode(settings.keys.drift)}</span> DRIFT</span>
                  <span><span className="kbd">{formatKeyCode(settings.keys.nitro)}</span> NITRO</span>
                  <span><span className="kbd">{formatKeyCode(settings.keys.fire)}</span> FIRE</span>
                  <span><span className="kbd">{formatKeyCode(settings.keys.drop)}</span> DROP</span>
                  <span><span className="kbd">1-4</span> CHAT</span>
                </div>
                {profile ? (
                  <span className="bay-rule-note mono">
                    CAREER: {profile.wins}W • {profile.podiums} POD • {profile.kills} KO • ACH {profile.achievements?.length || 0}/3
                  </span>
                ) : (
                  <span className="bay-rule-note mono">GAMEPAD + KEY REMAP READY</span>
                )}
              </div>
            </div>

            {/* Right: Pit-Wall Chassis, Mode & Progression Rack */}
            <aside className="tuning-rack" aria-label="Chassis configuration and race setup">
              <div className="rack-head">
                <div>
                  <span className="mono rack-kicker">PIT WALL // ENTRY SPEC</span>
                  <h1 className="rack-title">Configure Chassis</h1>
                </div>
                <span className="mono rack-laps-tag">
                  {gameMode === 'daily' && dailyInfo?.challenge ? `DAILY • ${dailyInfo.challenge.dateKey}` : `${activeTrack.lengthKm} KM`}
                </span>
              </div>

              <div className="rack-row">
                <label className="field-label">
                  Driver callsign
                  <input
                    className="field-input"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    maxLength={18}
                    placeholder="Racer 1"
                  />
                </label>

                <div className="field-label">
                  <span>Paint booth (Unlockables)</span>
                  <div className="livery-swatches" role="radiogroup" aria-label="Select kart paint">
                    {LIVERY_COLORS.map((c) => {
                      const locked = c.unlockHint && !unlockedSet.has(c.hex);
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          disabled={locked}
                          className={`swatch-btn ${kartColor === c.hex ? 'is-selected' : ''} ${locked ? 'is-locked' : ''}`}
                          style={{ background: c.hex }}
                          onClick={() => setKartColor(c.hex)}
                          aria-label={locked ? `${c.name} (Locked: ${c.unlockHint})` : c.name}
                          title={locked ? `${c.name} — Unlock at ${c.unlockHint}` : c.name}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="field-label">
                <span>Pursuit chassis spec &amp; class perk</span>
                <div className="spec-grid" role="radiogroup" aria-label="Select pursuit spec">
                  {PURSUIT_SPECS.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      role="radio"
                      aria-checked={kartSpec === sp.id}
                      className={`spec-card ${kartSpec === sp.id ? 'is-active' : ''}`}
                      onClick={() => setKartSpec(sp.id)}
                    >
                      <span className="spec-card__title">{sp.name}</span>
                      <span className="spec-card__tag mono">{sp.tag}</span>
                    </button>
                  ))}
                </div>
                <div className="chip-group" style={{ marginTop: 4 }}>
                  {activeSpec.perks.map((pk) => (
                    <button
                      key={pk.id}
                      type="button"
                      className={`chip-btn ${activePerk === pk.id ? 'is-active' : ''}`}
                      onClick={() => updatePref({ nextPerk: pk.id })}
                    >
                      {pk.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field-label">
                <span>Boost trail FX</span>
                <div className="chip-group">
                  {TRAIL_OPTIONS.map((tr) => {
                    const locked = tr.hint && !unlockedTrails.has(tr.id);
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        disabled={locked}
                        className={`chip-btn ${activeTrail === tr.id ? 'is-active' : ''}`}
                        onClick={() => updatePref({ nextTrail: tr.id })}
                        title={locked ? `Unlock at ${tr.hint}` : tr.name}
                      >
                        {tr.name}{locked ? ` (${tr.hint})` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="field-label">
                <span>Race mode</span>
                <div className="mode-grid">
                  {GAME_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`chip-btn ${gameMode === m.id ? 'is-active' : ''}`}
                      onClick={() => {
                        setGameMode(m.id);
                        if (m.id === 'daily' && dailyInfo?.challenge) {
                          setTrackId(dailyInfo.challenge.trackId);
                          setDifficulty(dailyInfo.challenge.difficulty);
                        }
                      }}
                      title={m.desc}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mode-tabs" role="tablist" aria-label="Session queue">
                {[
                  { id: 'solo', label: 'Solo Grid' },
                  { id: 'quick', label: 'Quick Match' },
                  { id: 'multi', label: 'Room Code' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={sessionMode === t.id}
                    className={`mode-tab ${sessionMode === t.id ? 'is-active' : ''}`}
                    onClick={() => {
                      setSessionMode(t.id);
                      setError('');
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {sessionMode !== 'multi' ? (
                <>
                  <div className="match-options">
                    <div className="field-label">
                      <span>AI Difficulty</span>
                      <div className="chip-group">
                        {['easy', 'normal', 'hard'].map((d) => (
                          <button
                            key={d}
                            type="button"
                            className={`chip-btn ${difficulty === d ? 'is-active' : ''}`}
                            onClick={() => setDifficulty(d)}
                          >
                            {d[0].toUpperCase() + d.slice(1)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="field-label">
                      <span>{gameMode === 'takedown' ? 'Target KOs' : 'Distance'}</span>
                      <div className="chip-group">
                        {[2, 3].map((laps) => (
                          <button
                            key={laps}
                            type="button"
                            disabled={gameMode === 'takedown' || gameMode === 'daily'}
                            className={`chip-btn ${totalLaps === laps ? 'is-active' : ''}`}
                            onClick={() => setTotalLaps(laps)}
                          >
                            {gameMode === 'takedown' ? '5 KOs' : `${laps} Laps`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn--ignition"
                    onClick={sessionMode === 'quick' ? handleQuickMatch : handlePlaySolo}
                    disabled={creating}
                  >
                    {creating
                      ? 'Lining Up Grid…'
                      : sessionMode === 'quick'
                        ? `Find Public ${GAME_MODES.find((g) => g.id === gameMode)?.name} →`
                        : `Ignite ${GAME_MODES.find((g) => g.id === gameMode)?.name} →`}
                  </button>
                </>
              ) : (
                <>
                  {createdCode ? (
                    <div className="room-banner" role="status">
                      <div>
                        <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>PIT ROOM CODE</div>
                        <div className="room-banner__code mono">{createdCode}</div>
                      </div>
                      <button type="button" className="btn btn--sm btn--ghost" onClick={handleCopyCode}>
                        {copied ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                  ) : null}

                  <label className="field-label">
                    Room code (4 characters)
                    <input
                      className="field-input field-input--code mono"
                      placeholder="K7MX"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                    />
                  </label>

                  <div className="deck-actions">
                    <button type="button" className="btn btn--steel" onClick={handleCreateRoom} disabled={creating}>Create Room</button>
                    <button type="button" className="btn btn--ignition" onClick={handleJoinRoom}>Join Grid →</button>
                  </div>
                </>
              )}

              {error ? <div className="error-line" role="alert">{error}</div> : null}
            </aside>
          </div>
        </section>

        <section id="armory" className="section-block">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="mono section-kicker">02 // WEAPON &amp; DEFENSE MODULES</span>
                <h2>Pursuit Tech Rack</h2>
                <p className="section-head__sub">
                  Item weights dynamically adapt to race standing. Trigger Flare Shields against Cryo-EMP locks and chain Cryo-Shatter slams for instant Takedowns.
                </p>
              </div>
            </div>

            <div className="weapon-grid">
              {WEAPONS_GUIDE.map((w) => (
                <div key={w.id} className="weapon-card">
                  <div className="weapon-card__head">
                    <div className="weapon-card__titlegroup">
                      <div className="weapon-card__icon"><WeaponIcon weapon={w.id} size={22} /></div>
                      <span className="mono weapon-card__code">{w.code}</span>
                    </div>
                    <span className="weapon-card__ammo mono">{w.ammo}</span>
                  </div>
                  <h3>{w.name}</h3>
                  <p>{w.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="leaderboard" className="section-block">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="mono section-kicker">03 // TIMING TOWER &amp; ACHIEVEMENTS</span>
                <h2>Circuit Records</h2>
                <p className="section-head__sub">
                  {dailyInfo?.challenge ? `Today's Seed (${dailyInfo.challenge.dateKey}): ${dailyInfo.challenge.trackName} • ${dailyInfo.challenge.mode.toUpperCase()} (${dailyInfo.challenge.difficulty.toUpperCase()})` : 'Global & Daily Seeded Records'}
                </p>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                <span className="bay-spec-stamp mono">
                  {cloudHealth?.dynamoEnabled || leaderboard.source === 'dynamodb'
                    ? `AWS DYNAMODB • ${(cloudHealth?.region || 'ap-southeast-2').toUpperCase()}`
                    : 'LOCAL JSON MODE'}
                </span>
                <div className="chip-group" style={{ minWidth: 240 }}>
                  <button type="button" className={`chip-btn ${boardTab === 'global' ? 'is-active' : ''}`} onClick={() => setBoardTab('global')}>
                    All-Time
                  </button>
                  <button type="button" className={`chip-btn ${boardTab === 'daily' ? 'is-active' : ''}`} onClick={() => setBoardTab('daily')}>
                    Daily Seed
                  </button>
                </div>
              </div>
            </div>

            {profile?.achievements?.length > 0 ? (
              <div className="ach-strip" style={{ marginBottom: 14 }}>
                {profile.achievements.map((a) => (
                  <span key={a} className="bay-spec-stamp mono">★ {ACHIEVEMENT_LABELS[a] || a}</span>
                ))}
              </div>
            ) : null}

            <div className="table-shell">
              {displayedItems.length > 0 ? (
                <table className="timing-table">
                  <thead>
                    <tr>
                      <th>Pos</th>
                      <th>Driver</th>
                      <th>Mode / Track</th>
                      <th>Finish</th>
                      <th>Race Time</th>
                      <th>Takedowns</th>
                      <th>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedItems.map((item, idx) => (
                      <tr key={item.sk || idx} className={idx === 0 ? 'is-current' : ''}>
                        <td className="mono">P{idx + 1}</td>
                        <td>{item.playerName || item.winnerName}</td>
                        <td className="mono">{(item.mode || 'pursuit').toUpperCase()} • {(item.trackId || 'alpine_pass').replace('_', ' ')}</td>
                        <td className="mono">{item.position ? `P${item.position}` : '—'}</td>
                        <td className="mono">{formatRaceTime(item.finishTimeMs)}</td>
                        <td className="mono">{item.kills}</td>
                        <td className="mono">{item.score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="empty-well">
                  <div>
                    <h3>No Timing Sheets Recorded Yet</h3>
                    <p>Clock a race finish on {activeTrack.name} to post the first benchmark.</p>
                  </div>
                  <button type="button" className="btn btn--ignition" onClick={handlePlaySolo}>Run Timed Session →</button>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      {showSettings ? (
        <div className="overlay-scrim" onClick={() => setShowSettings(false)}>
          <div className="overlay-box garage-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="rack-head">
              <div>
                <span className="mono rack-kicker">PADDOCK SYSTEM PREFERENCES</span>
                <h2>Graphics, Audio &amp; Keybindings</h2>
              </div>
              <button type="button" className="btn btn--sm btn--steel" onClick={() => setShowSettings(false)}>Done</button>
            </div>

            <div className="field-label">
              <span>Graphics Quality</span>
              <div className="chip-group">
                {['low', 'medium', 'high'].map((q) => (
                  <button
                    key={q}
                    type="button"
                    className={`chip-btn ${settings.graphics === q ? 'is-active' : ''}`}
                    onClick={() => setSettings(saveSettings({ ...settings, graphics: q }))}
                  >
                    {q.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-sliders">
              {[
                { key: 'masterVol', label: 'Master Volume' },
                { key: 'musicVol', label: 'Music Volume' },
                { key: 'sfxVol', label: 'Engine & SFX Volume' },
              ].map((s) => (
                <label key={s.key} className="field-label">
                  <span>{s.label}: {Math.round(settings[s.key] * 100)}%</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings[s.key]}
                    onChange={(e) => setSettings(saveSettings({ ...settings, [s.key]: Number(e.target.value) }))}
                  />
                </label>
              ))}
            </div>

            <div className="field-label">
              <span>Click Any Action to Remap Keyboard Control</span>
              <div className="controls-grid">
                {Object.entries(settings.keys).map(([act, code]) => (
                  <button
                    key={act}
                    type="button"
                    className={`control-row control-row--btn ${rebindingKey === act ? 'is-listening' : ''}`}
                    onClick={() => setRebindingKey(act)}
                  >
                    <span style={{ textTransform: 'uppercase' }}>{act}</span>
                    <span className="kbd">{rebindingKey === act ? 'PRESS KEY…' : formatKeyCode(code)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <footer className="site-footer">
        <div className="container footer-inner">
          <span className="mono">BOX, BOX, FREEZE! // WINTER WORKS BAY 07</span>
          <span className="mono">4 CIRCUITS • 6 MODES • PERSISTENT CALLSIGN PROFILES</span>
        </div>
      </footer>
    </div>
  );
}
