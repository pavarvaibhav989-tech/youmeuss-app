import { useState, useEffect, useRef } from 'react';
import { getSocket } from '../lib/socket';
import api from '../lib/api';

/**
 * Hook for room data and participant tracking.
 */
export function useRoom(roomId) {
  const [room, setRoom] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [host, setHost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const onlineUserIdsRef = useRef(new Set());

  // Fetch room data from API
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    onlineUserIdsRef.current = new Set();

    const fetchRoom = async () => {
      try {
        setLoading(true);
        // Try joining the room first
        await api.post(`/rooms/${roomId}/join`);
        const { data } = await api.get(`/rooms/${roomId}`);
        if (cancelled) return;
        setRoom(data.room);
        setParticipants(
          (data.participants || []).map((p) => ({
            ...p,
            isOnline: onlineUserIdsRef.current.has(p.id),
          }))
        );
        setHost(data.host);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.error || 'Failed to load room');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchRoom();
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  // Listen for real-time participant changes
  useEffect(() => {
    const socket = getSocket();

    const handleUsers = ({ users }) => {
      onlineUserIdsRef.current = new Set(users.map((u) => u.userId));
      setParticipants((prev) => {
        if (prev.length === 0) return prev;
        const updated = prev.map((p) => ({
          ...p,
          isOnline: onlineUserIdsRef.current.has(p.id),
        }));
        const knownIds = new Set(updated.map((p) => p.id));
        const extraOnline = users
          .filter((u) => !knownIds.has(u.userId))
          .map((u) => ({
            id: u.userId,
            username: u.username,
            avatar_url: u.avatar_url || null,
            isOnline: true,
          }));
        return extraOnline.length > 0 ? [...updated, ...extraOnline] : updated;
      });
    };

    const handleUserJoined = ({ userId, username, avatar_url }) => {
      onlineUserIdsRef.current.add(userId);
      setParticipants((prev) => {
        if (prev.find((p) => p.id === userId)) {
          return prev.map((p) =>
            p.id === userId ? { ...p, isOnline: true } : p
          );
        }
        return [...prev, { id: userId, username, avatar_url, isOnline: true }];
      });
    };

    const handleUserLeft = ({ userId }) => {
      onlineUserIdsRef.current.delete(userId);
      setParticipants((prev) =>
        prev.map((p) =>
          p.id === userId ? { ...p, isOnline: false } : p
        )
      );
    };

    socket.on('ROOM_USERS', handleUsers);
    socket.on('USER_JOINED', handleUserJoined);
    socket.on('USER_LEFT', handleUserLeft);

    return () => {
      socket.off('ROOM_USERS', handleUsers);
      socket.off('USER_JOINED', handleUserJoined);
      socket.off('USER_LEFT', handleUserLeft);
    };
  }, [roomId]);

  return { room, participants, host, loading, error };
}

export default useRoom;
