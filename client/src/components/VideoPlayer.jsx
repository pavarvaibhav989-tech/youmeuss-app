import { useRef, useEffect, useCallback, useState } from 'react';
import { FilmSlate, WarningCircle } from '@phosphor-icons/react';

const SERVER_URL = (import.meta.env.VITE_API_URL && import.meta.env.VITE_API_URL.trim() !== '')
  ? import.meta.env.VITE_API_URL.trim().replace(/\/$/, '')
  : (import.meta.env.PROD ? 'https://youmeuss-app.onrender.com' : 'http://localhost:3001');

// ─── URL helpers ──────────────────────────────────────────────────────────────

/**
 * Extract YouTube video ID from any YouTube URL format.
 */
function getYouTubeId(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return v;
      const pathMatch = u.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/);
      if (pathMatch) return pathMatch[1];
    }
  } catch { /* not a URL */ }
  // Also try regex for edge cases
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

/**
 * Normalize any video URL to the cleanest form.
 * Strips tracking params from YouTube URLs and prefixes relative upload paths.
 */
function normalizeUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('blob:')) return trimmed;
  if (trimmed.startsWith('/uploads/')) return `${SERVER_URL}${trimmed}`;
  const ytId = getYouTubeId(trimmed);
  if (ytId) return `https://www.youtube.com/watch?v=${ytId}`;
  return trimmed;
}

// ─── YouTube IFrame Player API (singleton loader) ─────────────────────────────

let ytApiLoaded = false;
const ytApiQueue = [];

/**
 * Load the YouTube IFrame Player API script exactly once.
 * Returns a promise that resolves when window.YT is available.
 */
function loadYTApi() {
  return new Promise((resolve) => {
    if (ytApiLoaded && window.YT?.Player) { resolve(); return; }
    ytApiQueue.push(resolve);
    if (!document.getElementById('yt-iframe-api-script')) {
      const tag = document.createElement('script');
      tag.id = 'yt-iframe-api-script';
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        ytApiLoaded = true;
        if (prev) prev();
        ytApiQueue.forEach(r => r());
        ytApiQueue.length = 0;
      };
    }
  });
}

function SyncBadge() {
  return (
    <div style={{
      position: 'absolute', top: '12px', left: '12px', zIndex: 10,
      padding: '4px 12px', borderRadius: '999px',
      background: 'color-mix(in srgb, var(--color-surface-950) 80%, transparent)',
      border: '1px solid color-mix(in srgb, var(--color-rose-500) 30%, transparent)',
      backdropFilter: 'blur(12px)',
      fontSize: '11px', color: 'var(--color-rose-400)',
      fontFamily: 'var(--font-mono)',
      display: 'flex', alignItems: 'center', gap: '6px',
    }}>
      <span style={{
        width: '6px', height: '6px', borderRadius: '50%',
        background: 'var(--color-rose-500)', display: 'inline-block',
        boxShadow: '0 0 6px var(--color-rose-500)',
      }} />
      Syncing…
    </div>
  );
}

/**
 * YouTube player using the official IFrame Player API.
 */
