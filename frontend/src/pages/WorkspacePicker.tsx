import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { getToken } from '@/lib/auth';
import Modal from '@/components/Modal';
import type { Workspace } from '@/lib/types';

export default function WorkspacePicker() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Workspace[]>([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!getToken()) navigate('/sign-in', { replace: true });
    api.get<Workspace[]>('/api/workspaces').then(setItems);
  }, [navigate]);

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-ink-800 p-6 shadow-soft">
        <h1 className="mb-1 text-lg font-semibold">Your workspaces</h1>
        <p className="mb-4 text-[12.5px] text-muted">Pick one to open, or create a new team.</p>

        <ul className="space-y-2">
          {items.map((w) => (
            <li key={w.id}>
              <Link to={`/w/${w.id}`} className="flex items-center gap-3 rounded-lg border border-line bg-ink-700 px-3 py-2.5 hover:border-coral-500/40 hover:bg-ink-600">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-coral-500 text-sm font-semibold text-white">
                  {w.name[0]?.toUpperCase() || '?'}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{w.name}</div>
                  <div className="truncate text-[11px] text-muted font-mono">loop.app/{w.slug}</div>
                </div>
              </Link>
            </li>
          ))}
          {items.length === 0 && (
            <li className="rounded-lg border border-dashed border-line p-5 text-center text-[12.5px] text-muted">
              You're not in any workspaces yet. Create one to get started.
            </li>
          )}
        </ul>

        <button onClick={() => setCreating(true)} className="btn-primary mt-4 w-full">
          <Plus className="h-3.5 w-3.5" /> Create workspace
        </button>
      </div>

      {creating && <CreateModal onClose={() => setCreating(false)} onCreated={(id) => navigate(`/w/${id}`)} />}
    </main>
  );
}

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    try {
      const r = await api.post<{ id: string }>('/api/workspaces', { name, slug });
      onCreated(r.id);
    } catch (e: any) { setError(e.message); }
  }

  return (
    <Modal open onClose={onClose} title="New workspace">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="label">Name</label>
          <input required className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Engineering" />
        </div>
        <div>
          <label className="label">Slug (URL)</label>
          <input required className="input font-mono" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="acme" />
        </div>
        {error && <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px] text-danger">{error}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
          <button type="submit" className="btn-primary">Create</button>
        </div>
      </form>
    </Modal>
  );
}
