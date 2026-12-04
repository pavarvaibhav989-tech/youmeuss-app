import { useEffect, useRef, useCallback, useState } from 'react';
import { getSocket } from '../lib/socket';

/**
 * Hook for managing socket connection lifecycle.
 * Joins room immediately and re-joins automatically on reconnect.
 */
export function useSocket(roomId) {
  const [socketInstance] = useState(() => (typeof window !== 'undefined' ? getSocket() : null));
  const socketRef = useRef(socketInstance);

  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;

    const joinRoom = () => {
      if (roomId) {
        socket.emit('ROOM_JOIN', { roomId });
      }
    };

    if (socket.connected) {
      joinRoom();
    }
    socket.on('connect', joinRoom);

    return () => {
      socket.off('connect', joinRoom);
      if (roomId) {
        socket.emit('ROOM_LEAVE', { roomId });
      }
    };
  }, [roomId]);

  const emit = useCallback((event, data) => {
    socketRef.current?.emit(event, data);
  }, []);

  const on = useCallback((event, handler) => {
    const s = socketRef.current;
    if (s) s.on(event, handler);
    return () => {
      s?.off(event, handler);
    };
  }, []);

  return { socket: socketInstance, emit, on };
}

export default useSocket;
