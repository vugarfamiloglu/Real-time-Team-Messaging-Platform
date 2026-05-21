import { Router } from 'express';
import { db, uuid } from '../db';
import { hashPassword, signToken, verifyPassword } from '../auth';
import { z } from 'zod';

const router = Router();

const SignupDto = z.object({
  email:    z.string().email(),
  handle:   z.string().min(2).max(24).regex(/^[a-z0-9_-]+$/i, 'handle must be alphanumeric/underscore/hyphen'),
  name:     z.string().min(1).max(60),
  password: z.string().min(8).max(200),
});

const LoginDto = z.object({
  email:    z.string().email(),
  password: z.string().min(1),
});

router.post('/signup', async (req, res) => {
  const parsed = SignupDto.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { email, handle, name, password } = parsed.data;

  const d = db();
  const dup = d.prepare(`SELECT 1 FROM users WHERE email = ? OR handle = ?`).get(email.toLowerCase(), handle.toLowerCase());
  if (dup) return res.status(409).json({ error: 'email or handle already taken' });

  const id = uuid();
  const pwHash = await hashPassword(password);
  // Color picked from a small palette so avatar bubbles look consistent.
  const palette = ['#f87171', '#fb923c', '#fbbf24', '#4ade80', '#60a5fa', '#a78bfa', '#f472b6', '#34d399'];
  const color = palette[Math.abs(hashCode(id)) % palette.length];

  d.prepare(`INSERT INTO users(id, email, handle, name, password_hash, avatar_color) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(id, email.toLowerCase(), handle.toLowerCase(), name, pwHash, color);

  const token = signToken({ sub: id });
  res.json({ token, user: publicUser(d.prepare(`SELECT * FROM users WHERE id = ?`).get(id)) });
});

router.post('/login', async (req, res) => {
  const parsed = LoginDto.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { email, password } = parsed.data;
  const user = db().prepare(`SELECT * FROM users WHERE email = ?`).get(email.toLowerCase()) as any;
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return res.status(401).json({ error: 'invalid email or password' });
  }
  res.json({ token: signToken({ sub: user.id }), user: publicUser(user) });
});

export function publicUser(u: any) {
  if (!u) return null;
  return {
    id: u.id, email: u.email, handle: u.handle, name: u.name,
    avatar_color: u.avatar_color, status_text: u.status_text ?? '',
  };
}

function hashCode(s: string) { let h = 0; for (const c of s) h = ((h << 5) - h + c.charCodeAt(0)) | 0; return h; }

export default router;
