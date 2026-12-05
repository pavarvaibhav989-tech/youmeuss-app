/**
 * Room socket event handlers.
 * Manages user presence within rooms.
 */

import { resolveCanonicalRoomId } from '../db/index.js';

// In-memory store of active users per room
// Map<roomId, Map<userId, { userId, username, avatar_url, socketIds: Set<string> }>>
const activeRooms = new Map();

export function getActiveRooms() {
  return activeRooms;
}

export function getRoomUsers(roomId) {
  return activeRooms.get(roomId) || new Map();
}

function serializeRoomUsers(roomMap) {
  return Array.from(roomMap.values()).map(({ userId, username, avatar_url }) => ({
    userId,
    username,
    avatar_url,
  }));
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

    // Track active sockets per user so a hard reload or multi-tab close doesn't mark a reconnected user offline
    if (!activeRooms.has(canonicalId)) {
      activeRooms.set(canonicalId, new Map());
    }
    const roomMap = activeRooms.get(canonicalId);
    const existing = roomMap.get(user.id);
    const isNewPresence = !existing;

    if (existing) {
      existing.socketIds.add(socket.id);
    } else {
      roomMap.set(user.id, {
        userId: user.id,
        username: user.username,
        avatar_url: user.avatar_url || null,
        socketIds: new Set([socket.id]),
      });
    }

    // Send current participants to the joining user
    const users = serializeRoomUsers(roomMap);
    socket.emit('ROOM_USERS', { users });

    // Broadcast to others only when the user transitions from offline -> online
    if (isNewPresence) {
      socket.to(canonicalId).emit('USER_JOINED', {
        userId: user.id,
        username: user.username,
        avatar_url: user.avatar_url || null,
      });
    }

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
  if (socket.roomId === roomId) {
    socket.roomId = null;
  }

  const room = activeRooms.get(roomId);
  if (room) {
    const entry = room.get(user.id);
    if (entry) {
      entry.socketIds.delete(socket.id);
      if (entry.socketIds.size > 0) {
        // User still has another active socket (e.g., hard reload overlap or another tab)
        return;
      }
      room.delete(user.id);
    }

    if (room.size === 0) {
      activeRooms.delete(roomId);
    }
  }

  // Broadcast to remaining users only when the user's last socket left
  io.to(roomId).emit('USER_LEFT', {
    userId: user.id,
    username: user.username,
  });

  console.log(`👤 ${user.username} left room ${roomId}`);
}
