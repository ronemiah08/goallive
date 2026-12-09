import React, { useEffect, useState } from 'react';
import { cn } from '../utils';

interface TeamCrestProps {
  name: string;
  short?: string;
  logo?: string;
  color?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  xs: 'h-5 w-5 text-[9px]',
  sm: 'h-7 w-7 text-[10px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-14 w-14 text-sm',
};

export const TeamCrest: React.FC<TeamCrestProps> = ({
  name,
  short,
  logo,
  color = '#DFFF00',
  size = 'sm',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logo]);

  const initials = (short || name.slice(0, 3)).toUpperCase().slice(0, 3);

  if (logo && !failed) {
    return (
      <img
        src={logo}
        alt={name}
        loading="lazy"
        onError={() => setFailed(true)}
        className={cn('shrink-0 object-contain drop-shadow-sm', SIZE_MAP[size])}
      />
    );
  }

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border border-border/70 bg-surface-2 font-heading font-extrabold tracking-tight',
        SIZE_MAP[size]
      )}
      style={{ boxShadow: `inset 0 0 0 1px ${color}40` }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
};
