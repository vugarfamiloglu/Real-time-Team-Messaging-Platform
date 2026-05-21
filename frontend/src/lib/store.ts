import { create } from 'zustand';

interface State {
  // Set of user_ids currently online (from `hello` + `user:online`/`user:offline`).
  onlineUsers: Set<string>;
  // (channelId,parentId?) → array of typing user_ids, kept fresh-only by timestamps.
  typing: Map<string, { user_id: string; ts: number }[]>;

  setOnlineBulk: (ids: string[]) => void;
  setOnline: (id: string, online: boolean) => void;
  pushTyping: (channelId: string, userId: string, parentId?: string) => void;
  getTypingFor: (channelId: string, parentId?: string) => string[];
}

const TYPING_TTL_MS = 5_000;

function keyOf(channelId: string, parentId?: string) {
  return parentId ? `${channelId}:${parentId}` : channelId;
}

export const useRealtimeStore = create<State>((set, get) => ({
  onlineUsers: new Set(),
  typing: new Map(),

  setOnlineBulk: (ids) => set({ onlineUsers: new Set(ids) }),
  setOnline: (id, online) => set((s) => {
    const next = new Set(s.onlineUsers);
    online ? next.add(id) : next.delete(id);
    return { onlineUsers: next };
  }),

  pushTyping: (channelId, userId, parentId) => set((s) => {
    const next = new Map(s.typing);
    const k = keyOf(channelId, parentId);
    const arr = (next.get(k) ?? []).filter((t) => t.user_id !== userId);
    arr.push({ user_id: userId, ts: Date.now() });
    next.set(k, arr);
    return { typing: next };
  }),

  getTypingFor: (channelId, parentId) => {
    const arr = get().typing.get(keyOf(channelId, parentId)) ?? [];
    const cutoff = Date.now() - TYPING_TTL_MS;
    return arr.filter((t) => t.ts > cutoff).map((t) => t.user_id);
  },
}));
