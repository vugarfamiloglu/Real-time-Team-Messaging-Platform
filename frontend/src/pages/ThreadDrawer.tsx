import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { realtime } from '@/lib/realtime';
import type { Message, ServerEvent } from '@/lib/types';
import MessageRow from './MessageRow';
import Composer from './Composer';

interface Props {
  channelId: string;
  parent: Message;
  onClose: () => void;
}

export default function ThreadDrawer({ channelId, parent, onClose }: Props) {
  const [replies, setReplies] = useState<Message[]>([]);
  const { data } = useQuery({
    queryKey: ['thread', parent.id],
    queryFn: () => api.get<Message[]>(`/api/channels/${channelId}/messages?parent_id=${parent.id}&limit=100`),
  });
  useEffect(() => { setReplies(data ?? []); }, [data]);

  useEffect(() => {
    const off = realtime.on((env: ServerEvent) => {
      if (env.type === 'message:created' && env.payload.parent_id === parent.id) {
        setReplies((rs) => rs.some((r) => r.id === env.payload.id) ? rs : [...rs, env.payload]);
      }
      if (env.type === 'message:updated' && env.payload.parent_id === parent.id) {
        setReplies((rs) => rs.map((r) => r.id === env.payload.id ? env.payload : r));
      }
      if (env.type === 'message:deleted' && env.payload.parent_id === parent.id) {
        setReplies((rs) => rs.filter((r) => r.id !== env.payload.id));
      }
      if (env.type === 'message:reactions') {
        setReplies((rs) => rs.map((r) => r.id === env.payload.message_id ? { ...r, reactions: env.payload.reactions } : r));
      }
    });
    return () => { off(); };
  }, [parent.id]);

  return (
    <aside className="flex h-full w-[420px] shrink-0 flex-col bg-ink-900 animate-slide-in">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <div className="font-semibold">Thread</div>
          <div className="text-[11.5px] text-muted">{replies.length} {replies.length === 1 ? 'reply' : 'replies'}</div>
        </div>
        <button onClick={onClose} className="btn-ghost btn-xs"><X className="h-3.5 w-3.5" /></button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-3">
        <MessageRow message={parent} compact={false} />
        <div className="my-3 h-px bg-line" />
        {replies.length === 0 ? (
          <div className="text-center text-[12px] text-muted py-6">No replies yet — be the first to respond.</div>
        ) : (
          replies.map((r) => <MessageRow key={r.id} message={r} compact={false} />)
        )}
      </div>

      <Composer channelId={channelId} parentId={parent.id} placeholder="Reply…" />
    </aside>
  );
}
