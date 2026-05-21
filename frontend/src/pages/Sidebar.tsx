import { useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { Hash, Lock, LogOut, Plus, Search, Settings } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { clearSession, getUser } from '@/lib/auth';
import { realtime } from '@/lib/realtime';
import Avatar from '@/components/Avatar';
import Modal from '@/components/Modal';
import ConfirmModal from '@/components/ConfirmModal';
import type { Channel, User, Workspace } from '@/lib/types';

interface Props {
  workspace: Workspace;
  workspaces: Workspace[];
  channels: Channel[];
  members: User[];
  onOpenSearch: () => void;
}

/**
 * Two columns of the 3-column app: the workspace rail (narrow) + the
 * channel/DM sidebar.
 */
export default function Sidebar({ workspace, workspaces, channels, members, onOpenSearch }: Props) {
  const me = getUser()!;
  const navigate = useNavigate();
  const { channelId } = useParams();
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [newChannelOpen, setNewChannelOpen] = useState(false);
  const [dmPickerOpen, setDmPickerOpen] = useState(false);

  const realChannels = channels.filter((c) => c.kind === 'channel');
  const dms = channels.filter((c) => c.kind === 'dm');

  return (
    <>
      {/* Workspace rail */}
      <aside className="flex h-screen w-16 shrink-0 flex-col items-center border-r border-line bg-ink-950 py-3 gap-2">
        {workspaces.map((w) => (
          <Link key={w.id} to={`/w/${w.id}`} title={w.name}
            className={clsx(
              'inline-flex h-10 w-10 items-center justify-center rounded-xl text-sm font-semibold transition-all',
              w.id === workspace.id
                ? 'bg-coral-500 text-white shadow-glow'
                : 'bg-ink-800 text-muted hover:bg-ink-700 hover:text-text',
            )}>
            {w.name[0]?.toUpperCase() || '?'}
          </Link>
        ))}
        <Link to="/workspaces" title="All workspaces" className="mt-1 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-ink-800 text-muted hover:bg-ink-700 hover:text-text">
          <Plus className="h-4 w-4" />
        </Link>

        <div className="mt-auto flex flex-col items-center gap-2">
          <button onClick={onOpenSearch} title="Search (⌘K)" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-ink-800 text-muted hover:bg-ink-700 hover:text-text">
            <Search className="h-4 w-4" />
          </button>
          <button title="Profile" className="relative">
            <Avatar user={me} size="md" showStatus={false} />
          </button>
          <button onClick={() => setSignOutOpen(true)} title="Sign out" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-ink-800 text-muted hover:bg-danger/20 hover:text-danger">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Channel sidebar */}
      <aside className="flex h-screen w-64 shrink-0 flex-col border-r border-line bg-ink-800">
        <header className="border-b border-line px-4 py-3">
          <div className="text-base font-semibold leading-tight">{workspace.name}</div>
          <div className="text-[11px] text-muted font-mono">loop.app/{workspace.slug}</div>
        </header>

        <nav className="flex-1 overflow-y-auto px-2 py-3">
          <Section
            title="Channels"
            onAdd={() => setNewChannelOpen(true)}
          >
            {realChannels.length === 0 && <EmptyHint>No channels yet</EmptyHint>}
            {realChannels.map((c) => (
              <ChannelItem
                key={c.id}
                to={`/w/${workspace.id}/c/${c.id}`}
                active={c.id === channelId}
                hasUnread={hasUnread(c)}
                icon={c.private ? <Lock className="h-3.5 w-3.5" /> : <Hash className="h-3.5 w-3.5" />}
                label={c.name}
              />
            ))}
          </Section>

          <Section
            title="Direct messages"
            onAdd={() => setDmPickerOpen(true)}
          >
            {dms.length === 0 && <EmptyHint>Start a DM →</EmptyHint>}
            {dms.map((c) => (
              <DmItem
                key={c.id}
                to={`/w/${workspace.id}/c/${c.id}`}
                active={c.id === channelId}
                user={c.other_user!}
                hasUnread={hasUnread(c)}
              />
            ))}
          </Section>
        </nav>
      </aside>

      <ConfirmModal
        open={signOutOpen}
        title="Sign out"
        message="Disconnect from this device? You'll need to sign in again."
        confirmLabel="Sign out"
        destructive
        onCancel={() => setSignOutOpen(false)}
        onConfirm={() => { realtime.disconnect(); clearSession(); setSignOutOpen(false); navigate('/sign-in', { replace: true }); }}
      />

      {newChannelOpen && (
        <NewChannelModal
          workspaceId={workspace.id}
          onClose={() => setNewChannelOpen(false)}
          onCreated={(id) => { setNewChannelOpen(false); navigate(`/w/${workspace.id}/c/${id}`); window.location.reload(); }}
        />
      )}
      {dmPickerOpen && (
        <DmPickerModal
          workspaceId={workspace.id}
          members={members.filter((u) => u.id !== me.id)}
          onClose={() => setDmPickerOpen(false)}
          onPicked={(id) => { setDmPickerOpen(false); navigate(`/w/${workspace.id}/c/${id}`); window.location.reload(); }}
        />
      )}
    </>
  );
}

function hasUnread(c: Channel): boolean {
  if (!c.last_message_at) return false;
  if (!c.last_read_at)    return true;
  return c.last_message_at > c.last_read_at;
}

function Section({ title, onAdd, children }: { title: string; onAdd?: () => void; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <div className="mb-1 flex items-center justify-between px-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">{title}</span>
        {onAdd && <button onClick={onAdd} className="text-muted hover:text-text" title={`New ${title.toLowerCase()}`}><Plus className="h-3.5 w-3.5" /></button>}
      </div>
      <ul className="space-y-px">{children}</ul>
    </div>
  );
}
function EmptyHint({ children }: { children: React.ReactNode }) {
  return <li className="px-2 py-1 text-[11px] text-muted">{children}</li>;
}

function ChannelItem({ to, active, hasUnread, icon, label }: { to: string; active: boolean; hasUnread: boolean; icon: React.ReactNode; label: string }) {
  return (
    <li>
      <NavLink to={to} className={clsx(
        'flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors',
        active ? 'bg-coral-500/15 text-text font-medium' : 'text-muted hover:bg-ink-700 hover:text-text',
        hasUnread && !active && 'font-semibold text-text',
      )}>
        <span className="text-muted">{icon}</span>
        <span className="truncate">{label}</span>
        {hasUnread && !active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-coral-400" />}
      </NavLink>
    </li>
  );
}
function DmItem({ to, active, user, hasUnread }: { to: string; active: boolean; user: User; hasUnread: boolean }) {
  return (
    <li>
      <NavLink to={to} className={clsx(
        'flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors',
        active ? 'bg-coral-500/15 text-text font-medium' : 'text-muted hover:bg-ink-700 hover:text-text',
        hasUnread && !active && 'font-semibold text-text',
      )}>
        <Avatar user={user} size="xs" />
        <span className="truncate">{user.name}</span>
        {hasUnread && !active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-coral-400" />}
      </NavLink>
    </li>
  );
}

function NewChannelModal({ workspaceId, onClose, onCreated }: { workspaceId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [priv, setPriv]   = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Modal open onClose={onClose} title="Create channel">
      <form onSubmit={async (e) => {
        e.preventDefault(); setError(null);
        const slug = name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
        try {
          const r = await api.post<{ id: string }>(`/api/workspaces/${workspaceId}/channels`, { name, slug, topic, private: priv });
          onCreated(r.id);
        } catch (e: any) { setError(e.message); }
      }} className="space-y-3">
        <div>
          <label className="label">Channel name</label>
          <input required className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="design-reviews" />
        </div>
        <div>
          <label className="label">Topic (optional)</label>
          <input className="input" value={topic} onChange={(e) => setTopic(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-[12.5px]">
          <input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} />
          Private — only invited members can see it
        </label>
        {error && <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px] text-danger">{error}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
          <button type="submit" className="btn-primary">Create</button>
        </div>
      </form>
    </Modal>
  );
}

function DmPickerModal({ workspaceId, members, onClose, onPicked }: { workspaceId: string; members: User[]; onClose: () => void; onPicked: (channelId: string) => void }) {
  const [q, setQ] = useState('');
  const filtered = members.filter((m) =>
    !q.trim() || [m.name, m.handle, m.email].some((s) => s.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <Modal open onClose={onClose} title="Start a direct message">
      <input autoFocus className="input mb-3" placeholder="Search team members…" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="max-h-72 overflow-y-auto">
        {filtered.length === 0 ? (
          <li className="px-2 py-6 text-center text-[12.5px] text-muted">No one matches.</li>
        ) : filtered.map((u) => (
          <li key={u.id}>
            <button
              onClick={async () => {
                const r = await api.post<{ id: string }>(`/api/workspaces/${workspaceId}/dms`, { user_id: u.id });
                onPicked(r.id);
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-ink-700"
            >
              <Avatar user={u} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px]">{u.name}</div>
                <div className="truncate text-[11px] text-muted font-mono">@{u.handle}</div>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
