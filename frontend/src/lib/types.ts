export interface User {
  id: string;
  email: string;
  handle: string;
  name: string;
  avatar_color: string;
  status_text?: string;
}

export interface Workspace {
  id: string;
  slug: string;
  name: string;
  owner_id: string;
}

export interface Channel {
  id: string;
  workspace_id: string;
  name: string;
  slug: string | null;
  kind: 'channel' | 'dm';
  private: 0 | 1;
  topic: string;
  last_message_at: string | null;
  last_read_at: string | null;
  member_count: number;
  other_user: User | null;
}

export interface Reaction {
  emoji: string;
  count: number;
  user_ids: string[];
}

export interface FileAttachment {
  id: string;
  message_id: string;
  filename: string;
  mime: string;
  size_bytes: number;
}

export interface Message {
  id: string;
  channel_id: string;
  author_id: string;
  author_handle: string;
  author_name: string;
  author_avatar_color: string;
  parent_id: string | null;
  body: string;
  edited_at: string | null;
  created_at: string;
  reactions: Reaction[];
  files: FileAttachment[];
  reply_count: number;
}

export interface SearchHit {
  id: string;
  body: string;
  created_at: string;
  channel_id: string;
  channel_name: string;
  channel_kind: 'channel' | 'dm';
  author_handle: string;
  author_name: string;
  author_avatar_color: string;
}

// --- WS envelopes ---

export type ServerEvent =
  | { type: 'hello';            payload: { user_id: string; online_user_ids: string[] } }
  | { type: 'message:created';  payload: Message }
  | { type: 'message:updated';  payload: Message }
  | { type: 'message:deleted';  payload: { id: string; channel_id: string; parent_id: string | null } }
  | { type: 'message:reactions';payload: { message_id: string; channel_id: string; reactions: Reaction[] } }
  | { type: 'user:typing';      payload: { user_id: string; channel_id: string; parent_id?: string } }
  | { type: 'user:online';      payload: { user_id: string } }
  | { type: 'user:offline';     payload: { user_id: string } };

export type ClientEvent =
  | { type: 'subscribe';   payload: { channel_ids: string[] } }
  | { type: 'unsubscribe'; payload: { channel_ids: string[] } }
  | { type: 'typing';      payload: { channel_id: string; parent_id?: string } };
