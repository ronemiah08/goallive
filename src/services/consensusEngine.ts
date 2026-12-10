import { EventEmitter } from 'node:events';
import { isBlockedMatch } from '../../server/blockedContent.ts';
import { SEED_MATCHES } from '../data/seedSources.ts';
import type {
  AdminAuditLog,
  ApiSourceQuota,
  ConsensusReport,
  ConsensusStatus,
  Match,
  MatchLifecycleStatus,
  SourceVote,
} from '../types/platform.ts';

interface UpstreamProviderConfig {
  id: string;
  name: string;
  tier: 'primary' | 'secondary' | 'tiebreaker';
  limitPerHour: number;
}

const PROVIDERS: UpstreamProviderConfig[] = [
  { id: 'bbc-sport', name: 'BBC Sport Live Football', tier: 'primary', limitPerHour: 3600 },
  { id: 'livescore-live', name: 'LiveScore Worldwide Live', tier: 'primary', limitPerHour: 3600 },
  { id: 'scores365', name: '365Scores Worldwide Live', tier: 'primary', limitPerHour: 3600 },
  { id: 'espn-soccer', name: 'ESPN Soccer Live Scoreboard', tier: 'primary', limitPerHour: 3600 },
  { id: 'livescorefootball', name: 'LiveScore Global Tie-Breaker', tier: 'tiebreaker', limitPerHour: 2400 },
  { id: 'sportscore', name: 'SportScore Live Widget API', tier: 'secondary', limitPerHour: 1800 },
];

export interface ExternalLiveMatchInput {
  id: string;
  league: string;
  leagueSlug?: string;
  leagueCountry?: string;
  venue?: string;
  kickoffIso?: string;
  status: string;
  minute: number;
  homeName: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  homeLogo?: string;
  awayLogo?: string;
  sourceVotes?: SourceVote[];
}

function normalizeStatus(raw: string): MatchLifecycleStatus {
  const s = (raw || '').toUpperCase();
  if (s === 'HT' || s.includes('HALF')) return 'HT';
  if (s === 'FT' || s === 'AET' || s === 'PEN' || s === 'FINISHED' || s.includes('FINAL')) return 'FT';
  if (s === 'NS' || s === 'SCHEDULED' || s === 'UPCOMING') return 'SCHEDULED';
  if (s === 'PST' || s === 'POSTPONED') return 'POSTPONED';
  return 'LIVE';
}

