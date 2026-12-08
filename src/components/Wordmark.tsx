import React, { useState } from 'react';

interface WordmarkProps {
  compact?: boolean;
  name?: string;
  iconUrl?: string;
  logoUrl?: string;
  useUploadedLogo?: boolean;
  conceptName?: string;
}

export const Wordmark: React.FC<WordmarkProps> = ({
  compact = false,
  name,
  iconUrl,
  logoUrl,
  useUploadedLogo = false,
  conceptName,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (useUploadedLogo && logoUrl && !imgFailed) {
    return (
      <span className="inline-flex items-center select-none">
        <img
          src={logoUrl}
          alt={name || 'GoalLive'}
          onError={() => setImgFailed(true)}
          className="h-8 w-auto max-w-[175px] object-contain sm:h-9"
        />
      </span>
    );
  }

  const brandLabel = name && name.trim() ? name.trim() : 'GoalLive';
  const isDefaultGoalLive = brandLabel.toLowerCase() === 'goallive';
  const activeIconSrc = iconUrl || '/icon.svg';

  return (
    <span className="inline-flex items-center gap-2 select-none font-heading text-xl font-extrabold tracking-tight sm:text-[22px]">
      {!imgFailed ? (
        <img
          src={activeIconSrc}
          alt={`${brandLabel}${conceptName ? ` (${conceptName})` : ''}`}
          onError={() => setImgFailed(true)}
          className="h-7 w-7 shrink-0 rounded-lg object-contain sm:h-[30px] sm:w-[30px]"
        />
      ) : (
        <svg className="h-7 w-7 shrink-0 rounded-lg" viewBox="0 0 64 64" aria-hidden="true">
          <rect width="64" height="64" rx="16" fill="#0B0C12" />
          <path d="M10 18 Q32 13 54 18 L52 24 Q32 20 12 24 Z" fill="hsl(var(--primary))" />
          <rect x="14" y="29" width="36" height="5" rx="2" fill="hsl(var(--primary))" />
          <rect x="17" y="23" width="6" height="31" rx="2.2" fill="hsl(var(--primary))" />
          <rect x="41" y="23" width="6" height="31" rx="2.2" fill="hsl(var(--primary))" />
          <circle cx="32" cy="43" r="8" fill="#FFFFFF" stroke="#0B0C12" strokeWidth="2" />
        </svg>
      )}
      {isDefaultGoalLive ? (
        <span className="inline-flex items-center whitespace-nowrap">
          <span>GOAL</span>
          {!compact && <span className="ml-0.5 text-primary">LIVE</span>}
        </span>
      ) : (
        <span className="truncate">{brandLabel}</span>
      )}
    </span>
  );
};
