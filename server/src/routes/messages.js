import { Router } from 'express';
import { queryAll, resolveRoom } from '../db/index.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

/**
 * GET /api/rooms/:id/messages
 */
router.get('/:id/messages', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const room = await resolveRoom(id);
    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }

    const limit = Math.max(1, Math.min(200, parseInt(req.query.limit, 10) || 50));
    const { before } = req.query;

    let messages;

    if (before) {
      messages = await queryAll(`
        SELECT m.id, m.message, m.created_at, m.user_id,
               u.username, u.avatar_url
        FROM messages m
        JOIN users u ON m.user_id = u.id
        WHERE m.room_id = ? AND m.created_at < ?
        ORDER BY m.created_at DESC
        LIMIT ?
      `, [room.id, before, limit]);
    } else {
      messages = await queryAll(`
        SELECT m.id, m.message, m.created_at, m.user_id,
               u.username, u.avatar_url
        FROM messages m
        JOIN users u ON m.user_id = u.id
        WHERE m.room_id = ?
        ORDER BY m.created_at DESC
        LIMIT ?
      `, [room.id, limit]);
    }

    res.json({ messages: messages.reverse() });
  } catch (err) {
    console.error('Get messages error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
