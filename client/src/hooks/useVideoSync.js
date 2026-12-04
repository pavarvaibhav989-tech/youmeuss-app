import { useState, useEffect, useCallback, useRef } from 'react';
import { getSocket } from '../lib/socket';

/**
 * Hook for video playback synchronization across room participants.
 */
export function useVideoSync(roomId, isHost) {
  const [videoUrl, setVideoUrl] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const syncTimerRef = useRef(null);

  const pulseSync = useCallback(() => {
    clearTimeout(syncTimerRef.current);
    setIsSyncing(true);
    syncTimerRef.current = setTimeout(() => {
      setIsSyncing(false);
    }, 800);
  }, []);

  useEffect(() => {
    if (!roomId) return;
    const socket = getSocket();

    const requestState = () => {
      socket.emit('VIDEO_STATE_REQUEST', { roomId });
    };

    if (socket.connected) {
      requestState();
    }
    socket.on('connect', requestState);

    const handleVideoLoad = ({ videoUrl: url }) => {
      setVideoUrl(url || null);
      setCurrentTime(0);
      setIsPlaying(false);
    };

    const handleVideoPlay = ({ currentTime: t }) => {
      setIsPlaying(true);
      setCurrentTime(t || 0);
      pulseSync();
    };

    const handleVideoPause = ({ currentTime: t }) => {
      setIsPlaying(false);
      setCurrentTime(t || 0);
      pulseSync();
    };

    const handleVideoSeek = ({ currentTime: t }) => {
      setCurrentTime(t || 0);
      pulseSync();
    };

    const handleVideoState = ({ videoUrl: url, isPlaying: playing, currentTime: t }) => {
      setVideoUrl(url || null);
      setIsPlaying(!!playing);
      setCurrentTime(t || 0);
      if (url) pulseSync();
    };

    socket.on('VIDEO_LOAD', handleVideoLoad);
    socket.on('VIDEO_PLAY', handleVideoPlay);
    socket.on('VIDEO_PAUSE', handleVideoPause);
    socket.on('VIDEO_SEEK', handleVideoSeek);
    socket.on('VIDEO_STATE', handleVideoState);

    return () => {
      clearTimeout(syncTimerRef.current);
      socket.off('connect', requestState);
      socket.off('VIDEO_LOAD', handleVideoLoad);
      socket.off('VIDEO_PLAY', handleVideoPlay);
      socket.off('VIDEO_PAUSE', handleVideoPause);
      socket.off('VIDEO_SEEK', handleVideoSeek);
      socket.off('VIDEO_STATE', handleVideoState);
    };
  }, [roomId, pulseSync]);

  const loadVideo = useCallback((url) => {
    if (!url || !url.trim() || !isHost) return;
    const cleanUrl = url.trim();
    setVideoUrl(cleanUrl);
    setCurrentTime(0);
    setIsPlaying(false);
    if (!cleanUrl.startsWith('blob:')) {
      getSocket().emit('VIDEO_LOAD', { roomId, videoUrl: cleanUrl });
    }
  }, [roomId, isHost]);

  const play = useCallback((time) => {
    if (!isHost) return;
    const t = Number(time) || 0;
    setIsPlaying(true);
    setCurrentTime(t);
    getSocket().emit('VIDEO_PLAY', { roomId, currentTime: t });
  }, [roomId, isHost]);

  const pause = useCallback((time) => {
    if (!isHost) return;
    const t = Number(time) || 0;
    setIsPlaying(false);
    setCurrentTime(t);
    getSocket().emit('VIDEO_PAUSE', { roomId, currentTime: t });
  }, [roomId, isHost]);

  const seek = useCallback((time) => {
    if (!isHost) return;
    const t = Number(time) || 0;
    setCurrentTime(t);
    getSocket().emit('VIDEO_SEEK', { roomId, currentTime: t });
  }, [roomId, isHost]);

  return { videoUrl, isPlaying, currentTime, isSyncing, loadVideo, play, pause, seek };
}

export default useVideoSync;