function YouTubeEmbed({ ytId, isPlaying, currentTime, isSyncing, isHost, onPlay, onPause, onSeek }) {
  const wrapperRef = useRef(null);
  const playerRef  = useRef(null);

  const isHostRef      = useRef(isHost);
  const isPlayingRef   = useRef(isPlaying);
  const currentTimeRef = useRef(currentTime);
  const onPlayRef      = useRef(onPlay);
  const onPauseRef     = useRef(onPause);
  const onSeekRef      = useRef(onSeek);
  const lastYtTimeRef  = useRef(0);
  useEffect(() => { isHostRef.current      = isHost;      }, [isHost]);
  useEffect(() => { isPlayingRef.current   = isPlaying;   }, [isPlaying]);
  useEffect(() => { currentTimeRef.current = currentTime; }, [currentTime]);
  useEffect(() => { onPlayRef.current      = onPlay;      }, [onPlay]);
  useEffect(() => { onPauseRef.current     = onPause;     }, [onPause]);
  useEffect(() => { onSeekRef.current      = onSeek;      }, [onSeek]);

  useEffect(() => {
    if (!wrapperRef.current) return;

    wrapperRef.current.innerHTML = '';
    const mount = document.createElement('div');
    wrapperRef.current.appendChild(mount);

    let player;
    let pollTimer;

    loadYTApi().then(() => {
      if (!wrapperRef.current) return;

      player = new window.YT.Player(mount, {
        videoId: ytId,
        width: '100%',
        height: '100%',
        playerVars: { rel: 0, modestbranding: 1 },
        events: {
          onReady() {
            playerRef.current = player;
            const initialTime = currentTimeRef.current;
            if (initialTime != null && initialTime > 0) {
              try {
                player.seekTo(initialTime, true);
                lastYtTimeRef.current = initialTime;
              } catch { /* ignore */ }
            }
            if (!isHostRef.current && isPlayingRef.current) {
              try { player.playVideo(); } catch { /* ignore */ }
            }
            pollTimer = setInterval(() => {
              if (!isHostRef.current || !playerRef.current?.getCurrentTime) return;
              const nowT = playerRef.current.getCurrentTime();
              if (Math.abs(nowT - lastYtTimeRef.current) > 2.5) {
                onSeekRef.current?.(nowT);
              }
              lastYtTimeRef.current = nowT;
            }, 750);
          },
          onStateChange({ data }) {
            if (!isHostRef.current || !playerRef.current) return;
            const YT = window.YT;
            const nowT = playerRef.current.getCurrentTime();
            lastYtTimeRef.current = nowT;
            if (data === YT.PlayerState.PLAYING) {
              onPlayRef.current?.(nowT);
            } else if (data === YT.PlayerState.PAUSED) {
              onPauseRef.current?.(nowT);
            }
          },
        },
      });
    });

    return () => {
      clearInterval(pollTimer);
      playerRef.current = null;
      try { player?.destroy?.(); } catch { /* ignore */ }
    };
  }, [ytId]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p || isHost) return;
    try {
      isPlaying ? p.playVideo() : p.pauseVideo();
    } catch { /* ignore */ }
  }, [isPlaying, isHost]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p || !isSyncing || currentTime == null) return;
    try {
      const diff = Math.abs((p.getCurrentTime?.() ?? 0) - currentTime);
      if (diff > 1.5) p.seekTo(currentTime, true);
    } catch { /* ignore */ }
  }, [currentTime, isSyncing]);

  return (
    <div style={{
      position: 'relative', width: '100%', aspectRatio: '16/9',
      borderRadius: 'var(--radius-xl)', overflow: 'hidden', background: '#000',
      border: '1px solid color-mix(in srgb, white 6%, transparent)',
    }}>
      <div ref={wrapperRef} style={{ position: 'absolute', inset: 0 }} />
      {isSyncing && <SyncBadge />}
    </div>
  );
}

/**
 * Native HTML5 video player for remote server-hosted files.
 */
