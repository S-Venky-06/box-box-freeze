import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getApiBase } from '../hooks/useGameSocket.js';
import { PodiumScene3D } from '../engine/arenaRenderer3D.js';

function formatRaceTime(ms) {
  if (!ms) return '—';
  const sec = ms / 1000;
  const m = Math.floor(sec / 60);
  const rem = (sec % 60).toFixed(1).padStart(4, '0');
  return `${m}:${rem}`;
}

export function Scorecard() {
  const { code } = useParams();
  const navigate = useNavigate();
  const roomCode = (code || '').toUpperCase();
  const podiumRef = useRef(null);
  const [matchResult, setMatchResult] = useState(null);
  const [leaderboard, setLeaderboard] = useState({ items: [], source: 'local' });

  useEffect(() => {
    if (roomCode) {
      fetch(`${getApiBase()}/api/rooms/${roomCode}/result`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => setMatchResult(data))
        .catch(() => {});
    }
    fetch(`${getApiBase()}/api/leaderboard?limit=10`)
      .then((r) => (r.ok ? r.json() : { items: [], source: 'local' }))
      .then((data) => setLeaderboard(data))
      .catch(() => {});
  }, [roomCode]);

  const fallbackMatch = leaderboard.items?.find((item) => item.roomCode === roomCode);
  const standings = matchResult?.standings || fallbackMatch?.standings || [];
  const podium = standings.slice(0, 3);

  useEffect(() => {
    if (!podiumRef.current || podium.length === 0) return undefined;
    const scene = new PodiumScene3D(podiumRef.current, podium);
    return () => scene.dispose();
  }, [podium.length, roomCode]);

  const progEntries = Object.values(matchResult?.progressionUpdates || {});

  return (
    <div className="garage-page">
      <header className="pit-header">
        <div className="container pit-header__inner">
          <Link to="/" className="pit-brand">
            <span className="pit-brand__bay mono">PODIUM</span>
            <span className="pit-brand__name">Box, Box, Freeze!</span>
            <span className="pit-brand__sub mono">OFFICIAL TIMING &amp; CEREMONY</span>
          </Link>
          <nav className="pit-nav" aria-label="Scorecard">
            <Link to="/" className="pit-nav__link mono">RETURN TO BAY 07</Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="section-block" style={{ borderTop: 0 }}>
          <div className="container">
            <div className="section-head">
              <div>
                <span className="mono section-kicker">
                  ROOM {roomCode || 'CIRCUIT'} // {(matchResult?.mode || 'PURSUIT').toUpperCase()}
                </span>
                <h1>Top 3 Podium &amp; Timing Sheet</h1>
              </div>
              {matchResult?.teamScores ? (
                <span className="bay-spec-stamp mono">
                  WORKS ORANGE {matchResult.teamScores.orange} — {matchResult.teamScores.blue} CRYO BLUE
                </span>
              ) : (
                <span className="section-head__sub mono">
                  {leaderboard.source === 'dynamodb' ? 'DYNAMODB TIMING' : 'LOCAL TIMING'}
                </span>
              )}
            </div>

            {podium.length > 0 ? (
              <div className="podium-3d-shell" ref={podiumRef} aria-label="3D Winner Podium Ceremony" />
            ) : null}

            {progEntries.some((p) => p.unlockedAchievements?.length || p.newUnlocks?.length) ? (
              <div className="ach-strip" style={{ marginBottom: 18 }}>
                {progEntries.flatMap((p) => [
                  ...(p.unlockedAchievements || []).map((a) => (
                    <span key={`ach-${a}`} className="bay-spec-stamp mono">★ UNLOCKED ACHIEVEMENT: {a}</span>
                  )),
                  ...(p.newUnlocks || []).map((u) => (
                    <span key={`u-${u}`} className="bay-spec-stamp mono">NEW UNLOCK: {u}</span>
                  )),
                ])}
              </div>
            ) : null}

            {podium.length > 0 ? (
              <div className="podium-grid">
                {podium.map((row, idx) => (
                  <div key={row.id || idx} className={`podium-card podium-card--${idx + 1}`}>
                    <div className="podium-rank mono">
                      P{idx + 1} WINNER • {idx === 0 ? 'GOLD' : idx === 1 ? 'SILVER' : 'BRONZE'}
                    </div>
                    <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {row.color ? <span className="hud-dot" style={{ background: row.color, width: 12, height: 12 }} /> : null}
                      {row.name}
                    </h3>
                    <div className="podium-stats mono">
                      <span><strong>{formatRaceTime(row.finishTimeMs)}</strong> TIME</span>
                      <span><strong>{row.kills}</strong> KO</span>
                      <span><strong>{row.damageDealt}</strong> DMG</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="table-shell">
              {standings.length > 0 ? (
                <table className="timing-table">
                  <thead>
                    <tr>
                      <th>Pos</th>
                      <th>Driver</th>
                      <th>Status</th>
                      <th>Finish Time</th>
                      <th>Best Lap</th>
                      <th>Takedowns</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((row, idx) => (
                      <tr key={row.id || idx} className={!row.isBot ? 'is-current' : ''}>
                        <td className="mono">P{idx + 1}</td>
                        <td>{row.name}{row.team ? ` [${row.team.toUpperCase()}]` : ''}</td>
                        <td>{row.eliminated ? 'Cut (Eliminated)' : row.isWinner ? '🏆 Podium Winner' : row.isBot ? 'AI Rival' : 'Finished'}</td>
                        <td className="mono">{formatRaceTime(row.finishTimeMs)}</td>
                        <td className="mono">{formatRaceTime(row.bestLapMs)}</td>
                        <td className="mono">{row.kills}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="empty-well">
                  <div>
                    <h3>No Timing Sheet Found</h3>
                    <p>Finish a pursuit race in this room to inspect the full timing sheet and 3D ceremony.</p>
                  </div>
                </div>
              )}
            </div>

            <div className="scorecard-actions" style={{ marginTop: 24 }}>
              <button type="button" className="btn btn--ignition" onClick={() => navigate('/')}>Return to Garage Bay</button>
              {roomCode ? (
                <button type="button" className="btn btn--steel" onClick={() => navigate(`/arena/${roomCode}`)}>Re-Grid Race</button>
              ) : null}
            </div>
          </div>
        </section>

        <section className="section-block">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="mono section-kicker">ALL-TIME RANKINGS</span>
                <h2>Paddock Timing Leaders</h2>
              </div>
            </div>

            <div className="table-shell">
              <table className="timing-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Driver</th>
                    <th>Finish</th>
                    <th>Race Time</th>
                    <th>Takedowns</th>
                    <th>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {(leaderboard.items || []).map((item, idx) => (
                    <tr key={item.sk || idx} className={item.roomCode === roomCode ? 'is-current' : ''}>
                      <td className="mono">#{idx + 1}</td>
                      <td>{item.playerName || item.winnerName}</td>
                      <td className="mono">{item.position ? `P${item.position}` : '—'}</td>
                      <td className="mono">{formatRaceTime(item.finishTimeMs)}</td>
                      <td className="mono">{item.kills}</td>
                      <td className="mono">{item.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
