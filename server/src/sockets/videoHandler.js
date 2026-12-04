/**
 * Video sync socket event handlers.
 * Keeps all room participants in sync with the host's playback state.
 */
import { queryOne, resolveRoom } from '../db/index.js';

// In-memory playback state per canonical room UUID
// Map<roomUuid, { videoUrl, isPlaying, currentTime, lastUpdate, hostId }>
const playbackStates = new Map();

export async function getPlaybackState(roomId) {
  const room = await resolveRoom(roomId);
  const key = room ? room.id : roomId;
  return playbackStates.get(key) || null;
}

export default function videoHandler(io, socket) {
  async function resolveKeyAndHost(roomId) {
    const room = await resolveRoom(roomId);
    return {
      key: room ? room.id : roomId,
      hostUserId: room ? room.host_user_id : null,
    };
  }

  /**
   * VIDEO_LOAD — Host loads a new video for the room.
   */
  socket.on('VIDEO_LOAD', async ({ roomId, videoUrl }) => {
    if (!roomId || !videoUrl) return;
    const { key, hostUserId } = await resolveKeyAndHost(roomId);
    if (hostUserId && hostUserId !== socket.user.id) return;

    playbackStates.set(key, {
      videoUrl,
      isPlaying: false,
      currentTime: 0,
      lastUpdate: Date.now(),
      hostId: socket.user.id,
    });

    socket.to(roomId).emit('VIDEO_LOAD', { videoUrl });
    console.log(`🎬 Video loaded in room ${roomId}: ${videoUrl}`);
  });

  /**
   * VIDEO_PLAY — Host presses play.
   */
  socket.on('VIDEO_PLAY', async ({ roomId, currentTime }) => {
    if (!roomId) return;
    const { key, hostUserId } = await resolveKeyAndHost(roomId);
    if (hostUserId && hostUserId !== socket.user.id) return;

    const state = playbackStates.get(key);
    const time = Number(currentTime) || 0;
    if (state) {
      state.isPlaying = true;
      state.currentTime = time;
      state.lastUpdate = Date.now();
    }

    socket.to(roomId).emit('VIDEO_PLAY', { currentTime: time });
  });

  /**
   * VIDEO_PAUSE — Host pauses playback.
   */
  socket.on('VIDEO_PAUSE', async ({ roomId, currentTime }) => {
    if (!roomId) return;
    const { key, hostUserId } = await resolveKeyAndHost(roomId);
    if (hostUserId && hostUserId !== socket.user.id) return;

    const state = playbackStates.get(key);
    const time = Number(currentTime) || 0;
    if (state) {
      state.isPlaying = false;
      state.currentTime = time;
      state.lastUpdate = Date.now();
    }

    socket.to(roomId).emit('VIDEO_PAUSE', { currentTime: time });
  });

  /**
   * VIDEO_SEEK — Host seeks to a new position.
   */
  socket.on('VIDEO_SEEK', async ({ roomId, currentTime }) => {
    if (!roomId) return;
    const { key, hostUserId } = await resolveKeyAndHost(roomId);
    if (hostUserId && hostUserId !== socket.user.id) return;

    const state = playbackStates.get(key);
    const time = Number(currentTime) || 0;
    if (state) {
      state.currentTime = time;
      state.lastUpdate = Date.now();
    }

    socket.to(roomId).emit('VIDEO_SEEK', { currentTime: time });
  });

  /**
   * VIDEO_STATE_REQUEST — New joiner requests current playback state.
   */
  socket.on('VIDEO_STATE_REQUEST', async ({ roomId }) => {
    if (!roomId) return;
    const { key } = await resolveKeyAndHost(roomId);
    const state = playbackStates.get(key);

    if (state) {
      let adjustedTime = state.currentTime;
      if (state.isPlaying) {
        const elapsed = (Date.now() - state.lastUpdate) / 1000;
        adjustedTime = state.currentTime + elapsed;
      }

      socket.emit('VIDEO_STATE', {
        videoUrl: state.videoUrl,
        isPlaying: state.isPlaying,
        currentTime: adjustedTime,
      });
      return;
    }

    const latestVideo = await queryOne(
      'SELECT storage_url FROM videos WHERE room_id = ? ORDER BY created_at DESC LIMIT 1',
      [key]
    );
    if (latestVideo?.storage_url) {
      socket.emit('VIDEO_STATE', {
        videoUrl: latestVideo.storage_url,
        isPlaying: false,
        currentTime: 0,
      });
    }
  });
}
