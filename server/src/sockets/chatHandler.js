/**
 * Chat socket event handlers.
 * Real-time messaging and typing indicators.
 */
import { v4 as uuidv4 } from 'uuid';
import { resolveRoom, resolveCanonicalRoomId, runSql } from '../db/index.js';

export default function chatHandler(io, socket) {
  /**
   * CHAT_MESSAGE — User sends a chat message.
   */
  socket.on('CHAT_MESSAGE', async ({ roomId, message }) => {
    if (!message || !message.trim() || !roomId || !socket.user) return;

    const user = socket.user;
    const room = await resolveRoom(roomId);
    if (!room) return;

    const id = uuidv4();
    const created_at = new Date().toISOString();
    const trimmed = message.trim();

    // Persist using canonical room.id (UUID) to satisfy FOREIGN KEY (room_id) REFERENCES rooms(id)
    try {
      await runSql('INSERT INTO messages (id, room_id, user_id, message, created_at) VALUES (?, ?, ?, ?, ?)', [
        id, room.id, user.id, trimmed, created_at,
      ]);
    } catch (err) {
      console.error('Error saving message:', err);
    }

    // Broadcast to canonical room UUID channel (matching roomHandler's socket.join(canonicalId))
    io.to(room.id).emit('CHAT_MESSAGE', {
      id,
      message: trimmed,
      user_id: user.id,
      username: user.username,
      avatar_url: user.avatar_url || null,
      created_at,
    });
  });

  /**
   * USER_TYPING — User is typing indicator.
   */
  socket.on('USER_TYPING', async ({ roomId, isTyping }) => {
    if (!roomId || !socket.user) return;
    const channelId = socket.roomId || await resolveCanonicalRoomId(roomId);
    if (!channelId) return;
    socket.to(channelId).emit('USER_TYPING', {
      userId: socket.user.id,
      username: socket.user.username,
      isTyping,
    });
  });
}
