import './env';
import cors from 'cors';
import express from 'express';
import http from 'http';
import { db } from './db';
import { requireAuth } from './auth';
import { ENV } from './env';
import authRoutes from './routes/auth';
import workspaceRoutes from './routes/workspaces';
import channelRoutes from './routes/channels';
import messageRoutes from './routes/messages';
import { attachGateway, getOnlineUserIds } from './ws/gateway';

const app = express();
app.use(cors({ origin: ENV.ALLOWED_ORIGINS, credentials: true }));
app.use(express.json({ limit: '2mb' }));

// Health probe (open).
app.get('/healthz', (_req, res) => res.json({ status: 'ok', online_count: getOnlineUserIds().length }));

// Public auth.
app.use('/api/auth', authRoutes);

// Authenticated routes.
function loadUser(id: string) {
  return db().prepare(`SELECT id, email, handle, name FROM users WHERE id = ?`).get(id);
}
app.use('/api', requireAuth(loadUser));
app.use('/api/workspaces', workspaceRoutes);
app.use('/api', channelRoutes);  // mounts /workspaces/:wsId/channels, /channels/:id/* etc.
app.use('/api', messageRoutes);

app.get('/api/online', (_req, res) => res.json({ online_user_ids: getOnlineUserIds() }));

// Error catch-all so JSON errors are uniform.
app.use((err: any, _req: any, res: any, _next: any) => {
  console.error('[err]', err);
  res.status(err.status ?? 500).json({ error: err.message ?? 'internal error' });
});

const server = http.createServer(app);
attachGateway(server);
server.listen(ENV.PORT, () => {
  console.log(`Loop backend listening on :${ENV.PORT}  (WS at /ws)`);
});
