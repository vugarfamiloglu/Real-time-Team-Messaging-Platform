import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { api } from '@/lib/api';
import { setSession } from '@/lib/auth';
import type { User } from '@/lib/types';

export default function SignInPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setBusy(true);
    try {
      const r = await api.post<{ token: string; user: User }>('/api/auth/login', { email, password });
      setSession(r.token, r.user);
      navigate('/workspaces');
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-ink-800 p-6 shadow-soft">
        <div className="mb-5 flex items-center gap-2">
          <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-coral-500 text-white shadow-glow">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><path d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 5a3 3 0 110 6 3 3 0 010-6zm0 13c-2.6 0-4.9-1.3-6.3-3.3.5-1.6 3-2.5 6.3-2.5 3.3 0 5.8.9 6.3 2.5A7.96 7.96 0 0112 20z"/></svg>
          </div>
          <div>
            <h1 className="text-lg font-semibold">Loop</h1>
            <p className="text-[11px] text-muted">Real-time team messaging</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label">Email</label>
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
          </div>
          <div>
            <label className="label">Password</label>
            <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="input" />
          </div>
          {error && <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px] text-danger">{error}</div>}
          <button type="submit" disabled={busy} className="btn-primary w-full">
            <LogIn className="h-3.5 w-3.5" /> {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="mt-4 text-center text-[12.5px] text-muted">
          New here? <Link to="/sign-up" className="text-coral-400 hover:underline">Create an account</Link>
        </p>
      </div>
    </main>
  );
}
