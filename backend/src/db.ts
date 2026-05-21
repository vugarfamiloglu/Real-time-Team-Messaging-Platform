import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ENV } from './env';

let _db: Database.Database | null = null;

export function db(): Database.Database {
  if (_db) return _db;
  const file = path.resolve(ENV.DATABASE_PATH);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  _db = new Database(file);
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');
  migrate(_db);
  return _db;
}

export function uuid() {
  return crypto.randomUUID();
}

function migrate(d: Database.Database) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      handle        TEXT NOT NULL UNIQUE,
      name          TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_color  TEXT NOT NULL DEFAULT '#f87171',
      status_text   TEXT NOT NULL DEFAULT '',
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id          TEXT PRIMARY KEY,
      slug        TEXT NOT NULL UNIQUE,
      name        TEXT NOT NULL,
      owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS workspace_members (
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role         TEXT NOT NULL DEFAULT 'member',
      joined_at    TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY(workspace_id, user_id)
    );

    -- Channels live in a workspace. DMs are represented as a channel with kind='dm'
    -- so the message schema stays uniform.
    CREATE TABLE IF NOT EXISTS channels (
      id            TEXT PRIMARY KEY,
      workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      slug          TEXT,                                     -- only for kind=channel
      name          TEXT NOT NULL,
      kind          TEXT NOT NULL DEFAULT 'channel',          -- channel | dm
      private       INTEGER NOT NULL DEFAULT 0,
      topic         TEXT NOT NULL DEFAULT '',
      created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(workspace_id, slug)
    );
    CREATE INDEX IF NOT EXISTS idx_channels_workspace ON channels(workspace_id);

    CREATE TABLE IF NOT EXISTS channel_members (
      channel_id   TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      last_read_at TEXT,
      joined_at    TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY(channel_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id          TEXT PRIMARY KEY,
      channel_id  TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      author_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id   TEXT REFERENCES messages(id) ON DELETE CASCADE,    -- thread
      body        TEXT NOT NULL,
      edited_at   TEXT,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages(channel_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_parent  ON messages(parent_id);

    -- Reactions: one row per (message, user, emoji).
    CREATE TABLE IF NOT EXISTS reactions (
      message_id  TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji       TEXT NOT NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY(message_id, user_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS files (
      id           TEXT PRIMARY KEY,
      message_id   TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      uploader_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      filename     TEXT NOT NULL,
      stored_name  TEXT NOT NULL,    -- on-disk path under UPLOADS_DIR
      mime         TEXT NOT NULL,
      size_bytes   INTEGER NOT NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_files_message ON files(message_id);

    -- Full-text search across messages. We mirror the body into a contentless
    -- FTS5 table and keep it in sync via triggers.
    CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
      body, message_id UNINDEXED, channel_id UNINDEXED, author_id UNINDEXED,
      tokenize = 'unicode61 remove_diacritics 2'
    );

    -- Trigger glue: insert/update/delete on messages mirrors into fts.
    CREATE TRIGGER IF NOT EXISTS trg_messages_ai AFTER INSERT ON messages BEGIN
      INSERT INTO messages_fts(rowid, body, message_id, channel_id, author_id)
      VALUES (NEW.rowid, NEW.body, NEW.id, NEW.channel_id, NEW.author_id);
    END;
    CREATE TRIGGER IF NOT EXISTS trg_messages_ad AFTER DELETE ON messages BEGIN
      DELETE FROM messages_fts WHERE rowid = OLD.rowid;
    END;
    CREATE TRIGGER IF NOT EXISTS trg_messages_au AFTER UPDATE ON messages BEGIN
      DELETE FROM messages_fts WHERE rowid = OLD.rowid;
      INSERT INTO messages_fts(rowid, body, message_id, channel_id, author_id)
      VALUES (NEW.rowid, NEW.body, NEW.id, NEW.channel_id, NEW.author_id);
    END;
  `);
}
