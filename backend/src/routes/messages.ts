import { Router } from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { db, uuid } from '../db';
import type { AuthedRequest } from '../auth';
import { publicUser } from './auth';
import { broadcastToChannel } from '../ws/gateway';
import { ENV } from '../env';
import { z } from 'zod';

const router = Router();

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(ENV.UPLOADS_DIR, { recursive: true });
      cb(null, ENV.UPLOADS_DIR);
    },
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${uuid()}${path.extname(file.originalname)}`),
  }),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB
});

/** Messages in a channel, oldest first, cursor-paginated.
 *  `?before=<created_at>` returns the page strictly older than that timestamp. */
router.get('/channels/:id/messages', (req: AuthedRequest, res) => {
  if (!isChannelMember(req.params.id, req.user!.id)) return res.status(403).json({ error: 'not a member' });

  const before = req.query.before as string | undefined;
  const parentId = req.query.parent_id as string | undefined;
  const limit = Math.max(1, Math.min(100, Number(req.query.limit ?? 50)));

  const where: string[] = ['m.channel_id = ?']; const args: any[] = [req.params.id];
  if (parentId) { where.push('m.parent_id = ?'); args.push(parentId); }
  else          { where.push('m.parent_id IS NULL'); }
  if (before)   { where.push('m.created_at < ?'); args.push(before); }

  const rows = db().prepare(`
    SELECT m.*, u.handle AS author_handle, u.name AS author_name,
           u.avatar_color AS author_avatar_color
      FROM messages m JOIN users u ON u.id = m.author_id
     WHERE ${where.join(' AND ')}
     ORDER BY m.created_at DESC
     LIMIT ?
  `).all(...args, limit) as any[];

  // Attach reactions + files for each message in one extra query each.
  const ids = rows.map((r) => r.id);
  const reactions = ids.length ? db().prepare(`
    SELECT message_id, emoji, GROUP_CONCAT(user_id, ',') AS user_ids, COUNT(*) AS count
      FROM reactions WHERE message_id IN (${ids.map(() => '?').join(',')})
     GROUP BY message_id, emoji
  `).all(...ids) as any[] : [];
  const files = ids.length ? db().prepare(`
    SELECT * FROM files WHERE message_id IN (${ids.map(() => '?').join(',')})
  `).all(...ids) as any[] : [];

  // Thread reply count per parent message (top-level only).
  const replies = ids.length ? db().prepare(`
    SELECT parent_id, COUNT(*) AS reply_count
      FROM messages WHERE parent_id IN (${ids.map(() => '?').join(',')})
     GROUP BY parent_id
  `).all(...ids) as any[] : [];

  const reactionsByMsg: Record<string, any[]> = {};
  for (const r of reactions) (reactionsByMsg[r.message_id] ??= []).push({ emoji: r.emoji, count: r.count, user_ids: r.user_ids.split(',') });
  const filesByMsg: Record<string, any[]> = {};
  for (const f of files) (filesByMsg[f.message_id] ??= []).push(f);
  const replyCount: Record<string, number> = Object.fromEntries(replies.map((r) => [r.parent_id, r.reply_count]));

  // Return oldest first so clients can simply append.
  const out = rows.reverse().map((m) => ({
    ...m,
    reactions: reactionsByMsg[m.id] ?? [],
    files:     filesByMsg[m.id]    ?? [],
    reply_count: replyCount[m.id]  ?? 0,
  }));
  res.json(out);
});

router.post('/channels/:id/messages', upload.array('files', 6), async (req: AuthedRequest, res) => {
  if (!isChannelMember(req.params.id, req.user!.id)) return res.status(403).json({ error: 'not a member' });

  const parsed = z.object({
    body: z.string().min(0).max(8000),
    parent_id: z.string().optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  // Either text or files required.
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (!parsed.data.body.trim() && files.length === 0) return res.status(400).json({ error: 'empty message' });

  const id = uuid();
  const d = db();
  d.transaction(() => {
    d.prepare(`INSERT INTO messages(id, channel_id, author_id, parent_id, body) VALUES (?, ?, ?, ?, ?)`)
      .run(id, req.params.id, req.user!.id, parsed.data.parent_id ?? null, parsed.data.body);
    for (const f of files) {
      d.prepare(`INSERT INTO files(id, message_id, uploader_id, filename, stored_name, mime, size_bytes) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(uuid(), id, req.user!.id, f.originalname, path.basename(f.path), f.mimetype, f.size);
    }
  })();

  const m = fullMessage(id);
  broadcastToChannel(req.params.id, { type: 'message:created', payload: m });
  res.json(m);
});

router.patch('/messages/:id', (req: AuthedRequest, res) => {
  const m = db().prepare(`SELECT * FROM messages WHERE id = ?`).get(req.params.id) as any;
  if (!m) return res.status(404).json({ error: 'message not found' });
  if (m.author_id !== req.user!.id) return res.status(403).json({ error: 'not your message' });

  const body = String(req.body?.body ?? '').slice(0, 8000);
  db().prepare(`UPDATE messages SET body = ?, edited_at = datetime('now') WHERE id = ?`).run(body, req.params.id);

  const updated = fullMessage(req.params.id);
  broadcastToChannel(m.channel_id, { type: 'message:updated', payload: updated });
  res.json(updated);
});

