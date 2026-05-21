import { Router } from 'express';
import { db, uuid } from '../db';
import type { AuthedRequest } from '../auth';
import { publicUser } from './auth';
import { z } from 'zod';

const router = Router();

router.get('/', (req: AuthedRequest, res) => {
  const rows = db().prepare(`
    SELECT w.* FROM workspaces w
      JOIN workspace_members m ON m.workspace_id = w.id
     WHERE m.user_id = ?
     ORDER BY w.created_at ASC
  `).all(req.user!.id);
  res.json(rows);
});

router.post('/', (req: AuthedRequest, res) => {
  const parsed = z.object({
    name: z.string().min(1).max(60),
    slug: z.string().min(2).max(40).regex(/^[a-z0-9-]+$/),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const id = uuid();
  const d = db();
  try {
    d.transaction(() => {
      d.prepare(`INSERT INTO workspaces(id, slug, name, owner_id) VALUES (?, ?, ?, ?)`)
        .run(id, parsed.data.slug, parsed.data.name, req.user!.id);
      d.prepare(`INSERT INTO workspace_members(workspace_id, user_id, role) VALUES (?, ?, 'owner')`)
        .run(id, req.user!.id);
      // Every workspace starts with a #general channel its owner is in.
      const channelId = uuid();
      d.prepare(`INSERT INTO channels(id, workspace_id, slug, name, kind, created_by) VALUES (?, ?, ?, ?, 'channel', ?)`)
        .run(channelId, id, 'general', 'general', req.user!.id);
      d.prepare(`INSERT INTO channel_members(channel_id, user_id) VALUES (?, ?)`).run(channelId, req.user!.id);
    })();
  } catch (e: any) {
    if (String(e.message).includes('UNIQUE')) return res.status(409).json({ error: 'slug already taken' });
    throw e;
  }
  res.json({ id, slug: parsed.data.slug, name: parsed.data.name });
});

/** Members of a workspace (used by the frontend to populate avatars + DM picker). */
router.get('/:id/members', (req: AuthedRequest, res) => {
  // Caller must be a member.
  const isMember = db().prepare(`SELECT 1 FROM workspace_members WHERE workspace_id = ? AND user_id = ?`)
    .get(req.params.id, req.user!.id);
  if (!isMember) return res.status(403).json({ error: 'not a member' });

  const rows = db().prepare(`
    SELECT u.* FROM users u JOIN workspace_members m ON m.user_id = u.id
     WHERE m.workspace_id = ?
     ORDER BY u.name
  `).all(req.params.id);
  res.json(rows.map(publicUser));
});

export default router;
