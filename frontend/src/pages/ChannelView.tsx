import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Hash, Lock, Pin, Users, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { realtime } from '@/lib/realtime';
import { useRealtimeStore } from '@/lib/store';
import type { Channel, Message, ServerEvent, User } from '@/lib/types';
import { dayLabel } from '@/lib/format';
import MessageRow from './MessageRow';
import Composer from './Composer';
import ThreadDrawer from './ThreadDrawer';

interface Props { channels: Channel[]; members: User[] }

export default function ChannelView({ channels, members }: Props) {
  const { channelId } = useParams();
  const channel = channels.find((c) => c.id === channelId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [threadParent, setThreadParent] = useState<Message | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Load initial page.
  const { data, isLoading } = useQuery({
    queryKey: ['messages', channelId],
    queryFn: () => api.get<Message[]>(`/api/channels/${channelId}/messages?limit=50`),
    enabled: !!channelId,
  });

  useEffect(() => { setMessages(data ?? []); }, [data]);

  // Mark channel as read on view + new message.
  useEffect(() => {
    if (!channelId) return;
    api.post(`/api/channels/${channelId}/read`).catch(() => {});
  }, [channelId, messages.length]);

  // Wire WS event listener that mutates the local message list.
  useEffect(() => {
    const off = realtime.on((env: ServerEvent) => {
      switch (env.type) {
        case 'message:created':
          if (env.payload.channel_id !== channelId) return;
          // Only append top-level here; thread replies are bumped via the
          // parent's reply_count and handled inside ThreadDrawer.
          if (env.payload.parent_id) {
            setMessages((ms) => ms.map((m) => m.id === env.payload.parent_id ? { ...m, reply_count: m.reply_count + 1 } : m));
            return;
          }
          setMessages((ms) => ms.some((m) => m.id === env.payload.id) ? ms : [...ms, env.payload]);
          break;
        case 'message:updated':
          if (env.payload.channel_id !== channelId) return;
          setMessages((ms) => ms.map((m) => m.id === env.payload.id ? env.payload : m));
          break;
        case 'message:deleted':
          if (env.payload.channel_id !== channelId) return;
          if (env.payload.parent_id) {
            setMessages((ms) => ms.map((m) => m.id === env.payload.parent_id ? { ...m, reply_count: Math.max(0, m.reply_count - 1) } : m));
            return;
          }
          setMessages((ms) => ms.filter((m) => m.id !== env.payload.id));
          break;
        case 'message:reactions':
          if (env.payload.channel_id !== channelId) return;
          setMessages((ms) => ms.map((m) => m.id === env.payload.message_id ? { ...m, reactions: env.payload.reactions } : m));
          break;
      }
    });
    return () => { off(); };
  }, [channelId]);

  // Auto-scroll to bottom when new message lands and we're already near the bottom.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 200;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const grouped = useMemo(() => groupByDay(messages), [messages]);

  if (!channel) return <div className="flex h-full items-center justify-center text-muted">Channel not found.</div>;
  if (isLoading)  return <div className="flex h-full items-center justify-center text-muted">Loading messages…</div>;

  return (
    <div className="flex h-full">
      <div className={`flex flex-col min-w-0 flex-1 ${threadParent ? 'border-r border-line' : ''}`}>
        <Header channel={channel} memberCount={channel.member_count} />

        <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <EmptyChannel channel={channel} />
          ) : (
            grouped.map(({ day, items }) => (
              <div key={day}>
                <DayDivider label={day} />
                {items.map((m, i) => {
                  const prev = items[i - 1];
                  const compact = prev && prev.author_id === m.author_id && minutesBetween(prev.created_at, m.created_at) < 5;
                  return (
                    <MessageRow
                      key={m.id}
                      message={m}
                      compact={!!compact}
                      onReply={() => setThreadParent(m)}
                    />
                  );
                })}
              </div>
            ))
          )}
        </div>

        <TypingBanner channelId={channel.id} members={members} />
        <Composer channelId={channel.id} placeholder={`Message ${channel.kind === 'dm' ? channel.other_user?.name : '#' + channel.name}`} />
      </div>

      {threadParent && (
        <ThreadDrawer
          channelId={channel.id}
          parent={threadParent}
          onClose={() => setThreadParent(null)}
        />
      )}
    </div>
  );
}

function Header({ channel, memberCount }: { channel: Channel; memberCount: number }) {
  return (
    <header className="flex items-center justify-between border-b border-line bg-ink-900/60 px-4 py-3 backdrop-blur">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-ink-700 text-muted">
          {channel.kind === 'dm'
            ? <span className="text-[11px] font-semibold">@</span>
            : channel.private ? <Lock className="h-3.5 w-3.5" /> : <Hash className="h-3.5 w-3.5" />}
        </span>
        <div>
          <div className="font-semibold leading-tight">
            {channel.kind === 'dm' ? channel.other_user?.name : channel.name}
          </div>
          {channel.topic && <div className="text-[11px] text-muted">{channel.topic}</div>}
        </div>
      </div>
      <div className="flex items-center gap-3 text-[11.5px] text-muted">
        <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {memberCount}</span>
      </div>
    </header>
  );
}

function EmptyChannel({ channel }: { channel: Channel }) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-coral-500/15 text-coral-400">
        {channel.kind === 'dm' ? <span className="text-xl">@</span> : <Hash className="h-6 w-6" />}
      </div>
      <h2 className="mt-3 text-lg font-semibold">
        {channel.kind === 'dm' ? `This is the start of your DM with ${channel.other_user?.name}` : `Welcome to #${channel.name}`}
      </h2>
      <p className="mt-1 max-w-md text-[12.5px] text-muted">
        {channel.kind === 'dm' ? 'Messages here are private — only the two of you can see them.' : channel.topic || 'Start the conversation. Pin important messages, share files, and react with emojis.'}
      </p>
    </div>
  );
}

function DayDivider({ label }: { label: string }) {
  return (
    <div className="my-4 flex items-center gap-3">
      <div className="h-px flex-1 bg-line" />
      <span className="rounded-full border border-line bg-ink-800 px-3 py-0.5 text-[10.5px] font-medium uppercase tracking-wider text-muted">{label}</span>
      <div className="h-px flex-1 bg-line" />
    </div>
  );
}

function TypingBanner({ channelId, members }: { channelId: string; members: User[] }) {
  const typing = useRealtimeStore((s) => s.getTypingFor(channelId));
  // Trigger re-render every 800 ms so typing entries time out.
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 800);
    return () => clearInterval(t);
  }, []);

  if (typing.length === 0) return <div className="h-5 px-4" />;
  const names = typing.map((id) => members.find((m) => m.id === id)?.name ?? '…');
  const label = names.length === 1 ? `${names[0]} is typing…`
              : names.length === 2 ? `${names[0]} and ${names[1]} are typing…`
              : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more are typing…`;
  return (
    <div className="h-5 px-4 text-[11.5px] text-muted">
      <span className="inline-block h-1 w-1 rounded-full bg-coral-400 animate-pulse-dot mr-1" />
      {label}
    </div>
  );
}

// --- helpers ---

function groupByDay(ms: Message[]): { day: string; items: Message[] }[] {
  const groups: { day: string; items: Message[] }[] = [];
  for (const m of ms) {
    const day = dayLabel(m.created_at);
    if (groups.length === 0 || groups[groups.length - 1].day !== day) groups.push({ day, items: [] });
    groups[groups.length - 1].items.push(m);
  }
  return groups;
}
function minutesBetween(a: string, b: string): number {
  return (+new Date(b) - +new Date(a)) / 60_000;
}
