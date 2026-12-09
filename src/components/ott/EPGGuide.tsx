import React, { useEffect, useState } from 'react';
import { Bell, BellRing, CalendarPlus, Globe, Play, Tv } from 'lucide-react';
import { HorizontalScroller } from '../HorizontalScroller';
import { useApp } from '../../context/AppContext';
import type { TvChannel } from '../../types';
import { buildGoogleCalendarUrl, downloadMatchIcs, formatKickoffTime } from '../../utils';

interface EpgProgram {
  id: string;
  title: string;
  category: string;
  startIso: string;
  endIso: string;
  isLive: boolean;
  is4K: boolean;
  description: string;
}

interface EpgRow {
  channelId: string;
  channelNumber: number;
  channelName: string;
  logo: string;
  category: string;
  country: string;
  isUhd: boolean;
  programs: EpgProgram[];
}

interface EpgPayload {
  generatedAt: string;
  slots: string[];
  rows: EpgRow[];
  broadcastGuide: Array<{
    id: string;
    leagueName: string;
    region: string;
    broadcaster: string;
    isFree: boolean;
    is4K: boolean;
    kickoffWindow: string;
  }>;
}

interface EPGGuideProps {
  channels: TvChannel[];
  onZapChannel: (channelId: string) => void;
}

export const EPGGuide: React.FC<EPGGuideProps> = ({ channels, onZapChannel }) => {
  const { timezone, pushLocalNotification } = useApp();
  const [epg, setEpg] = useState<EpgPayload | null>(null);
  const [catFilter, setCatFilter] = useState<string>('All');
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [remindedIds, setRemindedIds] = useState<string[]>([]);

  useEffect(() => {
    const q = catFilter === 'All' ? '' : `?category=${encodeURIComponent(catFilter)}`;
    fetch(`/api/tv/epg${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setEpg(d);
      })
      .catch(() => {});
  }, [catFilter]);

  const toggleRemind = (prog: EpgProgram, channelName: string) => {
    setRemindedIds((prev) => {
      const exists = prev.includes(prog.id);
      if (!exists) {
        pushLocalNotification(
          `TV Reminder Set · ${channelName}`,
          `${prog.title} starting at ${formatKickoffTime(prog.startIso, timezone)}`,
          '',
          '15m Reminder'
        );
        return [...prev, prog.id];
      }
      return prev.filter((x) => x !== prog.id);
    });
  };

  if (!epg) {
    return <div className="bento-tile h-64 animate-pulse" />;
  }

  const regions = ['All', 'Global', 'UK & Ireland', 'USA', 'India & South Asia', 'Europe'];
  const filteredGuide = epg.broadcastGuide.filter((b) => regionFilter === 'All' || b.region === regionFilter);

  return (
    <div className="space-y-5">
      {/* Interactive Horizontal EPG Timeline */}
      <div className="bento-tile space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Tv className="h-4 w-4 text-primary" />
              <h2 className="font-heading text-base font-extrabold">Interactive Electronic Program Guide (EPG)</h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Click any live slot to zap instantly, set a Remind Me alert, or export to your calendar (.ics / Google Calendar).
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {['All', 'Sports 4K', 'Sports', 'News', 'Entertainment'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                  catFilter === c ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <HorizontalScroller ariaLabel="Live TV EPG schedule" showArrows className="rounded-xl border border-border/70">
          <div className="min-w-[780px]">
            {/* Time Header */}
            <div className="grid grid-cols-[190px_repeat(5,1fr)] border-b border-border/70 bg-surface-2 text-[11px] font-extrabold text-muted-foreground">
              <div className="px-3 py-2.5">Channel #</div>
              {epg.slots.map((iso, i) => (
                <div key={iso} className="border-l border-border/60 px-3 py-2.5 font-mono tabular-nums">
                  {i === 0 ? `NOW · ${formatKickoffTime(iso, timezone)}` : formatKickoffTime(iso, timezone)}
                </div>
              ))}
            </div>

            {/* Channel Program Rows */}
            <div className="divide-y divide-border/50">
              {epg.rows.slice(0, 14).map((row) => (
                <div key={row.channelId} className="grid grid-cols-[190px_repeat(5,1fr)] items-stretch text-xs">
                  <button
                    type="button"
                    onClick={() => onZapChannel(row.channelId)}
                    className="flex items-center gap-2 bg-surface px-3 py-2.5 text-left hover:bg-surface-2"
                  >
                    <span className="font-mono text-[10px] font-extrabold text-[#3B82F6] tabular-nums">
                      {row.channelNumber}
                    </span>
                    <span className="truncate font-heading font-bold">{row.channelName.replace(' p13', '')}</span>
                  </button>
                  {row.programs.map((prog) => {
                    const reminded = remindedIds.includes(prog.id);
                    return (
                      <div
                        key={prog.id}
                        className={`flex flex-col justify-between border-l border-border/60 p-2.5 ${
                          prog.isLive ? 'bg-[#22C55E]/10' : 'bg-background/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="line-clamp-2 font-semibold leading-snug">{prog.title}</span>
                          {prog.isLive && (
                            <span className="shrink-0 rounded bg-[#EF4444] px-1 py-0.5 font-mono text-[9px] font-extrabold text-white">
                              ON
                            </span>
                          )}
                        </div>
                        <div className="mt-2 flex items-center gap-1.5">
                          {prog.isLive ? (
                            <button
                              type="button"
                              onClick={() => onZapChannel(row.channelId)}
                              className="inline-flex items-center gap-1 rounded bg-primary px-2 py-0.5 text-[10px] font-extrabold text-primary-foreground"
                            >
                              <Play className="h-2.5 w-2.5 fill-current" /> Watch
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => toggleRemind(prog, row.channelName)}
                                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                                  reminded
                                    ? 'bg-primary/20 text-primary'
                                    : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {reminded ? <BellRing className="h-2.5 w-2.5" /> : <Bell className="h-2.5 w-2.5" />}
                                {reminded ? 'Set' : 'Remind'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadMatchIcs({
                                    title: `${prog.title} (${row.channelName})`,
                                    startIso: prog.startIso,
                                    durationMin: 60,
                                    location: row.channelName,
                                  })
                                }
                                title="Export .ics calendar reminder"
                                className="rounded bg-surface-2 p-1 text-muted-foreground hover:text-primary"
                              >
                                <CalendarPlus className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </HorizontalScroller>
      </div>

      {/* Global Where-to-Watch Broadcast Guide (Sky Sports, TNT, DAZN, ESPN+, Sony LIV, BBC, Official Club TV) */}
      <div className="bento-tile space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#3B82F6]" />
            <h3 className="font-heading text-base font-extrabold">Global Broadcast TV Guide &amp; Calendar Sync</h3>
          </div>
          <div className="flex flex-wrap gap-1">
            {regions.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRegionFilter(r)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  regionFilter === r ? 'bg-[#3B82F6] text-white' : 'bg-surface-2 text-muted-foreground'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filteredGuide.map((b) => {
            const matchingChannel = channels.find((c) =>
              c.name.toLowerCase().includes(b.broadcaster.split('/')[0].trim().toLowerCase().slice(0, 6))
            );
            return (
              <div key={b.id} className="rounded-xl border border-border/70 bg-surface-2 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-heading font-extrabold text-foreground">{b.leagueName}</span>
                  <div className="flex items-center gap-1">
                    {b.isFree && (
                      <span className="rounded bg-[#22C55E]/20 px-1.5 py-0.5 text-[10px] font-extrabold text-[#22C55E]">
                        FREE
                      </span>
                    )}
                    {b.is4K && (
                      <span className="rounded bg-[#3B82F6]/20 px-1.5 py-0.5 text-[10px] font-extrabold text-[#3B82F6]">
                        4K
                      </span>
                    )}
                  </div>
                </div>
                <p className="mt-1 font-semibold text-primary">{b.broadcaster}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {b.region} · {b.kickoffWindow}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {matchingChannel && (
                    <button
                      type="button"
                      onClick={() => onZapChannel(matchingChannel.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-extrabold text-primary-foreground"
                    >
                      <Play className="h-3 w-3 fill-current" /> Watch Channel
                    </button>
                  )}
                  <a
                    href={buildGoogleCalendarUrl({
                      title: `${b.leagueName} Live on ${b.broadcaster}`,
                      startIso: new Date(Date.now() + 3600_000).toISOString(),
                      location: b.broadcaster,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-semibold hover:border-primary/50"
                  >
                    + Google Cal
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
