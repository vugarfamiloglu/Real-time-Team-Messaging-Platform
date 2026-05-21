import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { setSession } from '@/lib/auth';
import type { User } from '@/lib/types';

export default function SignUpPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null); setBusy(true);
    try {
      const r = await api.post<{ token: string; user: User }>('/api/auth/signup', { name, handle, email, password });
      setSession(r.token, r.user);
      navigate('/workspaces');
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-ink-800 p-6 shadow-soft">
        <div className="mb-5">
          <h1 className="text-lg font-semibold">Create your account</h1>
          <p className="text-[12px] text-muted">Join your team's workspace in seconds.</p>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label">Full name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="input" placeholder="Ada Lovelace" />
          </div>
          <div>
            <label className="label">Handle</label>
            <input required value={handle} onChange={(e) => setHandle(e.target.value)} className="input" placeholder="ada" />
          </div>
          <div>
            <label className="label">Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
          </div>
          <div>
            <label className="label">Password (8+ chars)</label>
            <input type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} className="input" />
          </div>
          {error && <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px] text-danger">{error}</div>}
          <button type="submit" disabled={busy} className="btn-primary w-full">
            <UserPlus className="h-3.5 w-3.5" /> {busy ? 'Creating…' : 'Create account'}
          </button>
        </form>

        <p className="mt-4 text-center text-[12.5px] text-muted">
          Already have one? <Link to="/sign-in" className="text-coral-400 hover:underline">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
