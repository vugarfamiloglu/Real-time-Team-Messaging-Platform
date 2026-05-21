import type { ClientEvent, ServerEvent } from './types';
import { getToken } from './auth';

type Listener = (e: ServerEvent) => void;

/**
 * Persistent WebSocket client. Reconnects with backoff. Re-subscribes the
 * caller-tracked channel set on every reconnect so the consumer doesn't have
 * to remember to do it.
 */
class RealtimeClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private subs = new Set<string>();
  private retryMs = 500;
  private alive = false;

  connect() {
    if (this.ws && this.ws.readyState <= 1) return; // already opening / open
    const token = getToken();
    if (!token) return;

    // Token is sent via the second arg of the WebSocket constructor as a
    // "subprotocol". The backend extracts "bearer.<token>".
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    const ws = new WebSocket(url, [`bearer.${token}`]);
    this.ws = ws;

    ws.onopen = () => {
      this.alive = true;
      this.retryMs = 500;
      // Re-establish subscriptions.
      if (this.subs.size) this.send({ type: 'subscribe', payload: { channel_ids: [...this.subs] } });
    };
    ws.onmessage = (ev) => {
      try {
        const env: ServerEvent = JSON.parse(ev.data);
        for (const l of this.listeners) l(env);
      } catch { /* ignore */ }
    };
    ws.onclose = () => {
      this.alive = false;
      this.ws = null;
      // Reconnect with capped exponential backoff.
      this.retryMs = Math.min(15_000, this.retryMs * 1.7 | 0);
      setTimeout(() => this.connect(), this.retryMs);
    };
    ws.onerror = () => { try { ws.close(); } catch {} };
  }

  disconnect() {
    if (this.ws) { try { this.ws.close(); } catch {} this.ws = null; }
  }

  isConnected() { return this.alive; }

  on(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  subscribe(channelIds: string[]) {
    const fresh = channelIds.filter((c) => !this.subs.has(c));
    if (!fresh.length) return;
    for (const c of fresh) this.subs.add(c);
    this.send({ type: 'subscribe', payload: { channel_ids: fresh } });
  }
  unsubscribe(channelIds: string[]) {
    for (const c of channelIds) this.subs.delete(c);
    this.send({ type: 'unsubscribe', payload: { channel_ids: channelIds } });
  }

  typing(channelId: string, parentId?: string) {
    this.send({ type: 'typing', payload: { channel_id: channelId, parent_id: parentId } });
  }

  private send(env: ClientEvent) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(env));
  }
}

export const realtime = new RealtimeClient();
