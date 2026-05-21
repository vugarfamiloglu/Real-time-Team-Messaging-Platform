/**
 * WebSocket gateway.
 *
 * Wire envelope: { type: string, payload: any }
 *
 * Client → server:
 *   { type: 'subscribe',   payload: { channel_ids: string[] } }
 *   { type: 'unsubscribe', payload: { channel_ids: string[] } }
 *   { type: 'typing',      payload: { channel_id: string, parent_id?: string } }
 *
 * Server → client:
 *   { type: 'hello',             payload: { user_id, online_user_ids: string[] } }
 *   { type: 'message:created'  | 'message:updated' | 'message:deleted', payload: <message> }
 *   { type: 'message:reactions',payload: { message_id, channel_id, reactions } }
 *   { type: 'user:typing',      payload: { user_id, channel_id, parent_id?: string } }
 *   { type: 'user:online'  | 'user:offline', payload: { user_id } }
 *
 * Presence model:
 *   - Each connection adds a refcount to `onlineUsers[userId]`. When it
 *     hits zero we broadcast `user:offline` to every workspace that user is in.
 *   - Heartbeat: server sends `ping` every 25 s, terminates a socket whose
 *     last pong is older than 60 s.
 *
 * Subscription model:
 *   - The client tells us which channels it wants events for. We don't
 *     auto-subscribe to "all channels in workspace" so a user with 100
 *     channels doesn't flood through pipes for a channel they're not viewing.
 *   - Server validates: caller must be a member of each channel they sub to.
 */
import type { IncomingMessage, Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { db } from '../db';
import { verifyToken } from '../auth';

type Envelope = { type: string; payload?: any };
type Client = {
  id: string;
  socket: WebSocket;
  userId: string;
  // channels this socket has actively subscribed to
  subs: Set<string>;
  alive: boolean;
};

const clients = new Map<string, Client>();
// channelId → set of socket ids
const channelSubs = new Map<string, Set<string>>();
// userId → refcount (number of live sockets); >0 = online
const onlineUsers = new Map<string, number>();

let wss: WebSocketServer | null = null;
let nextId = 1;

export function attachGateway(server: HttpServer) {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const userId = authenticateConnection(req);
    if (!userId) {
      socket.close(4001, 'unauthorized');
      return;
    }
    const id = String(nextId++);
    const client: Client = { id, socket, userId, subs: new Set(), alive: true };
    clients.set(id, client);
    incrementPresence(userId);

    socket.send(JSON.stringify({
      type: 'hello',
      payload: { user_id: userId, online_user_ids: [...onlineUsers.keys()] },
    }));

    socket.on('message', (raw) => onMessage(client, raw.toString()));
    socket.on('pong',    () => { client.alive = true; });
    socket.on('close',   () => onClose(client));
    socket.on('error',   () => onClose(client));
  });

  // Heartbeat: ping every 25 s, terminate dead sockets.
  setInterval(() => {
    for (const c of clients.values()) {
      if (!c.alive) { try { c.socket.terminate(); } catch {} continue; }
      c.alive = false;
      try { c.socket.ping(); } catch {}
    }
  }, 25_000).unref();
}

function authenticateConnection(req: IncomingMessage): string | null {
  // Token may come via:
  //   1. Sec-WebSocket-Protocol header (e.g. "bearer.eyJ...")  — preferred for browser ws()
  //   2. ?token= query param — fallback for tools like wscat
  let token = '';
  const proto = req.headers['sec-websocket-protocol'];
  if (typeof proto === 'string') {
    const m = proto.split(',').map((s) => s.trim()).find((s) => s.startsWith('bearer.'));
    if (m) token = m.slice('bearer.'.length);
  }
  if (!token) {
    const url = new URL(req.url ?? '', 'http://x');
    token = url.searchParams.get('token') ?? '';
  }
  if (!token) return null;
  const claims = verifyToken(token);
  if (!claims) return null;
  // Verify user still exists.
  const user = db().prepare(`SELECT id FROM users WHERE id = ?`).get(claims.sub) as any;
  return user ? user.id : null;
}

