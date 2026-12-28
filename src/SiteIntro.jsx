import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from './i18n';
import './site-intro.css';

const SEEN_KEY = 'manyam-intro-seen';
const PLAY_EVENT = 'manyam-play-intro';
const START_LIMIT_MS = 4000; // Never hold a slow connection on a blank screen.
const PLAY_LIMIT_MS = 7000; // The video is 4 seconds; covers mid-play stalls.
const FADE_MS = 500;

function shouldPlay() {
  const home = ['', '#', '#/'].includes(window.location.hash);
  if (!home || navigator.connection?.saveData) return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  try { return !sessionStorage.getItem(SEEN_KEY); } catch { return true; }
}

// Replays the video on request. The click lets the browser play its sound.
export function playIntro() {
  window.dispatchEvent(new Event(PLAY_EVENT));
}

// Plays once per browser tab, over the home page while it loads underneath.
export default function SiteIntro() {
  const { tr } = useI18n();
  const [phase, setPhase] = useState(() => shouldPlay() ? 'waiting' : 'done');
  const [requested, setRequested] = useState(false);
  const video = useRef(null);
  const active = phase === 'waiting' || phase === 'playing';
  const finish = () => setPhase(current => current === 'done' ? current : 'leaving');

  useEffect(() => {
    const onPlay = () => {
      setRequested(true);
      setPhase(current => current === 'done' ? 'waiting' : current);
    };
    window.addEventListener(PLAY_EVENT, onPlay);
    return () => window.removeEventListener(PLAY_EVENT, onPlay);
  }, []);

  // Silence the home page heartbeat while the video plays with sound, then
  // return keyboard focus to the button that opened it.
  useEffect(() => {
    if (!active || !requested) return;
    const opener = document.querySelector('.launch-intro-button');
    const heartbeat = window.__manyamHeartbeat?.gain?.gain;
    const volume = heartbeat?.value;
    if (heartbeat) heartbeat.value = 0;
    return () => {
      if (heartbeat) heartbeat.value = volume;
      opener?.focus({ preventScroll: true });
    };
  }, [active, requested]);

  useEffect(() => {
    if (phase === 'done') return;
    try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* It will simply play again next time. */ }
    if (phase === 'waiting') {
      // React does not reliably set the muted attribute that autoplay needs.
      const player = video.current;
      player.muted = !requested;
      player.play().catch(() => {
        if (player.muted) return finish();
        player.muted = true; // Sound was blocked: play silently instead.
        return player.play().catch(finish);
      });
    }
    const limit = { waiting: START_LIMIT_MS, playing: PLAY_LIMIT_MS, leaving: FADE_MS }[phase];
    const timer = setTimeout(() => setPhase(phase === 'leaving' ? 'done' : 'leaving'), limit);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (!active) return;
    const onKey = event => { if (event.key === 'Escape') finish(); };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [active]);

  if (phase === 'done') return null;
  return <div className={'site-intro' + (phase === 'leaving' ? ' leaving' : '')} role="dialog" aria-label={tr('Manyam SickleCare AI introduction')}>
    <video ref={video} src="/intro/manyam-intro.mp4" muted={!requested} playsInline preload="auto" aria-hidden="true" tabIndex={-1}
      onPlaying={() => setPhase(current => current === 'waiting' ? 'playing' : current)} onEnded={finish} onError={finish} />
    <button type="button" onClick={finish} autoFocus>{tr('Skip intro')}</button>
  </div>;
}
