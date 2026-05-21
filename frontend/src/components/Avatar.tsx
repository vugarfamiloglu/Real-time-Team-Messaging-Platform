import clsx from 'clsx';
import { useRealtimeStore } from '@/lib/store';

interface Props {
  user: { id: string; name: string; avatar_color: string };
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showStatus?: boolean;
}

const SIZE = {
  xs: 'h-5 w-5 text-[9px]',
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-[13px]',
  lg: 'h-12 w-12 text-base',
} as const;

const DOT_SIZE = { xs: 'h-1.5 w-1.5', sm: 'h-2 w-2', md: 'h-2.5 w-2.5', lg: 'h-3 w-3' } as const;

export default function Avatar({ user, size = 'md', showStatus = true }: Props) {
  const isOnline = useRealtimeStore((s) => s.onlineUsers.has(user.id));
  const initials = user.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="relative inline-block">
      <div className={clsx(
        'inline-flex shrink-0 items-center justify-center rounded-md font-semibold text-white',
        SIZE[size],
      )} style={{ background: user.avatar_color }}>
        {initials || '?'}
      </div>
      {showStatus && (
        <span className={clsx(
          'absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-ink-900',
          DOT_SIZE[size],
          isOnline ? 'bg-success' : 'bg-muted',
          isOnline && 'animate-pulse-dot',
        )} />
      )}
    </div>
  );
}