function FileVideoPlayer({ cleanUrl, isPlaying, currentTime, isSyncing, isHost, onPlay, onPause, onSeek }) {
  const videoRef = useRef(null);
  const [error, setError] = useState(false);
  const lastTimeRef = useRef(0);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (isPlaying && v.paused) v.play().catch(() => {});
    else if (!isPlaying && !v.paused) v.pause();
  }, [isPlaying]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !isSyncing || currentTime == null) return;
    if (Math.abs(v.currentTime - currentTime) > 1) v.currentTime = currentTime;
  }, [currentTime, isSyncing]);

  const handlePlay = useCallback(() => {
    if (isHost) onPlay?.(videoRef.current?.currentTime || 0);
  }, [isHost, onPlay]);

  const handlePause = useCallback(() => {
    if (isHost) onPause?.(videoRef.current?.currentTime || 0);
  }, [isHost, onPause]);

  const handleTimeUpdate = useCallback(() => {
    const t = videoRef.current?.currentTime || 0;
    if (isHost && Math.abs(t - lastTimeRef.current) > 2) onSeek?.(t);
    lastTimeRef.current = t;
  }, [isHost, onSeek]);

  if (error) {
    return (
      <div style={{
        width: '100%', aspectRatio: '16/9',
        background: 'var(--color-surface-900)',
        borderRadius: 'var(--radius-xl)', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        border: '1px solid color-mix(in srgb, var(--color-red-500) 25%, transparent)',
        padding: '24px', textAlign: 'center',
      }}>
        <div style={{
          width: '44px', height: '44px', borderRadius: '12px',
          background: 'color-mix(in srgb, var(--color-red-500) 12%, transparent)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          marginBottom: '12px',
        }}>
          <WarningCircle size={22} color="var(--color-red-500)" weight="fill" />
        </div>
        <p style={{ color: 'var(--color-text-primary)', fontSize: '14px', fontWeight: 600, margin: '0 0 6px' }}>Failed to load video</p>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '12px', maxWidth: '320px', lineHeight: 1.6, margin: 0 }}>
          Could not play this file. Make sure the server is running and the file is MP4 or WebM.
        </p>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '11px', marginTop: '8px', wordBreak: 'break-all', fontFamily: 'var(--font-mono)' }}>{cleanUrl}</p>
      </div>
    );
  }

  return (
    <div style={{
      position: 'relative', width: '100%', aspectRatio: '16/9',
      borderRadius: 'var(--radius-xl)', overflow: 'hidden', background: '#000',
      border: '1px solid color-mix(in srgb, white 6%, transparent)',
    }}>
      <video
        ref={videoRef}
        src={cleanUrl}
        controls
        playsInline
        onPlay={handlePlay}
        onPause={handlePause}
        onTimeUpdate={handleTimeUpdate}
        onError={() => { console.error('[VideoPlayer] Failed to load:', cleanUrl); setError(true); }}
        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'contain' }}
      />
      {isSyncing && <SyncBadge />}
    </div>
  );
}

/**
 * Native HTML5 <video> player for blob URLs from file uploads.
 */
