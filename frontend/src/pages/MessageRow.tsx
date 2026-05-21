import { useState } from 'react';
import { Edit2, MessageSquare, Smile, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { getUser } from '@/lib/auth';
import { timeShort } from '@/lib/format';
import Avatar from '@/components/Avatar';
import ConfirmModal from '@/components/ConfirmModal';
import type { Message } from '@/lib/types';

const COMMON_EMOJI = ['👍', '🎉', '❤️', '😄', '👀', '🚀', '🙏', '🔥'];

interface Props {
  message: Message;
  compact: boolean;
  onReply?: () => void;
}

export default function MessageRow({ message, compact, onReply }: Props) {
  const me = getUser()!;
  const [editing, setEditing] = useState(false);
  const [editVal, setEditVal] = useState(message.body);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const mine = message.author_id === me.id;

  async function react(emoji: string) {
    await api.post(`/api/messages/${message.id}/react`, { emoji });
    setPickerOpen(false);
  }
  async function save() {
    if (!editVal.trim()) return;
    await api.patch(`/api/messages/${message.id}`, { body: editVal });
    setEditing(false);
  }

  return (
    <div className="group relative -mx-2 rounded-md px-2 py-0.5 hover:bg-ink-800/70">
      <div className="flex gap-3">
        <div className="w-9 shrink-0">
          {!compact && <Avatar user={{ id: message.author_id, name: message.author_name, avatar_color: message.author_avatar_color }} size="md" />}
          {compact && <span className="block pt-1 text-[10px] text-muted opacity-0 group-hover:opacity-100">{timeShort(message.created_at)}</span>}
        </div>
        <div className="min-w-0 flex-1">
          {!compact && (
            <div className="flex items-baseline gap-2">
              <span className="font-semibold">{message.author_name}</span>
              <span className="text-[10.5px] text-muted">{timeShort(message.created_at)}</span>
              {message.edited_at && <span className="text-[10px] text-muted">(edited)</span>}
            </div>
          )}
          {editing ? (
            <div className="mt-1 space-y-1">
              <textarea autoFocus value={editVal} onChange={(e) => setEditVal(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); } if (e.key === 'Escape') setEditing(false); }}
                rows={Math.min(6, editVal.split('\n').length + 1)}
                className="input text-[13.5px]" />
              <div className="flex justify-end gap-2 text-[11.5px]">
                <button onClick={() => setEditing(false)} className="text-muted hover:text-text">Cancel</button>
                <button onClick={save} className="text-coral-400 hover:underline">Save (Enter)</button>
              </div>
            </div>
          ) : (
            <p className="msg-body text-[13.5px] leading-relaxed">{message.body}</p>
          )}

          {message.files.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-2">
              {message.files.map((f) => (
                <li key={f.id}>
                  {f.mime.startsWith('image/') ? (
                    <a href={`/api/files/${f.id}`} target="_blank" rel="noreferrer">
                      <img src={`/api/files/${f.id}`} alt={f.filename}
                        className="max-h-48 max-w-xs rounded-lg border border-line object-cover" />
                    </a>
                  ) : (
                    <a href={`/api/files/${f.id}`} target="_blank" rel="noreferrer"
                       className="inline-flex items-center gap-2 rounded-lg border border-line bg-ink-700 px-3 py-2 text-[12.5px] hover:border-coral-500/40">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded bg-ink-600 text-[10px]">{f.filename.split('.').pop()?.toUpperCase() ?? 'FILE'}</span>
                      <div className="min-w-0">
                        <div className="truncate font-medium">{f.filename}</div>
                        <div className="text-[10.5px] text-muted">{Math.round(f.size_bytes / 1024)} KB</div>
                      </div>
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}

          {message.reactions.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-1">
              {message.reactions.map((r) => (
                <li key={r.emoji}>
                  <button onClick={() => react(r.emoji)}
                    className={clsx(
                      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] transition-colors',
                      r.user_ids.includes(me.id) ? 'border-coral-400/60 bg-coral-500/15' : 'border-line bg-ink-700 hover:border-line/80',
                    )}>
                    <span>{r.emoji}</span>
                    <span className="num">{r.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!message.parent_id && message.reply_count > 0 && onReply && (
            <button onClick={onReply}
              className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-line bg-ink-800 px-2 py-1 text-[11.5px] text-coral-400 hover:bg-ink-700">
              <MessageSquare className="h-3 w-3" />
              {message.reply_count} {message.reply_count === 1 ? 'reply' : 'replies'} →
            </button>
          )}
        </div>
      </div>

      {/* Hover toolbar */}
      <div className="absolute -top-3 right-2 z-10 hidden gap-0.5 rounded-md border border-line bg-ink-800 shadow-soft group-hover:flex">
        <div className="relative">
          <button onClick={() => setPickerOpen((v) => !v)} className="px-1.5 py-1 text-muted hover:text-text" title="React"><Smile className="h-3.5 w-3.5" /></button>
          {pickerOpen && (
            <div className="absolute right-0 top-7 z-20 flex gap-0.5 rounded-md border border-line bg-ink-800 p-1 shadow-soft">
              {COMMON_EMOJI.map((e) => (
                <button key={e} onClick={() => react(e)} className="rounded px-1.5 py-0.5 text-base hover:bg-ink-700">{e}</button>
              ))}
            </div>
          )}
        </div>
        {onReply && !message.parent_id && (
          <button onClick={onReply} className="px-1.5 py-1 text-muted hover:text-text" title="Reply in thread"><MessageSquare className="h-3.5 w-3.5" /></button>
        )}
        {mine && (
          <>
            <button onClick={() => { setEditing(true); setEditVal(message.body); }} className="px-1.5 py-1 text-muted hover:text-text" title="Edit"><Edit2 className="h-3.5 w-3.5" /></button>
            <button onClick={() => setConfirmDelete(true)} className="px-1.5 py-1 text-muted hover:text-danger" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
          </>
        )}
      </div>

      <ConfirmModal
        open={confirmDelete}
        title="Delete message"
        destructive
        message="Delete this message? Replies in its thread will be removed too."
        confirmLabel="Delete"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await api.del(`/api/messages/${message.id}`);
          setConfirmDelete(false);
        }}
      />
    </div>
  );
}
