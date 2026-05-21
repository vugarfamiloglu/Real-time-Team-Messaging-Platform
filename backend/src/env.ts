// Tiny .env loader so we don't need the `dotenv` dep.
import fs from 'fs';
import path from 'path';

const file = path.resolve(process.cwd(), '.env');
if (fs.existsSync(file)) {
  for (const line of fs.readFileSync(file, 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/i);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

export const ENV = {
  PORT:             Number(process.env.PORT ?? 4040),
  DATABASE_PATH:    process.env.DATABASE_PATH ?? './loop.db',
  UPLOADS_DIR:      process.env.UPLOADS_DIR   ?? './uploads',
  ALLOWED_ORIGINS:  (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()),
  JWT_SECRET:       process.env.JWT_SECRET    ?? 'dev-only-do-not-use',
  JWT_TTL_HOURS:    Number(process.env.JWT_TTL_HOURS ?? 168),
};
