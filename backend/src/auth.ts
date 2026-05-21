import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { ENV } from './env';

export interface AuthedRequest extends Request {
  user?: { id: string; email: string; handle: string; name: string };
}

export function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10);
}
export function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

export function signToken(payload: { sub: string }) {
  return jwt.sign(payload, ENV.JWT_SECRET, { expiresIn: `${ENV.JWT_TTL_HOURS}h` });
}
export function verifyToken(token: string): { sub: string } | null {
  try { return jwt.verify(token, ENV.JWT_SECRET) as { sub: string }; }
  catch { return null; }
}

/** Express middleware. Reads "Authorization: Bearer <token>" and loads the user. */
export function requireAuth(loadUser: (id: string) => any) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const header = req.header('authorization') ?? '';
    if (!header.toLowerCase().startsWith('bearer ')) return res.status(401).json({ error: 'missing bearer token' });
    const claims = verifyToken(header.slice(7).trim());
    if (!claims) return res.status(401).json({ error: 'invalid or expired token' });
    const user = loadUser(claims.sub);
    if (!user) return res.status(401).json({ error: 'user not found' });
    req.user = user;
    next();
  };
}
