interface UserAvatarProps {
  username: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const PALETTE = ['#7dcfff', '#bb9af7', '#73daca', '#e0af68', '#ff9e64', '#9ece6a', '#f7768e'];

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-5 h-5 text-[0.6rem]',
  sm: 'w-6 h-6 text-[0.68rem]',
  md: 'w-8 h-8 text-xs',
  lg: 'w-24 h-24 text-2xl',
};

function colorForUsername(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}

export function UserAvatar({
  username,
  displayName,
  avatarUrl,
  size = 'sm',
  className = '',
}: UserAvatarProps) {
  const initial = ((displayName || username || '?').trim()[0] || '?').toUpperCase();
  const accent = colorForUsername(username || displayName || '?');

  return (
    <div
      className={`border border-line bg-canvas overflow-hidden shrink-0 inline-flex items-center justify-center select-none ${
        size === 'lg' ? 'rounded-panel' : 'rounded-chip'
      } ${SIZE_CLASSES[size]} ${className}`}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={`@${username}`}
          className="w-full h-full object-cover block"
        />
      ) : (
        <span className="font-bold leading-none" style={{ color: accent }}>
          {initial}
        </span>
      )}
    </div>
  );
}
