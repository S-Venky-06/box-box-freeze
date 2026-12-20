import React, { useEffect } from 'react';
import { Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import { Lobby } from './pages/Lobby.jsx';
import { ArenaView } from './pages/ArenaView.jsx';
import { Scorecard } from './pages/Scorecard.jsx';
import { getApiBase } from './hooks/useGameSocket.js';
import { soundFX } from './engine/soundFX.js';

function SoloLauncher() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    let cancelled = false;
    fetch(`${getApiBase()}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ botCount: 5 }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const code = data?.roomCode || Math.random().toString(36).slice(2, 6).toUpperCase();
        const qs = searchParams.toString();
        navigate(`/arena/${code}${qs ? `?${qs}` : ''}`, { replace: true });
      })
      .catch(() => {
        if (!cancelled) navigate('/', { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, searchParams]);

  return (
    <div className="solo-loading">
      <div className="solo-loading__card">Launching private winter arena…</div>
    </div>
  );
}

export default function App() {
  useEffect(() => {
    const onFirstGesture = (e) => {
      if (e?.target?.closest?.('.pit-audio-btn')) return;
      if (!soundFX.muted) {
        soundFX.unlock();
      }
    };

    const onDocumentClick = (e) => {
      const target = e.target?.closest?.('button, a.pit-nav__link, a.pit-brand, [role="tab"], [role="radio"]');
      if (!target || target.disabled || target.dataset?.sfx === 'none') return;

      if (
        target.dataset?.sfx === 'ignite' ||
        target.classList.contains('btn--ignition') ||
        target.classList.contains('btn--primary')
      ) {
        soundFX.playUiClick('ignite');
      } else if (target.dataset?.sfx === 'spec' || target.classList.contains('spec-card')) {
        soundFX.playUiClick('spec');
      } else if (
        target.dataset?.sfx === 'chip' ||
        target.classList.contains('swatch-btn') ||
        target.classList.contains('chip-btn') ||
        target.classList.contains('mode-tab')
      ) {
        soundFX.playUiClick('chip');
      } else {
        soundFX.playUiClick('click');
      }
    };

    document.addEventListener('pointerdown', onFirstGesture, { passive: true });
    document.addEventListener('keydown', onFirstGesture, { passive: true });
    document.addEventListener('click', onDocumentClick);
    return () => {
      document.removeEventListener('pointerdown', onFirstGesture);
      document.removeEventListener('keydown', onFirstGesture);
      document.removeEventListener('click', onDocumentClick);
    };
  }, []);

  return (
    <Routes>
      <Route path="/" element={<Lobby />} />
      <Route path="/solo" element={<SoloLauncher />} />
      <Route path="/arena/:code" element={<ArenaView />} />
      <Route path="/scorecard/:code" element={<Scorecard />} />
      <Route path="*" element={<Lobby />} />
    </Routes>
  );
}
