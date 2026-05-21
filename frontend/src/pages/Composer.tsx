import { useEffect, useRef, useState } from 'react';
import { Paperclip, Send, X } from 'lucide-react';
import { api } from '@/lib/api';
import { realtime } from '@/lib/realtime';
import { bytesShort } from '@/lib/format';

interface Props {
  channelId: string;
  parentId?: string;
  placeholder?: string;
}

/**
 * Multiline composer with file attachments.
 *
 * Behaviors:
 *   - Enter sends, Shift+Enter inserts newline
 *   - paste an image → it becomes an attachment
 *   - drag/drop files onto the textarea also attaches
 *   - typing emits ws "typing" events (throttled to once per 2s)
 */
export default function Composer({ channelId, parentId, placeholder }: Props) {
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastTypingRef = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-grow textarea up to a max height.
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(160, ta.scrollHeight) + 'px';
  }, [body]);

  function emitTyping() {
    const now = Date.now();
    if (now - lastTypingRef.current < 2000) return;
    lastTypingRef.current = now;
    realtime.typing(channelId, parentId);
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!body.trim() && files.length === 0) return;
    setBusy(true); setError(null);
    try {
      const fd = new FormData();
      fd.append('body', body);
      if (parentId) fd.append('parent_id', parentId);
      for (const f of files) fd.append('files', f);
      await api.postForm(`/api/channels/${channelId}/messages`, fd);
      setBody(''); setFiles([]);
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    const ff = Array.from(e.dataTransfer.files);
    if (ff.length) setFiles((s) => [...s, ...ff]);
  }
  function onPaste(e: React.ClipboardEvent) {
    const items = Array.from(e.clipboardData.items).filter((it) => it.kind === 'file');
    if (!items.length) return;
    const pasted = items.map((it) => it.getAsFile()).filter(Boolean) as File[];
    if (pasted.length) setFiles((s) => [...s, ...pasted]);
  }

  return (
    <form onSubmit={submit} onDrop={onDrop} onDragOver={(e) => e.preventDefault()}
      className="border-t border-line bg-ink-900 px-4 py-3">
      <div className="rounded-xl border border-line bg-ink-800 focus-within:border-coral-500/50 focus-within:ring-1 focus-within:ring-coral-500/50">
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2 border-b border-line p-2">
            {files.map((f, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg border border-line bg-ink-700 px-2 py-1 text-[12px]">
                <span className="font-mono text-[10.5px] text-muted">{f.name.split('.').pop()?.toUpperCase() ?? 'FILE'}</span>
                <span className="max-w-[160px] truncate">{f.name}</span>
                <span className="text-[10.5px] text-muted">{bytesShort(f.size)}</span>
                <button type="button" onClick={() => setFiles((s) => s.filter((_, j) => j !== i))} className="text-muted hover:text-danger">
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={textareaRef}
          value={body}
          rows={1}
          placeholder={placeholder ?? 'Message…'}
          onChange={(e) => { setBody(e.target.value); emitTyping(); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
          }}
          onPaste={onPaste}
          className="w-full resize-none bg-transparent px-3 py-2.5 text-[14px] outline-none placeholder:text-muted/70"
        />
        <div className="flex items-center justify-between border-t border-line px-2 py-1.5">
          <label className="cursor-pointer text-muted hover:text-text">
            <Paperclip className="h-4 w-4" />
            <input type="file" multiple className="hidden"
              onChange={(e) => { const ff = Array.from(e.target.files ?? []); if (ff.length) setFiles((s) => [...s, ...ff]); e.target.value = ''; }} />
          </label>
          <button type="submit" disabled={busy || (!body.trim() && files.length === 0)} className="btn-primary btn-xs">
            <Send className="h-3 w-3" /> Send
          </button>
        </div>
      </div>
      {error && <div className="mt-1 text-[11.5px] text-danger">{error}</div>}
      <div className="mt-1 text-[10.5px] text-muted">Enter to send · Shift+Enter for new line · paste or drop files</div>
    </form>
  );
}
