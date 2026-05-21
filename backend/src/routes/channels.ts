import { Router } from 'express';
import { db, uuid } from '../db';
import type { AuthedRequest } from '../auth';
import { publicUser } from './auth';
import { z } from 'zod';

const router = Router();

/** Channels (incl. DMs) that the current user can see in a workspace. */
router.get('/workspaces/:wsId/channels', (req: AuthedRequest, res) => {
  const rows = db().prepare(`
    SELECT c.*,
           (SELECT COUNT(*) FROM channel_members WHERE channel_id = c.id) AS member_count,
           (SELECT MAX(created_at) FROM messages WHERE channel_id = c.id) AS last_message_at,
           cm.last_read_at
      FROM channels c
      JOIN channel_members cm ON cm.channel_id = c.id AND cm.user_id = ?
     WHERE c.workspace_id = ?
     ORDER BY c.kind ASC, c.name ASC
  `).all(req.user!.id, req.params.wsId) as any[];

  // For DMs, also surface the "other user" so the UI can label them.
  const dmIds = rows.filter((r) => r.kind === 'dm').map((r) => r.id);
  let otherByDm: Record<string, any> = {};
  if (dmIds.length) {
    const others = db().prepare(`
      SELECT cm.channel_id, u.* FROM channel_members cm
        JOIN users u ON u.id = cm.user_id
       WHERE cm.channel_id IN (${dmIds.map(() => '?').join(',')}) AND cm.user_id != ?
    `).all(...dmIds, req.user!.id) as any[];
    for (const o of others) otherByDm[o.channel_id] = publicUser(o);
  }
  res.json(rows.map((r) => ({ ...r, other_user: otherByDm[r.id] ?? null })));
});

router.post('/workspaces/:wsId/channels', (req: AuthedRequest, res) => {
  const parsed = z.object({
    name: z.string().min(1).max(60),
    slug: z.string().min(1).max(40).regex(/^[a-z0-9-]+$/),
    topic: z.string().max(200).optional(),
    private: z.boolean().optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const isMember = db().prepare(`SELECT 1 FROM workspace_members WHERE workspace_id = ? AND user_id = ?`)
    .get(req.params.wsId, req.user!.id);
  if (!isMember) return res.status(403).json({ error: 'not a member of workspace' });

  const id = uuid();
  try {
    db().transaction(() => {
      db().prepare(`INSERT INTO channels(id, workspace_id, slug, name, kind, private, topic, created_by) VALUES (?, ?, ?, ?, 'channel', ?, ?, ?)`)
        .run(id, req.params.wsId, parsed.data.slug, parsed.data.name, parsed.data.private ? 1 : 0, parsed.data.topic ?? '', req.user!.id);
      db().prepare(`INSERT INTO channel_members(channel_id, user_id) VALUES (?, ?)`)
        .run(id, req.user!.id);
    })();
  } catch (e: any) {
    if (String(e.message).includes('UNIQUE')) return res.status(409).json({ error: 'channel slug exists' });
    throw e;
  }
  res.json({ id });
});

router.post('/channels/:id/join', (req: AuthedRequest, res) => {
  const ch = db().prepare(`SELECT * FROM channels WHERE id = ?`).get(req.params.id) as any;
  if (!ch) return res.status(404).json({ error: 'channel not found' });
  if (ch.kind === 'dm') return res.status(400).json({ error: "can't join a DM" });
  if (ch.private) return res.status(403).json({ error: 'channel is private' });

  db().prepare(`INSERT OR IGNORE INTO channel_members(channel_id, user_id) VALUES (?, ?)`)
    .run(req.params.id, req.user!.id);
  res.json({ ok: true });
});

/** Open or reuse a DM between current user and another user.
 *  DMs are channels with kind='dm' and a member_count of 2. */
router.post('/workspaces/:wsId/dms', (req: AuthedRequest, res) => {
  const otherId = String(req.body.user_id ?? '');
  if (!otherId || otherId === req.user!.id) return res.status(400).json({ error: 'invalid user_id' });

  const d = db();
  // Try to find an existing DM channel between these two users in this workspace.
  const existing = d.prepare(`
    SELECT c.id FROM channels c
      JOIN channel_members a ON a.channel_id = c.id AND a.user_id = ?
      JOIN channel_members b ON b.channel_id = c.id AND b.user_id = ?
     WHERE c.workspace_id = ? AND c.kind = 'dm'
     LIMIT 1
  `).get(req.user!.id, otherId, req.params.wsId) as any;
  if (existing) return res.json({ id: existing.id });

  const id = uuid();
  // Channel "name" for a DM is just the other user's handle — UI will label
  // it with the real name. Slug stays null.
  d.transaction(() => {
    d.prepare(`INSERT INTO channels(id, workspace_id, name, kind, created_by) VALUES (?, ?, '', 'dm', ?)`)
      .run(id, req.params.wsId, req.user!.id);
    d.prepare(`INSERT INTO channel_members(channel_id, user_id) VALUES (?, ?), (?, ?)`)
      .run(id, req.user!.id, id, otherId);
  })();
  res.json({ id });
});

router.post('/channels/:id/read', (req: AuthedRequest, res) => {
  db().prepare(`UPDATE channel_members SET last_read_at = datetime('now') WHERE channel_id = ? AND user_id = ?`)
    .run(req.params.id, req.user!.id);
  res.json({ ok: true });
});

export default router;
