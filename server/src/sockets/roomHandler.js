/**
 * Room socket event handlers.
 * Manages user presence within rooms.
 */

import { resolveCanonicalRoomId } from '../db/index.js';

// In-memory store of active users per room
// Map<roomId, Map<userId, { socketId, username, avatar_url }>>
const activeRooms = new Map();

export function getActiveRooms() {
  return activeRooms;
}

export function getRoomUsers(roomId) {
  return activeRooms.get(roomId) || new Map();
}

export default function roomHandler(io, socket) {
  /**
   * ROOM_JOIN — User joins a room's socket channel.
   */
  socket.on('ROOM_JOIN', async ({ roomId }) => {
    const user = socket.user;
    if (!user || !roomId) return;

    const canonicalId = await resolveCanonicalRoomId(roomId);
    if (!canonicalId || !socket.connected) return;

    if (socket.roomId && socket.roomId !== canonicalId) {
      handleLeave(io, socket, socket.roomId);
    }

    socket.join(canonicalId);
    socket.roomId = canonicalId;

    // Track active user
    if (!activeRooms.has(canonicalId)) {
      activeRooms.set(canonicalId, new Map());
    }
    activeRooms.get(canonicalId).set(user.id, {
      socketId: socket.id,
      userId: user.id,
      username: user.username,
      avatar_url: user.avatar_url || null,
    });

    // Send current participants to the joining user
    const users = Array.from(activeRooms.get(canonicalId).values());
    socket.emit('ROOM_USERS', { users });

    // Broadcast to others that someone joined
    socket.to(canonicalId).emit('USER_JOINED', {
      userId: user.id,
      username: user.username,
      avatar_url: user.avatar_url || null,
    });

    console.log(`👤 ${user.username} joined room ${canonicalId} (${users.length} users)`);
  });

  /**
   * ROOM_LEAVE — User explicitly leaves a room.
   */
  socket.on('ROOM_LEAVE', async ({ roomId }) => {
    const canonicalId = socket.roomId || await resolveCanonicalRoomId(roomId);
    handleLeave(io, socket, canonicalId);
  });

  /**
   * Handle disconnect — clean up from all rooms.
   */
  socket.on('disconnect', () => {
    if (socket.roomId) {
      handleLeave(io, socket, socket.roomId);
    }
  });
}

function handleLeave(io, socket, roomId) {
  const user = socket.user;
  if (!user || !roomId) return;

  socket.leave(roomId);

  const room = activeRooms.get(roomId);
  if (room) {
    room.delete(user.id);

    if (room.size === 0) {
      activeRooms.delete(roomId);
    }
  }

  // Broadcast to remaining users
  io.to(roomId).emit('USER_LEFT', {
    userId: user.id,
    username: user.username,
  });

  console.log(`👤 ${user.username} left room ${roomId}`);
}