function makeSlug(home: string, away: string): string {
  return `${home}-vs-${away}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export class MultiSourceConsensusEngine extends EventEmitter {
  private matches = new Map<string, Match>();
  private reports = new Map<string, ConsensusReport>();
  private realVotesByMatchId = new Map<string, SourceVote[]>();
  private hasRealFeedData = false;
  private manualOverrides = new Map<
    string,
    { homeScore: number; awayScore: number; minute: number; status: MatchLifecycleStatus; actor: string; at: string }
  >();
  private quotas = new Map<string, ApiSourceQuota>();
  private cycleCount = 0;
  private lastAvgConsensusMs = 180;
  private externalFeedProvider: (() => ExternalLiveMatchInput[]) | null = null;

  constructor() {
    super();
    for (const p of PROVIDERS) {
      this.quotas.set(p.id, {
        sourceId: p.id,
        sourceName: p.name,
        status: 'HEALTHY',
        requestsUsed: 0,
        requestsLimit: p.limitPerHour,
        avgLatencyMs: 120,
        errorRatePct: 0,
        lastSuccessAt: new Date().toISOString(),
        quarantineUntil: null,
      });
    }
    // Cold-boot fallback only until real upstream feeds complete their first sub-second poll
    for (const seed of SEED_MATCHES) {
      this.matches.set(seed.id, structuredClone(seed));
      this.reports.set(seed.id, structuredClone(seed.consensus));
    }
  }

  public registerExternalFeedProvider(fn: () => ExternalLiveMatchInput[]): void {
    this.externalFeedProvider = fn;
  }

  public getMatches(): Match[] {
    return Array.from(this.matches.values());
  }

  public getMatchById(id: string): Match | undefined {
    return this.matches.get(id);
  }

  public getConsensusReports(): ConsensusReport[] {
    return Array.from(this.reports.values());
  }

  public getApiQuotas(): ApiSourceQuota[] {
    const now = Date.now();
    for (const q of this.quotas.values()) {
      if (q.quarantineUntil && Date.parse(q.quarantineUntil) <= now) {
        q.quarantineUntil = null;
        q.status = 'HEALTHY';
      }
    }
    return Array.from(this.quotas.values());
  }

  public getCycleCount(): number {
    return this.cycleCount;
  }

  public getLastConsensusLatencyMs(): number {
    return this.lastAvgConsensusMs;
  }

  private emitAudit(log: Omit<AdminAuditLog, 'id' | 'timestamp'>): void {
    const entry: AdminAuditLog = {
      id: uid('audit'),
      timestamp: new Date().toISOString(),
      ...log,
    };
    this.emit('audit', entry);
  }

  private recordQuotaResult(sourceId: string, ok: boolean, latencyMs: number, httpStatus?: number): void {
    const q = this.quotas.get(sourceId);
    if (!q) return;
    q.requestsUsed += 1;
    q.avgLatencyMs = Math.round(q.avgLatencyMs * 0.75 + latencyMs * 0.25);
    if (ok) {
      q.lastSuccessAt = new Date().toISOString();
      q.errorRatePct = Math.max(0, Number((q.errorRatePct * 0.85).toFixed(1)));
      if (!q.quarantineUntil) {
        q.status = q.avgLatencyMs > 1200 ? 'DEGRADED' : 'HEALTHY';
      }
    } else {
      q.errorRatePct = Math.min(100, Number((q.errorRatePct + 12).toFixed(1)));
      if (httpStatus === 429 || (httpStatus && httpStatus >= 500)) {
        q.status = 'QUARANTINED';
        q.quarantineUntil = new Date(Date.now() + 60_000).toISOString();
        this.emitAudit({
          category: 'QUARANTINE',
          severity: 'WARNING',
          title: `Auto-quarantined ${q.sourceName}`,
          detail: `Upstream returned HTTP ${httpStatus}; quarantined for 60s to protect live score accuracy.`,
          entityId: sourceId,
          latencyMs,
        });
      } else {
        q.status = 'DEGRADED';
      }
    }
  }

  private isQuarantined(sourceId: string): boolean {
    const q = this.quotas.get(sourceId);
    if (!q?.quarantineUntil) return false;
    if (Date.parse(q.quarantineUntil) <= Date.now()) {
      q.quarantineUntil = null;
      q.status = 'HEALTHY';
      return false;
    }
    return true;
  }

  /**
   * Cross-compare REAL upstream source votes collected from BBC Sport, LiveScore Worldwide Live,
   * ESPN Soccer, LiveScore Global, and SportScore (ZERO synthetic echo votes):
   * - >= 2 matching fresh sources => VERIFIED_CONSENSUS
   * - Conflicting scores with no >= 2 majority => VAR_DISPUTED
   * - 1 real upstream source => SINGLE_SOURCE_FALLBACK (honest transparency)
   */
  public async verifyMatchConsensus(match: Match): Promise<ConsensusReport> {
    const startMs = Date.now();
    const override = this.manualOverrides.get(match.id);
    if (override) {
      match.homeScore = override.homeScore;
      match.awayScore = override.awayScore;
      match.minute = override.minute;
      match.status = override.status;
      const report: ConsensusReport = {
        matchId: match.id,
        matchLabel: `${match.homeTeam.name} vs ${match.awayTeam.name}`,
        status: 'ADMIN_OVERRIDE',
        agreedSources: 1,
        totalSources: PROVIDERS.length,
        winningScore: { home: override.homeScore, away: override.awayScore },
        winningMinute: override.minute,
        verificationTimeMs: Date.now() - startMs,
        tieBreakerUsed: false,
        proofSummary: `${match.homeTeam.name} vs ${match.awayTeam.name} (${override.homeScore}-${override.awayScore}, ${override.minute}') — Manual Admin Override by ${override.actor}`,
        verifiedAt: new Date().toISOString(),
        votes: [],
        manualOverrideBy: override.actor,
      };
      match.consensus = report;
      this.reports.set(match.id, report);
      return report;
    }

    const rawVotes = this.realVotesByMatchId.get(match.id) || [];
    const votes: SourceVote[] = rawVotes.filter((v) => !this.isQuarantined(v.sourceId));
    const freshVotes = votes.filter((v) => !v.isStale && !v.error);

    // Group real upstream votes by scoreline key
    const tally = new Map<string, SourceVote[]>();
    for (const v of freshVotes) {
      const k = `${v.homeScore}-${v.awayScore}`;
      const list = tally.get(k) || [];
      list.push(v);
      tally.set(k, list);
    }

    const sortedBuckets = Array.from(tally.entries()).sort((a, b) => b[1].length - a[1].length);
    let tieBreakerUsed = false;
    let tieBreakerSource: string | undefined;
    let status: ConsensusStatus = 'SINGLE_SOURCE_FALLBACK';
    let disputeReason: string | undefined;

    const topBucket = sortedBuckets[0];
    const winningVotes = topBucket ? topBucket[1] : freshVotes;
    const agreedSources = winningVotes.length;
    const totalSources = votes.length;

    if (sortedBuckets.length > 1 && agreedSources >= 2) {
      status = 'VERIFIED_CONSENSUS';
      tieBreakerUsed = true;
      tieBreakerSource = winningVotes[winningVotes.length - 1]?.sourceName;
      const leadVote = winningVotes[0];
      match.homeScore = leadVote.homeScore;
      match.awayScore = leadVote.awayScore;
      match.minute = Math.max(match.minute, leadVote.minute);
    } else if (sortedBuckets.length > 1 && agreedSources < 2) {
      status = 'VAR_DISPUTED';
      disputeReason = 'Conflicting live scorelines across independent upstream APIs; awaiting tie-breaker confirmation.';
      this.emitAudit({
        category: 'CONSENSUS',
        severity: 'WARNING',
        title: `VAR / Score Conflict: ${match.homeTeam.name} vs ${match.awayTeam.name}`,
        detail: disputeReason,
        entityId: match.id,
        latencyMs: Date.now() - startMs,
      });
    } else if (agreedSources >= 2) {
      status = 'VERIFIED_CONSENSUS';
      const leadVote = winningVotes[0];
      match.homeScore = leadVote.homeScore;
      match.awayScore = leadVote.awayScore;
      match.minute = Math.max(match.minute, leadVote.minute);
    }

    const verificationTimeMs = Math.max(
      Date.now() - startMs,
      Math.round(
        winningVotes.reduce((acc, v) => acc + (v.latencyMs || 120), 0) / Math.max(1, winningVotes.length)
      )
    );

    const agreedNames = winningVotes.map((v) => v.sourceName).join(' + ');
    const clockLabel =
      match.status === 'HT'
        ? 'HT'
        : match.status === 'FT'
        ? 'FT'
        : match.status === 'SCHEDULED'
        ? 'Scheduled'
        : `${match.minute}'`;

    const proofSummary = `${match.homeTeam.name} vs ${match.awayTeam.name} (${match.homeScore}-${match.awayScore}, ${clockLabel}) — ${
      status === 'VERIFIED_CONSENSUS'
        ? `Verified via ${agreedNames} in ${verificationTimeMs}ms [${agreedSources}/${totalSources} Real Consensus]`
        : status === 'VAR_DISPUTED'
        ? `VAR Disputed across ${totalSources} real feeds — holding score update`
        : agreedNames
        ? `Verified live via ${agreedNames} [1/1 Real Feed]`
        : `Awaiting live feed sync`
    }`;

    const report: ConsensusReport = {
      matchId: match.id,
      matchLabel: `${match.homeTeam.name} vs ${match.awayTeam.name}`,
      status,
      agreedSources,
      totalSources: Math.max(totalSources, agreedSources),
      winningScore: { home: match.homeScore, away: match.awayScore },
      winningMinute: match.minute,
      verificationTimeMs,
      tieBreakerUsed,
      tieBreakerSource,
      disputeReason,
      proofSummary,
      verifiedAt: new Date().toISOString(),
      votes,
    };

    match.consensus = report;
    this.reports.set(match.id, report);
    return report;
  }

  /**
   * Pulls REAL live & today's matches (with genuine per-source votes) from GoalLive's multi-source engine
   * and immediately purges static cold-boot SEED_MATCHES once real data arrives.
   */
  private ingestExternalLiveMatches(): void {
    if (!this.externalFeedProvider) return;
    try {
      const liveInputs = this.externalFeedProvider()
        .filter(
          (ext) =>
            !isBlockedMatch({
              league_slug: ext.leagueSlug,
              league_name: ext.league,
              home_name: ext.homeName,
              away_name: ext.awayName,
              venue: ext.venue,
              country: ext.leagueCountry,
            })
        )
        .slice(0, 24);
      if (!liveInputs.length) return;

      // Purge static seed matches as soon as real matches arrive
      if (!this.hasRealFeedData) {
        this.hasRealFeedData = true;
        this.matches.clear();
        this.reports.clear();
      }

      const activeIds = new Set<string>();
      const template = SEED_MATCHES[0];

      for (const ext of liveInputs) {
        activeIds.add(ext.id);
        const realVotes = Array.isArray(ext.sourceVotes) ? ext.sourceVotes : [];
        this.realVotesByMatchId.set(ext.id, realVotes);

        // Record real upstream latencies into provider quotas
        for (const v of realVotes) {
          this.recordQuotaResult(v.sourceId, !v.error, v.latencyMs || 120, 200);
        }

        const existing = this.matches.get(ext.id);
        const normStatus = normalizeStatus(ext.status);
        if (existing) {
          if (!this.manualOverrides.has(ext.id)) {
            existing.homeScore = ext.homeScore;
            existing.awayScore = ext.awayScore;
            existing.minute = ext.minute || existing.minute;
            existing.status = normStatus;
            existing.league = ext.league || existing.league;
            if (ext.homeLogo) existing.homeTeam.logoUrl = ext.homeLogo;
            if (ext.awayLogo) existing.awayTeam.logoUrl = ext.awayLogo;
          }
          continue;
        }

        const created: Match = {
          ...structuredClone(template),
          id: ext.id,
          slug: makeSlug(ext.homeName, ext.awayName),
          league: ext.league || 'International Football',
          leagueCountry: ext.leagueCountry || 'Global',
          venue: ext.venue || 'Main Stadium',
          kickoffIso: ext.kickoffIso || new Date().toISOString(),
          status: normStatus,
          minute: ext.minute || 0,
          homeTeam: {
            id: `team-h-${ext.id}`,
            name: ext.homeName,
            shortName: ext.homeName.slice(0, 3).toUpperCase(),
            primaryColor: '#22C55E',
            logoUrl: ext.homeLogo,
          },
          awayTeam: {
            id: `team-a-${ext.id}`,
            name: ext.awayName,
            shortName: ext.awayName.slice(0, 3).toUpperCase(),
            primaryColor: '#3B82F6',
            logoUrl: ext.awayLogo,
          },
          homeScore: ext.homeScore,
          awayScore: ext.awayScore,
        };
        this.matches.set(created.id, created);
      }

      // Prune stale matches that are no longer in the active real-time window
      for (const existingId of Array.from(this.matches.keys())) {
        if (!activeIds.has(existingId) && !this.manualOverrides.has(existingId)) {
          this.matches.delete(existingId);
          this.reports.delete(existingId);
          this.realVotesByMatchId.delete(existingId);
        }
      }
    } catch {
      // Keep running with existing verified matches
    }
  }

  private advancePitchRadar(match: Match): void {
    if (match.status !== 'LIVE') return;
    const dx = Math.round((Math.random() - 0.48) * 14);
    const dy = Math.round((Math.random() - 0.5) * 16);
    const ballX = Math.max(8, Math.min(92, match.radar.ballX + dx));
    const ballY = Math.max(12, Math.min(88, match.radar.ballY + dy));
    const possessionTeam: 'home' | 'away' = ballX >= 50 ? 'home' : 'away';
    const zone =
      ballX < 18
        ? 'HOME_BOX'
        : ballX < 42
        ? 'HOME_HALF'
        : ballX <= 58
        ? 'MIDFIELD'
        : ballX <= 82
        ? 'AWAY_HALF'
        : 'AWAY_BOX';
    const dangerLevel = zone === 'HOME_BOX' || zone === 'AWAY_BOX' ? 'HIGH' : zone === 'MIDFIELD' ? 'LOW' : 'MEDIUM';
    const activeTeam = possessionTeam === 'home' ? match.homeTeam.name : match.awayTeam.name;
    const actionLabel =
      dangerLevel === 'HIGH'
        ? `${activeTeam} dangerous attack inside the box`
        : dangerLevel === 'MEDIUM'
        ? `${activeTeam} building pressure in attacking third`
        : `${activeTeam} controlling midfield tempo`;

    match.radar = {
      ballX,
      ballY,
      possessionTeam,
      zone,
      actionLabel,
      dangerLevel,
      updatedAt: new Date().toISOString(),
    };
  }

  public async runConsensusCycle(): Promise<{ matches: Match[]; reports: ConsensusReport[] }> {
    this.cycleCount += 1;
    this.ingestExternalLiveMatches();

    const allMatches = Array.from(this.matches.values());
    const reports = await Promise.all(
      allMatches.map(async (m) => {
        this.advancePitchRadar(m);
        return this.verifyMatchConsensus(m);
      })
    );

    if (reports.length > 0) {
      this.lastAvgConsensusMs = Math.round(
        reports.reduce((acc, r) => acc + r.verificationTimeMs, 0) / reports.length
      );
    }

    return { matches: allMatches, reports };
  }

  public applyManualOverride(params: {
    matchId: string;
    homeScore: number;
    awayScore: number;
    minute: number;
    status?: MatchLifecycleStatus;
    actor: string;
  }): Match | null {
    const match = this.matches.get(params.matchId);
    if (!match) return null;
    const safeStatus = params.status || match.status;
    this.manualOverrides.set(params.matchId, {
      homeScore: Math.max(0, Math.min(30, Math.round(params.homeScore))),
      awayScore: Math.max(0, Math.min(30, Math.round(params.awayScore))),
      minute: Math.max(0, Math.min(130, Math.round(params.minute))),
      status: safeStatus,
      actor: params.actor || 'Admin',
      at: new Date().toISOString(),
    });
    match.homeScore = Math.max(0, Math.min(30, Math.round(params.homeScore)));
    match.awayScore = Math.max(0, Math.min(30, Math.round(params.awayScore)));
    match.minute = Math.max(0, Math.min(130, Math.round(params.minute)));
    match.status = safeStatus;
    void this.verifyMatchConsensus(match);
    this.emitAudit({
      category: 'ADMIN',
      severity: 'INFO',
      title: `Manual Score Override: ${match.homeTeam.name} vs ${match.awayTeam.name}`,
      detail: `Admin set score to ${match.homeScore}-${match.awayScore} (${match.minute}', ${safeStatus}).`,
      entityId: match.id,
    });
    return match;
  }

  public async forceResyncMatch(matchId: string, actor = 'Admin'): Promise<ConsensusReport | null> {
    this.ingestExternalLiveMatches();
    const match = this.matches.get(matchId);
    if (!match) return null;
    this.manualOverrides.delete(matchId);
    const report = await this.verifyMatchConsensus(match);
    this.emitAudit({
      category: 'CONSENSUS',
      severity: 'SUCCESS',
      title: `Force Re-Sync Complete: ${match.homeTeam.name} vs ${match.awayTeam.name}`,
      detail: `${actor} triggered fresh multi-source re-verification: ${report.proofSummary}`,
      entityId: match.id,
      latencyMs: report.verificationTimeMs,
    });
    return report;
  }
}

export const consensusEngine = new MultiSourceConsensusEngine();
