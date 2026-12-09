import React, { useEffect, useState } from 'react';
import { cn, getChannelMonogram } from '../utils';

interface ChannelLogoBadgeProps {
  name: string;
  logo?: string | null;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_CLASSES = {
  xs: 'h-4 w-4 rounded-sm text-[8px]',
  sm: 'h-5 w-5 rounded text-[9px]',
  md: 'h-12 w-12 rounded-xl text-xs',
};

export const ChannelLogoBadge: React.FC<ChannelLogoBadgeProps> = ({
  name,
  logo,
  size = 'md',
  className,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logo]);

  if (logo && !failed) {
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center overflow-hidden border border-border/70 bg-surface-2',
          SIZE_CLASSES[size],
          className
        )}
      >
        <img
          src={logo}
          alt={name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={cn('h-full w-full object-contain', size === 'md' ? 'p-1.5' : 'p-0.5')}
        />
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center border border-border/70 bg-surface-2 font-heading font-extrabold text-primary',
        SIZE_CLASSES[size],
        className
      )}
      aria-hidden="true"
    >
      {getChannelMonogram(name)}
    </span>
  );
};
