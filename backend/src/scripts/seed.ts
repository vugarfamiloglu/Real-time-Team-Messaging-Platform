/**
 * Demo seed. Wipes and reinserts a deterministic dataset:
 *   - 4 users (alice, bob, carol, dave) with password "loopdemo123"
 *   - 1 workspace "Acme" with all four as members
 *   - 5 channels (general, engineering, design, random, announcements)
 *   - 1 DM between alice and bob
 *   - 30+ messages of realistic conversation, with one thread + one reaction
 *
 * Safe to re-run.
 */
import '../env';
import bcrypt from 'bcryptjs';
import { db, uuid } from '../db';

async function seed() {
  const d = db();
  d.exec(`
    DELETE FROM reactions;
    DELETE FROM files;
    DELETE FROM messages;
    DELETE FROM channel_members;
    DELETE FROM channels;
    DELETE FROM workspace_members;
    DELETE FROM workspaces;
    DELETE FROM users;
  `);

  const pw = await bcrypt.hash('loopdemo123', 10);
  const users = [
    { handle: 'alice',  name: 'Alice Chen',     email: 'alice@acme.dev',  color: '#f87171' },
    { handle: 'bob',    name: 'Bob Martinez',   email: 'bob@acme.dev',    color: '#60a5fa' },
    { handle: 'carol',  name: 'Carol Singh',    email: 'carol@acme.dev',  color: '#34d399' },
    { handle: 'dave',   name: 'Dave Okonkwo',   email: 'dave@acme.dev',   color: '#fbbf24' },
  ];
  const userId: Record<string, string> = {};
  for (const u of users) {
    const id = uuid();
    userId[u.handle] = id;
    d.prepare(`INSERT INTO users(id, email, handle, name, password_hash, avatar_color) VALUES(?, ?, ?, ?, ?, ?)`)
      .run(id, u.email, u.handle, u.name, pw, u.color);
  }

  // Workspace + members.
  const wsId = uuid();
  d.prepare(`INSERT INTO workspaces(id, slug, name, owner_id) VALUES(?, 'acme', 'Acme', ?)`)
    .run(wsId, userId.alice);
  for (const h of Object.keys(userId)) {
    d.prepare(`INSERT INTO workspace_members(workspace_id, user_id, role) VALUES(?, ?, ?)`)
      .run(wsId, userId[h], h === 'alice' ? 'owner' : 'member');
  }

  // Channels.
  const channels: Array<{ slug: string; name: string; topic: string; private?: boolean }> = [
    { slug: 'general',       name: 'general',       topic: 'Company-wide chatter and announcements.' },
    { slug: 'engineering',   name: 'engineering',   topic: 'Code, deploys, RFCs, incidents.' },
    { slug: 'design',        name: 'design',        topic: 'Design crits, mockups, brand.' },
    { slug: 'random',        name: 'random',        topic: 'Anything goes. Memes welcome.' },
    { slug: 'announcements', name: 'announcements', topic: 'Read-only company news.' },
  ];
  const channelId: Record<string, string> = {};
  for (const c of channels) {
    const id = uuid();
    channelId[c.slug] = id;
    d.prepare(`INSERT INTO channels(id, workspace_id, slug, name, kind, private, topic, created_by) VALUES(?, ?, ?, ?, 'channel', ?, ?, ?)`)
      .run(id, wsId, c.slug, c.name, c.private ? 1 : 0, c.topic, userId.alice);
    for (const h of Object.keys(userId)) {
      d.prepare(`INSERT INTO channel_members(channel_id, user_id) VALUES(?, ?)`).run(id, userId[h]);
    }
  }

  // DM between alice and bob.
  const dmId = uuid();
  d.prepare(`INSERT INTO channels(id, workspace_id, name, kind, created_by) VALUES(?, ?, '', 'dm', ?)`)
    .run(dmId, wsId, userId.alice);
  d.prepare(`INSERT INTO channel_members(channel_id, user_id) VALUES(?, ?), (?, ?)`)
    .run(dmId, userId.alice, dmId, userId.bob);

  // Messages — a small day-by-day script for #engineering.
  const now = Date.now();
  const script: Array<[number /*minutesAgo*/, keyof typeof userId, string, string]> = [
    // [minutes-ago, author, channelSlug, body]
    [60 * 26, 'alice',  'general',      "Welcome to Acme everyone. We're going to use Loop for team chat from now on."],
    [60 * 25, 'bob',    'general',      "Yay! Slack-free zone."],
    [60 * 24, 'carol',  'general',      "Beautiful UI 👀"],
    [60 * 23, 'alice',  'engineering',  "Heads up: deploying the payments service to staging in 10 min."],
    [60 * 22.5, 'bob',  'engineering',  "Acknowledged. I'll watch the dashboards."],
    [60 * 22, 'dave',   'engineering',  "Any breaking schema changes?"],
    [60 * 21.7, 'alice','engineering',  "One — `orders.total_cents` is now NOT NULL. Backfilled in the migration."],
    [60 * 20, 'bob',    'engineering',  "Deploy looks clean. P99 latency is up slightly, will profile."],
    [60 * 19, 'carol',  'design',       "New checkout mocks: figma.com/acme-checkout-v2"],
    [60 * 18.8, 'dave', 'design',       "Love the warmer accent. Reminds me of the old Stripe checkout."],
    [60 * 18, 'alice',  'design',       "Mind if I push this to staging?"],
    [60 * 17.5, 'carol','design',       "Go for it 🚀"],
    [60 * 15, 'bob',    'random',       "Anyone seen a good documentary recently?"],
    [60 * 14, 'dave',   'random',       "The one on the JPL Mars rover is excellent."],
    [60 * 13, 'alice',  'random',       "+1, the cinematography is wild."],
    [60 * 6,  'alice',  'engineering',  "Incident — payments returning 500 on EU traffic. On it."],
    [60 * 5.8,'bob',    'engineering',  "I see it too. Rollback to v124?"],
    [60 * 5.5,'alice',  'engineering',  "Yeah, rolling back. ETA 2 min."],
    [60 * 5,  'alice',  'engineering',  "Rolled back. Errors dropping."],
    [60 * 4.8,'carol',  'engineering',  "👍"],
    [60 * 3,  'dave',   'announcements',"Half-day Friday for everyone. Enjoy the long weekend ✨"],
    [60 * 2,  'alice',  'general',      "Reminder: weekly standup at 10am sharp."],
    [60 * 1,  'bob',    'general',      "Coffee anyone?"],
    [50,      'carol',  'general',      "yes ☕"],
    // Recent
    [10, 'alice', 'engineering', "Bumping the postmortem doc to today: docs.acme/postmortem-eu-payments"],
    [8,  'bob',   'engineering', "Reading now. Section 4 is great."],
    [3,  'dave',  'random',      "Friday meme thread incoming."],
    [2,  'carol', 'random',      "Bring it on."],
  ];

  for (const [mAgo, who, slug, body] of script) {
    const ts = new Date(now - mAgo * 60_000).toISOString().replace('T', ' ').replace('Z', '');
    d.prepare(`INSERT INTO messages(id, channel_id, author_id, body, created_at) VALUES(?, ?, ?, ?, ?)`)
      .run(uuid(), channelId[slug], userId[who], body, ts);
  }

  // One thread on the latest #engineering postmortem message.
  const postmortemMsg = d.prepare(`SELECT id FROM messages WHERE channel_id = ? AND body LIKE 'Bumping the postmortem%' LIMIT 1`)
    .get(channelId.engineering) as { id: string };
  if (postmortemMsg) {
    d.prepare(`INSERT INTO messages(id, channel_id, author_id, parent_id, body) VALUES(?, ?, ?, ?, ?)`)
      .run(uuid(), channelId.engineering, userId.dave,  postmortemMsg.id, "Could we add a 'detection latency' metric?");
    d.prepare(`INSERT INTO messages(id, channel_id, author_id, parent_id, body) VALUES(?, ?, ?, ?, ?)`)
      .run(uuid(), channelId.engineering, userId.alice, postmortemMsg.id, "Yes — adding now. Good catch.");
  }

  // One reaction.
  const helloMsg = d.prepare(`SELECT id FROM messages WHERE channel_id = ? AND body LIKE 'Welcome%' LIMIT 1`)
    .get(channelId.general) as { id: string };
  if (helloMsg) {
    d.prepare(`INSERT INTO reactions(message_id, user_id, emoji) VALUES(?, ?, ?), (?, ?, ?)`)
      .run(helloMsg.id, userId.bob, '🎉', helloMsg.id, userId.carol, '🎉');
  }

  // DM messages.
  d.prepare(`INSERT INTO messages(id, channel_id, author_id, body) VALUES(?, ?, ?, ?)`)
    .run(uuid(), dmId, userId.alice, 'hey bob, can you review the deploy plan for tomorrow?');
  d.prepare(`INSERT INTO messages(id, channel_id, author_id, body) VALUES(?, ?, ?, ?)`)
    .run(uuid(), dmId, userId.bob, 'on it — sending notes by EOD');

  console.log(`
Seeded:
  workspace:  Acme  (slug: acme)
  channels:   ${channels.length} (#general, #engineering, #design, #random, #announcements)
  DM:         alice ↔ bob

  Users (password: "loopdemo123"):
${users.map((u) => `    ${u.email}  →  @${u.handle}  (${u.name})`).join('\n')}

  Open http://localhost:5173 and sign in. Open a SECOND browser (or incognito)
  with another user to see live presence + typing in action.
  `);
}

seed().catch((e) => { console.error(e); process.exit(1); });