function NativeVideoPlayer({ src, isPlaying, currentTime, isSyncing, isHost, onPlay, onPause, onSeek }) {
  const videoRef = useRef(null);
  const [prevSrc, setPrevSrc] = useState(src);
  const [error, setError] = useState(false);

  if (src !== prevSrc) {
    setPrevSrc(src);
    setError(false);
  }

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (isSyncing && typeof currentTime === 'number' && Math.abs(v.currentTime - currentTime) > 1.5) {
      v.currentTime = currentTime;
    }
    if (!isHost || isSyncing) {
      if (isPlaying && v.paused) v.play().catch(() => {});
      else if (!isPlaying && !v.paused) v.pause();
    }
  }, [isPlaying, currentTime, isSyncing, isHost]);

  if (error) {
    return (
      <div style={{
        width: '100%', aspectRatio: '16/9',
        background: 'var(--color-surface-900)',
        borderRadius: 'var(--radius-xl)', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        border: '1px solid color-mix(in srgb, var(--color-red-500) 25%, transparent)',
        padding: '24px', textAlign: 'center',
      }}>
        <div style={{
          width: '44px', height: '44px', borderRadius: '12px',
          background: 'color-mix(in srgb, var(--color-red-500) 12%, transparent)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          marginBottom: '12px',
        }}>
          <WarningCircle size={22} color="var(--color-red-500)" weight="fill" />
        </div>
        <p style={{ color: 'var(--color-text-primary)', fontSize: '14px', fontWeight: 600, margin: '0 0 6px' }}>Failed to play video</p>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '12px', maxWidth: '320px', lineHeight: 1.6, margin: 0 }}>
          This file format may not be supported by your browser. Try MP4 or WebM.
        </p>
      </div>
    );
  }

  return (
    <div style={{
      position: 'relative', width: '100%', aspectRatio: '16/9',
      borderRadius: 'var(--radius-xl)', overflow: 'hidden', background: '#000',
      border: '1px solid color-mix(in srgb, white 6%, transparent)',
    }}>
      <video
        ref={videoRef}
        src={src}
        controls
        playsInline
        onPlay={() => { if (isHost) onPlay?.(videoRef.current?.currentTime || 0); }}
        onPause={() => { if (isHost) onPause?.(videoRef.current?.currentTime || 0); }}
        onSeeked={() => { if (isHost) onSeek?.(videoRef.current?.currentTime || 0); }}
        onError={() => setError(true)}
        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'contain' }}
      />
      {isSyncing && <SyncBadge />}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function VideoPlayer({
  videoUrl,
  isPlaying,
  currentTime,
  isSyncing,
  isHost,
  onPlay,
  onPause,
  onSeek,
}) {
  const cleanUrl = normalizeUrl(videoUrl);
  const ytId = getYouTubeId(cleanUrl);
  const isBlob = cleanUrl?.startsWith('blob:');

  // ── Empty state ─────────────────────────────────────────────────────────────
  if (!cleanUrl) {
    return (
      <div style={{
        width: '100%',
        aspectRatio: '16/9',
        background: 'var(--color-surface-900)',
        borderRadius: 'var(--radius-xl)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px solid color-mix(in srgb, white 6%, transparent)',
        padding: '2rem',
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Subtle rose radial ambient */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            width: '260px',
            height: '260px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, color-mix(in srgb, var(--color-rose-500) 8%, transparent) 0%, transparent 70%)',
            pointerEvents: 'none',
          }}
        />
        <div style={{
          width: '56px',
          height: '56px',
          borderRadius: '16px',
          background: 'var(--color-surface-800)',
          border: '1px solid color-mix(in srgb, white 8%, transparent)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '1rem',
          boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
          position: 'relative',
        }}>
          <FilmSlate size={26} color="var(--color-rose-400)" weight="duotone" />
        </div>
        <p style={{
          color: 'var(--color-text-primary)',
          fontSize: '0.9375rem',
          fontWeight: 600,
          fontFamily: 'var(--font-sans)',
          letterSpacing: '-0.02em',
          margin: 0,
        }}>
          No video loaded
        </p>
        <p style={{
          color: 'var(--color-text-muted)',
          fontSize: '0.8125rem',
          marginTop: '0.375rem',
          textAlign: 'center',
          maxWidth: '320px',
          lineHeight: 1.5,
        }}>
          Paste a YouTube or video URL above and click Load
        </p>
      </div>
    );
  }

  // ── YouTube URL → YT IFrame Player API (full sync support) ─────────────────
  if (ytId) {
    return (
      <YouTubeEmbed
        ytId={ytId}
        isPlaying={isPlaying}
        currentTime={currentTime}
        isSyncing={isSyncing}
        isHost={isHost}
        onPlay={onPlay}
        onPause={onPause}
        onSeek={onSeek}
      />
    );
  }

  // ── Blob URL (local file upload) → use native <video> element ──────────────
  if (isBlob) {
    return (
      <NativeVideoPlayer
        src={cleanUrl}
        isPlaying={isPlaying}
        currentTime={currentTime}
        isSyncing={isSyncing}
        isHost={isHost}
        onPlay={onPlay}
        onPause={onPause}
        onSeek={onSeek}
      />
    );
  }

  // ── Remote video URL → use ReactPlayer ─────────────────────────────────────
  return (
    <FileVideoPlayer
      cleanUrl={cleanUrl}
      isPlaying={isPlaying}
      currentTime={currentTime}
      isSyncing={isSyncing}
      isHost={isHost}
      onPlay={onPlay}
      onPause={onPause}
      onSeek={onSeek}
    />
  );
}