function onMessage(client: Client, raw: string) {
  let env: Envelope;
  try { env = JSON.parse(raw); } catch { return; }
  switch (env.type) {
    case 'subscribe': {
      const ids: string[] = Array.isArray(env.payload?.channel_ids) ? env.payload.channel_ids : [];
      for (const cid of ids) {
        // Verify membership.
        const ok = db().prepare(`SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?`)
          .get(cid, client.userId);
        if (!ok) continue;
        client.subs.add(cid);
        if (!channelSubs.has(cid)) channelSubs.set(cid, new Set());
        channelSubs.get(cid)!.add(client.id);
      }
      break;
    }
    case 'unsubscribe': {
      const ids: string[] = Array.isArray(env.payload?.channel_ids) ? env.payload.channel_ids : [];
      for (const cid of ids) {
        client.subs.delete(cid);
        channelSubs.get(cid)?.delete(client.id);
      }
      break;
    }
    case 'typing': {
      const cid = String(env.payload?.channel_id ?? '');
      const pid = env.payload?.parent_id ? String(env.payload.parent_id) : undefined;
      if (!cid) return;
      // Must be a channel member.
      if (!client.subs.has(cid)) {
        const ok = db().prepare(`SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?`)
          .get(cid, client.userId);
        if (!ok) return;
      }
      broadcastToChannel(cid, {
        type: 'user:typing',
        payload: { user_id: client.userId, channel_id: cid, parent_id: pid },
      }, /* excludeUserId */ client.userId);
      break;
    }
    default:
      // unknown — ignore (forward-compat)
      break;
  }
}

function onClose(client: Client) {
  if (!clients.has(client.id)) return;
  clients.delete(client.id);
  for (const cid of client.subs) channelSubs.get(cid)?.delete(client.id);
  decrementPresence(client.userId);
}

function incrementPresence(userId: string) {
  const prev = onlineUsers.get(userId) ?? 0;
  onlineUsers.set(userId, prev + 1);
  if (prev === 0) broadcastToWorkspacesOfUser(userId, { type: 'user:online', payload: { user_id: userId } });
}
function decrementPresence(userId: string) {
  const prev = onlineUsers.get(userId) ?? 0;
  if (prev <= 1) {
    onlineUsers.delete(userId);
    broadcastToWorkspacesOfUser(userId, { type: 'user:offline', payload: { user_id: userId } });
  } else {
    onlineUsers.set(userId, prev - 1);
  }
}

/**
 * Send to every socket subscribed to `channelId`. Optional excludeUserId
 * suppresses echoes (useful for typing — we don't show our own "is typing").
 */
export function broadcastToChannel(channelId: string, env: Envelope, excludeUserId?: string) {
  const set = channelSubs.get(channelId);
  if (!set || set.size === 0) return;
  const msg = JSON.stringify(env);
  for (const sid of set) {
    const c = clients.get(sid);
    if (!c) continue;
    if (excludeUserId && c.userId === excludeUserId) continue;
    if (c.socket.readyState === WebSocket.OPEN) c.socket.send(msg);
  }
}

/** Broadcast a payload to every socket of every member of every workspace the user is in. */
function broadcastToWorkspacesOfUser(userId: string, env: Envelope) {
  // Find all workspace_ids the user is in, then all users in those workspaces,
  // then send to every connected socket of those users.
  const peers = db().prepare(`
    SELECT DISTINCT m2.user_id
      FROM workspace_members m1
      JOIN workspace_members m2 ON m2.workspace_id = m1.workspace_id
     WHERE m1.user_id = ?
  `).all(userId) as Array<{ user_id: string }>;
  const peerSet = new Set(peers.map((p) => p.user_id));
  const msg = JSON.stringify(env);
  for (const c of clients.values()) {
    if (!peerSet.has(c.userId)) continue;
    if (c.socket.readyState === WebSocket.OPEN) c.socket.send(msg);
  }
}

export function getOnlineUserIds(): string[] {
  return [...onlineUsers.keys()];
}