router.delete('/messages/:id', (req: AuthedRequest, res) => {
  const m = db().prepare(`SELECT * FROM messages WHERE id = ?`).get(req.params.id) as any;
  if (!m) return res.status(404).json({ error: 'message not found' });
  if (m.author_id !== req.user!.id) return res.status(403).json({ error: 'not your message' });

  db().prepare(`DELETE FROM messages WHERE id = ?`).run(req.params.id);
  broadcastToChannel(m.channel_id, { type: 'message:deleted', payload: { id: req.params.id, channel_id: m.channel_id, parent_id: m.parent_id } });
  res.json({ ok: true });
});

/** Toggle a reaction. If the user already reacted with this emoji, it's removed. */
router.post('/messages/:id/react', (req: AuthedRequest, res) => {
  const emoji = String(req.body?.emoji ?? '').slice(0, 16);
  if (!emoji) return res.status(400).json({ error: 'emoji required' });
  const m = db().prepare(`SELECT channel_id FROM messages WHERE id = ?`).get(req.params.id) as any;
  if (!m) return res.status(404).json({ error: 'message not found' });

  const existing = db().prepare(`SELECT 1 FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`)
    .get(req.params.id, req.user!.id, emoji);
  if (existing) {
    db().prepare(`DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`)
      .run(req.params.id, req.user!.id, emoji);
  } else {
    db().prepare(`INSERT INTO reactions(message_id, user_id, emoji) VALUES (?, ?, ?)`)
      .run(req.params.id, req.user!.id, emoji);
  }
  // Broadcast updated reactions snapshot.
  const reactions = db().prepare(`
    SELECT emoji, GROUP_CONCAT(user_id, ',') AS user_ids, COUNT(*) AS count
      FROM reactions WHERE message_id = ? GROUP BY emoji
  `).all(req.params.id) as any[];
  const payload = {
    message_id: req.params.id, channel_id: m.channel_id,
    reactions: reactions.map((r) => ({ emoji: r.emoji, count: r.count, user_ids: r.user_ids.split(',') })),
  };
  broadcastToChannel(m.channel_id, { type: 'message:reactions', payload });
  res.json(payload);
});

router.get('/files/:id', (req: AuthedRequest, res) => {
  const f = db().prepare(`SELECT * FROM files WHERE id = ?`).get(req.params.id) as any;
  if (!f) return res.status(404).json({ error: 'file not found' });
  // Authorization: caller must be a member of the channel the file's message is in.
  const m = db().prepare(`SELECT channel_id FROM messages WHERE id = ?`).get(f.message_id) as any;
  if (!m || !isChannelMember(m.channel_id, req.user!.id)) return res.status(403).json({ error: 'forbidden' });

  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.filename)}"`);
  res.sendFile(path.resolve(ENV.UPLOADS_DIR, f.stored_name));
});

/** Full-text search across all messages in channels the caller is a member of. */
router.get('/search', (req: AuthedRequest, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) return res.json({ rows: [] });

  // SQLite FTS5 prefix-match each term.
  const ftsQuery = q.split(/\s+/).map((t) => `"${t.replace(/"/g, '""')}"*`).join(' AND ');
  const rows = db().prepare(`
    SELECT m.id, m.body, m.created_at, m.channel_id, c.name AS channel_name, c.kind AS channel_kind,
           u.handle AS author_handle, u.name AS author_name, u.avatar_color AS author_avatar_color
      FROM messages_fts f
      JOIN messages m   ON m.id = f.message_id
      JOIN channels c   ON c.id = m.channel_id
      JOIN users u      ON u.id = m.author_id
     WHERE messages_fts MATCH ?
       AND EXISTS (SELECT 1 FROM channel_members cm WHERE cm.channel_id = m.channel_id AND cm.user_id = ?)
     ORDER BY m.created_at DESC
     LIMIT 50
  `).all(ftsQuery, req.user!.id);
  res.json({ rows });
});

// --- helpers ---

function isChannelMember(channelId: string, userId: string): boolean {
  const r = db().prepare(`SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?`).get(channelId, userId);
  return !!r;
}

function fullMessage(id: string) {
  const row = db().prepare(`
    SELECT m.*, u.handle AS author_handle, u.name AS author_name, u.avatar_color AS author_avatar_color
      FROM messages m JOIN users u ON u.id = m.author_id
     WHERE m.id = ?
  `).get(id) as any;
  if (!row) return null;
  const reactions = db().prepare(`
    SELECT emoji, GROUP_CONCAT(user_id, ',') AS user_ids, COUNT(*) AS count
      FROM reactions WHERE message_id = ? GROUP BY emoji
  `).all(id) as any[];
  const files = db().prepare(`SELECT * FROM files WHERE message_id = ?`).all(id) as any[];
  const repliesRow = db().prepare(`SELECT COUNT(*) AS n FROM messages WHERE parent_id = ?`).get(id) as { n: number };
  return {
    ...row,
    reactions: reactions.map((r) => ({ emoji: r.emoji, count: r.count, user_ids: r.user_ids.split(',') })),
    files,
    reply_count: repliesRow.n,
  };
}

export default router;
