import { useEffect } from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { realtime } from '@/lib/realtime';
import { useRealtimeStore } from '@/lib/store';
import type { Channel, ServerEvent, Workspace, User } from '@/lib/types';
import Sidebar from './Sidebar';
import ChannelView from './ChannelView';
import SearchModal from './SearchModal';
import { useState } from 'react';

/**
 * The main 3-column shell. Wires up the WebSocket, fans events out to the
 * presence/typing store, and exposes Cmd+K search.
 */
export default function AppShell() {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const setOnlineBulk = useRealtimeStore((s) => s.setOnlineBulk);
  const setOnline     = useRealtimeStore((s) => s.setOnline);
  const pushTyping    = useRealtimeStore((s) => s.pushTyping);
  const [searchOpen, setSearchOpen] = useState(false);

  // Gate.
  useEffect(() => { if (!getToken()) navigate('/sign-in', { replace: true }); }, [navigate]);

  // Workspaces (header dropdown lives in Sidebar).
  const wsQuery = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => api.get<Workspace[]>('/api/workspaces'),
  });

  // Channels for the active workspace.
  const channelsQuery = useQuery({
    queryKey: ['channels', workspaceId],
    queryFn: () => api.get<Channel[]>(`/api/workspaces/${workspaceId}/channels`),
    enabled: !!workspaceId,
  });

  // Members for avatar lookups + DM picker.
  const membersQuery = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => api.get<User[]>(`/api/workspaces/${workspaceId}/members`),
    enabled: !!workspaceId,
  });

  // Open the WS connection on mount; subscribe to current channels whenever
  // the channel list changes.
  useEffect(() => {
    realtime.connect();
    const off = realtime.on((env: ServerEvent) => {
      switch (env.type) {
        case 'hello':
          setOnlineBulk(env.payload.online_user_ids);
          break;
        case 'user:online':
          setOnline(env.payload.user_id, true); break;
        case 'user:offline':
          setOnline(env.payload.user_id, false); break;
        case 'user:typing':
          pushTyping(env.payload.channel_id, env.payload.user_id, env.payload.parent_id);
          break;
        // message:* events are handled inside ChannelView via the same listener.
      }
    });
    return () => { off(); /* keep ws open across route changes inside the shell */ };
  }, [setOnlineBulk, setOnline, pushTyping]);

  useEffect(() => {
    if (!channelsQuery.data) return;
    realtime.subscribe(channelsQuery.data.map((c) => c.id));
  }, [channelsQuery.data]);

  // Global cmd/ctrl+k for search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const workspace = wsQuery.data?.find((w) => w.id === workspaceId);

  if (wsQuery.isLoading || channelsQuery.isLoading) {
    return <div className="flex h-screen items-center justify-center text-muted">Loading…</div>;
  }
  if (!workspace) return <Navigate to="/workspaces" replace />;

  return (
    <div className="flex h-screen bg-ink-900">
      <Sidebar
        workspace={workspace}
        workspaces={wsQuery.data ?? []}
        channels={channelsQuery.data ?? []}
        members={membersQuery.data ?? []}
        onOpenSearch={() => setSearchOpen(true)}
      />
      <div className="flex-1 min-w-0">
        <Routes>
          <Route path="c/:channelId" element={<ChannelView channels={channelsQuery.data ?? []} members={membersQuery.data ?? []} />} />
          <Route path="*" element={<DefaultChannel channels={channelsQuery.data ?? []} workspaceId={workspaceId!} />} />
        </Routes>
      </div>

      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} channels={channelsQuery.data ?? []} />
    </div>
  );
}

function DefaultChannel({ channels, workspaceId }: { channels: Channel[]; workspaceId: string }) {
  const first = channels.find((c) => c.kind === 'channel') ?? channels[0];
  if (!first) {
    return <div className="flex h-full items-center justify-center text-muted">No channels yet. Create one from the sidebar.</div>;
  }
  return <Navigate to={`/w/${workspaceId}/c/${first.id}`} replace />;
}
