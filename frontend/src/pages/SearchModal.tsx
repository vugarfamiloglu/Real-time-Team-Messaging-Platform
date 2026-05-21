import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Hash, Lock, Search } from 'lucide-react';
import Modal from '@/components/Modal';
import Avatar from '@/components/Avatar';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import type { Channel, SearchHit } from '@/lib/types';

interface Props { open: boolean; onClose: () => void; channels: Channel[] }

export default function SearchModal({ open, onClose, channels }: Props) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [busy, setBusy] = useState(false);

  // Debounced search — typing stops triggering until 200 ms idle.
  useEffect(() => {
    if (!open) return;
    if (q.trim().length < 2) { setHits([]); return; }
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const r = await api.get<{ rows: SearchHit[] }>(`/api/search?q=${encodeURIComponent(q)}`);
        setHits(r.rows);
      } catch { setHits([]); }
      finally { setBusy(false); }
    }, 200);
    return () => clearTimeout(t);
  }, [q, open]);

  useEffect(() => { if (open) setQ(''); }, [open]);

  if (!open) return null;
  return (
    <Modal open={open} onClose={onClose} size="xl">
      <div className="flex items-center gap-2 border-b border-line pb-3">
        <Search className="h-4 w-4 text-muted" />
        <input
          autoFocus value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Search messages across all your channels…"
          className="flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted/70"
        />
        <span className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-muted">esc</span>
      </div>

      <ul className="mt-2 max-h-[60vh] overflow-y-auto">
        {q.trim().length < 2 ? (
          <li className="px-2 py-6 text-center text-[12.5px] text-muted">Type at least 2 characters to search.</li>
        ) : busy ? (
          <li className="px-2 py-6 text-center text-[12.5px] text-muted">Searching…</li>
        ) : hits.length === 0 ? (
          <li className="px-2 py-6 text-center text-[12.5px] text-muted">No matches.</li>
        ) : hits.map((h) => {
          const ch = channels.find((c) => c.id === h.channel_id);
          if (!ch) return null;
          return (
            <li key={h.id}>
              <Link to={`/w/${ch.workspace_id}/c/${ch.id}`} onClick={onClose}
                className="block rounded-md px-2 py-2 hover:bg-ink-700">
                <div className="flex items-center gap-2 text-[11px] text-muted">
                  {h.channel_kind === 'channel' ? <Hash className="h-3 w-3" /> : <span>@</span>}
                  <span>{h.channel_name}</span>
                  <span>·</span>
                  <span>{timeAgo(h.created_at)}</span>
                </div>
                <div className="mt-1 flex items-start gap-2">
                  <Avatar user={{ id: 'na', name: h.author_name, avatar_color: h.author_avatar_color }} size="xs" showStatus={false} />
                  <p className="text-[13px] leading-snug">
                    <span className="font-semibold">{h.author_name}: </span>
                    {h.body.length > 220 ? h.body.slice(0, 220) + '…' : h.body}
                  </p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
