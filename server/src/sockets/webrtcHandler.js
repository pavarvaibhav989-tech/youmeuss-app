/**
 * WebRTC signaling socket event handlers.
 * Relays SDP offers/answers and ICE candidates between peers.
 */

import { resolveCanonicalRoomId } from '../db/index.js';

/**
 * Resolve room identifier and relay an event to a specific target peer in that room.
 */
async function relayToPeer(io, roomId, targetUserId, event, payload) {
  const channelId = await resolveCanonicalRoomId(roomId);
  const room = channelId ? io.sockets.adapter.rooms.get(channelId) : null;
  if (!room) return;

  for (const socketId of room) {
    const targetSocket = io.sockets.sockets.get(socketId);
    if (targetSocket?.user?.id === targetUserId) {
      targetSocket.emit(event, payload);
      break;
    }
  }
}

export default function webrtcHandler(io, socket) {
  /**
   * WEBRTC_JOIN — User wants to start/join a video call.
   * Notify other participants in the room.
   */
  socket.on('WEBRTC_JOIN', async ({ roomId }) => {
    const channelId = await resolveCanonicalRoomId(roomId);
    if (!channelId) return;
    socket.to(channelId).emit('WEBRTC_JOIN', {
      userId: socket.user.id,
      username: socket.user.username,
    });
  });

  /**
   * WEBRTC_OFFER — Relay SDP offer to a specific peer.
   */
  socket.on('WEBRTC_OFFER', async ({ roomId, targetUserId, offer }) => {
    await relayToPeer(io, roomId, targetUserId, 'WEBRTC_OFFER', {
      userId: socket.user.id,
      username: socket.user.username,
      offer,
    });
  });

  /**
   * WEBRTC_ANSWER — Relay SDP answer to a specific peer.
   */
  socket.on('WEBRTC_ANSWER', async ({ roomId, targetUserId, answer }) => {
    await relayToPeer(io, roomId, targetUserId, 'WEBRTC_ANSWER', {
      userId: socket.user.id,
      username: socket.user.username,
      answer,
    });
  });

  /**
   * WEBRTC_ICE — Relay ICE candidate to a specific peer.
   */
  socket.on('WEBRTC_ICE', async ({ roomId, targetUserId, candidate }) => {
    await relayToPeer(io, roomId, targetUserId, 'WEBRTC_ICE', {
      userId: socket.user.id,
      candidate,
    });
  });

  /**
   * WEBRTC_LEAVE — User leaves the video call.
   */
  socket.on('WEBRTC_LEAVE', async ({ roomId }) => {
    const channelId = await resolveCanonicalRoomId(roomId);
    if (!channelId) return;
    socket.to(channelId).emit('WEBRTC_LEAVE', {
      userId: socket.user.id,
      username: socket.user.username,
    });
  });
}
