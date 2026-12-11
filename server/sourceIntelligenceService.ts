import fs from 'node:fs';
import path from 'node:path';

export interface SourceMetrics {
  sourceId: string;
  name: string;
  totalPolls: number;
  successPolls: number;
  errorPolls: number;
  avgLatencyMs: number;
  lastLatencyMs: number;
  lastMatchCount: number;
  lastLiveCount: number;
  goalWins: number;
  minuteWins: number;
  statusWins: number;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
}

export interface RankedSourceSnapshot extends SourceMetrics {
  rank: number;
  uptimePct: number;
  freshnessWins: number;
  reliabilityScore: number;
  tier: 'ultra-fast' | 'primary' | 'secondary' | 'degraded';
  boost: number;
  disabled: boolean;
}

export interface SourceIntelligenceConfig {
  fastPollIntervalSec: number; // 1..30, default 1
  autoPrioritizeFastest: boolean;
  sourceBoosts: Record<string, number>; // -20..+30 manual priority boost
  disabledSources: string[];
  allowIsraelInUefaCompetitions: boolean; // default false (keeps strict Israel block unless Admin toggles UEFA-only override)
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'source-intelligence.json');

const SOURCE_LABELS: Record<string, string> = {
  scores365: '365Scores Worldwide Live',
  'livescore-live': 'LiveScore Global Live',
  'bbc-sport': 'BBC Sport Football',
  'espn-soccer': 'ESPN Multi-League Soccer',
  livescorefootball: 'ESPN Global Extended Leagues',
  sportscore: 'SportScore Live Feed',
  openligadb: 'OpenLigaDB (Germany)',
  'api-football': 'API-Football',
  'football-data-org': 'Football-Data.org',
  thesportsdb: 'TheSportsDB Media & Scores',
  openfootball: 'OpenFootball Fixtures',
  scorebat: 'ScoreBat Video Highlights',
};

// Baseline speed/freshness prior before enough polls accumulate
const BASELINE_SPEED_BONUS: Record<string, number> = {
  scores365: 18,
  'livescore-live': 17,
  'bbc-sport': 16,
  'espn-soccer': 15,
  sportscore: 14,
  'api-football': 14,
  livescorefootball: 13,
  'football-data-org': 11,
  openligadb: 10,
  thesportsdb: 6,
  openfootball: -4,
  scorebat: 4,
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

class SourceIntelligenceService {
  private metrics = new Map<string, SourceMetrics>();
  private config: SourceIntelligenceConfig = {
    fastPollIntervalSec: 1,
    autoPrioritizeFastest: true,
    sourceBoosts: {},
    disabledSources: [],
    allowIsraelInUefaCompetitions: false,
    updatedAt: new Date().toISOString(),
  };
  private onConfigChangeListeners = new Set<(cfg: SourceIntelligenceConfig) => void>();

  constructor() {
    this.loadConfig();
    for (const [id, name] of Object.entries(SOURCE_LABELS)) {
      this.ensureMetric(id, name);
    }
  }

  private ensureMetric(sourceId: string, name?: string): SourceMetrics {
    let m = this.metrics.get(sourceId);
    if (!m) {
      m = {
        sourceId,
        name: name || SOURCE_LABELS[sourceId] || sourceId,
        totalPolls: 0,
        successPolls: 0,
        errorPolls: 0,
        avgLatencyMs: 280,
        lastLatencyMs: 0,
        lastMatchCount: 0,
        lastLiveCount: 0,
        goalWins: 0,
        minuteWins: 0,
        statusWins: 0,
        lastSuccessAt: null,
        lastErrorAt: null,
        lastError: null,
      };
      this.metrics.set(sourceId, m);
    }
    return m;
  }

  private loadConfig(): void {
    try {
      if (!fs.existsSync(CONFIG_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Partial<SourceIntelligenceConfig>;
      const loadedSec = Number(raw.fastPollIntervalSec ?? 1) || 1;
      this.config = {
        fastPollIntervalSec: clamp(loadedSec === 5 ? 1 : loadedSec, 1, 30),
        autoPrioritizeFastest: raw.autoPrioritizeFastest !== false,
        sourceBoosts: raw.sourceBoosts && typeof raw.sourceBoosts === 'object' ? raw.sourceBoosts : {},
        disabledSources: Array.isArray(raw.disabledSources) ? raw.disabledSources.map(String) : [],
        allowIsraelInUefaCompetitions: Boolean(raw.allowIsraelInUefaCompetitions),
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      };
    } catch {
      // Keep default config
    }
  }

  private saveConfig(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${CONFIG_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.config, null, 2), 'utf8');
      fs.renameSync(tmp, CONFIG_PATH);
    } catch {
      // Non-fatal
    }
  }

  onConfigChange(cb: (cfg: SourceIntelligenceConfig) => void): () => void {
    this.onConfigChangeListeners.add(cb);
    return () => this.onConfigChangeListeners.delete(cb);
  }

  getConfig(): SourceIntelligenceConfig {
    return {
      ...this.config,
      sourceBoosts: { ...this.config.sourceBoosts },
      disabledSources: [...this.config.disabledSources],
    };
  }

  updateConfig(patch: Partial<SourceIntelligenceConfig>): SourceIntelligenceConfig {
    if (patch.fastPollIntervalSec !== undefined) {
      this.config.fastPollIntervalSec = clamp(Math.round(Number(patch.fastPollIntervalSec) || 1), 1, 30);
    }
    if (typeof patch.autoPrioritizeFastest === 'boolean') {
      this.config.autoPrioritizeFastest = patch.autoPrioritizeFastest;
    }
    if (patch.sourceBoosts && typeof patch.sourceBoosts === 'object') {
      const cleaned: Record<string, number> = {};
      for (const [k, v] of Object.entries(patch.sourceBoosts)) {
        const num = Number(v);
        if (Number.isFinite(num) && num !== 0) {
          cleaned[k] = clamp(Math.round(num), -25, 35);
        }
      }
      this.config.sourceBoosts = cleaned;
    }
    if (Array.isArray(patch.disabledSources)) {
      this.config.disabledSources = Array.from(new Set(patch.disabledSources.map((s) => String(s).trim()).filter(Boolean)));
    }
    if (typeof patch.allowIsraelInUefaCompetitions === 'boolean') {
      this.config.allowIsraelInUefaCompetitions = patch.allowIsraelInUefaCompetitions;
    }
    this.config.updatedAt = new Date().toISOString();
    this.saveConfig();
    const snapshot = this.getConfig();
    for (const cb of this.onConfigChangeListeners) {
      try {
        cb(snapshot);
      } catch {
        // Ignore listener error
      }
    }
    return snapshot;
  }

  boostSource(sourceId: string, boostDelta: number): SourceIntelligenceConfig {
    const current = this.config.sourceBoosts[sourceId] || 0;
    const next = clamp(current + boostDelta, -25, 35);
    const nextBoosts = { ...this.config.sourceBoosts };
    if (next === 0) delete nextBoosts[sourceId];
    else nextBoosts[sourceId] = next;
    return this.updateConfig({ sourceBoosts: nextBoosts });
  }

  isSourceDisabled(sourceId: string): boolean {
    return this.config.disabledSources.includes(sourceId);
  }

  recordPoll(
    sourceId: string,
    latencyMs: number,
    ok: boolean,
    matchCount = 0,
    liveCount = 0,
    errorMessage?: string | null
  ): void {
    const m = this.ensureMetric(sourceId);
    m.totalPolls += 1;
    const safeLatency = clamp(Math.round(latencyMs || 0), 10, 15000);
    m.lastLatencyMs = safeLatency;
    if (ok) {
      m.successPolls += 1;
      m.avgLatencyMs =
        m.successPolls === 1 ? safeLatency : Math.round(m.avgLatencyMs * 0.72 + safeLatency * 0.28);
      m.lastMatchCount = matchCount;
      m.lastLiveCount = liveCount;
      m.lastSuccessAt = new Date().toISOString();
      m.lastError = null;
    } else {
      m.errorPolls += 1;
      m.lastErrorAt = new Date().toISOString();
      m.lastError = errorMessage ? String(errorMessage).slice(0, 160) : 'Fetch error';
    }
  }

  recordFreshnessWin(sourceId: string, kind: 'goal' | 'minute' | 'status'): void {
    if (!sourceId) return;
    const m = this.ensureMetric(sourceId);
    if (kind === 'goal') m.goalWins += 1;
    else if (kind === 'minute') m.minuteWins += 1;
    else m.statusWins += 1;
  }

  computeReliabilityScore(m: SourceMetrics): number {
    const uptimeRatio = m.totalPolls > 0 ? m.successPolls / m.totalPolls : 0.92;
    const uptimePts = uptimeRatio * 42; // max 42

    // Latency component: <= 200ms -> 28 pts, 500ms -> 22 pts, 1500ms -> 12 pts, >= 3500ms -> 3 pts
    const lat = m.avgLatencyMs || 350;
    const latencyPts = clamp(30 - (lat / 140), 2, 28);

    // Freshness wins (being first with live goals/minutes)
    const freshnessRaw = m.goalWins * 5 + m.minuteWins * 0.7 + m.statusWins * 2;
    const freshnessPts = Math.min(20, Math.round(Math.log1p(freshnessRaw) * 5.2));

    // Coverage bonus (live matches + total matches)
    const liveCoveragePts = Math.min(10, Math.round(Math.log1p(m.lastLiveCount * 2 + m.lastMatchCount * 0.05) * 2.5));

    const manualBoost = this.config.sourceBoosts[m.sourceId] || 0;
    const basePrior = (BASELINE_SPEED_BONUS[m.sourceId] ?? 6) * 0.35;

    return clamp(Math.round(uptimePts + latencyPts + freshnessPts + liveCoveragePts + basePrior + manualBoost * 0.6), 5, 100);
  }

  /**
   * Priority bonus used directly inside goalliveService match consensus merging.
   * Faster, fresher, higher-uptime live sources dynamically climb to the top.
   */
  getDynamicPriorityBonus(sourceId?: string | null): number {
    if (!sourceId) return 0;
    const prior = BASELINE_SPEED_BONUS[sourceId] ?? 8;
    const manualBoost = this.config.sourceBoosts[sourceId] || 0;
    if (!this.config.autoPrioritizeFastest) {
      return prior + manualBoost;
    }
    const m = this.metrics.get(sourceId);
    if (!m || m.totalPolls === 0) {
      return prior + manualBoost;
    }
    const score = this.computeReliabilityScore(m);
    // Maps reliability score (5..100) into a clean priority bonus (-4..+28)
    const dynamicPts = Math.round((score - 40) * 0.45);
    return prior * 0.4 + dynamicPts + manualBoost;
  }

  getRankedSources(): RankedSourceSnapshot[] {
    const list: RankedSourceSnapshot[] = Array.from(this.metrics.values()).map((m) => {
      const uptimePct = m.totalPolls > 0 ? Math.round((m.successPolls / m.totalPolls) * 1000) / 10 : 100;
      const freshnessWins = m.goalWins + m.minuteWins + m.statusWins;
      const reliabilityScore = this.computeReliabilityScore(m);
      const disabled = this.isSourceDisabled(m.sourceId);
      const tier: RankedSourceSnapshot['tier'] =
        disabled || uptimePct < 60
          ? 'degraded'
          : reliabilityScore >= 82
          ? 'ultra-fast'
          : reliabilityScore >= 66
          ? 'primary'
          : 'secondary';
      return {
        ...m,
        rank: 0,
        uptimePct,
        freshnessWins,
        reliabilityScore,
        tier,
        boost: this.config.sourceBoosts[m.sourceId] || 0,
        disabled,
      };
    });

    list.sort(
      (a, b) =>
        Number(a.disabled) - Number(b.disabled) ||
        b.reliabilityScore - a.reliabilityScore ||
        a.avgLatencyMs - b.avgLatencyMs ||
        b.freshnessWins - a.freshnessWins
    );

    return list.map((item, idx) => ({ ...item, rank: idx + 1 }));
  }

  getSummary() {
    const ranked = this.getRankedSources();
    const active = ranked.filter((s) => !s.disabled);
    const avgLatencyMs =
      active.length > 0
        ? Math.round(active.reduce((acc, s) => acc + s.avgLatencyMs, 0) / active.length)
        : 0;
    const totalGoalWins = ranked.reduce((acc, s) => acc + s.goalWins, 0);
    const totalMinuteWins = ranked.reduce((acc, s) => acc + s.minuteWins, 0);
    return {
      config: this.getConfig(),
      fastestSource: active[0] || null,
      avgLatencyMs,
      totalGoalWins,
      totalMinuteWins,
      sources: ranked,
    };
  }
}

export const sourceIntelligenceService = new SourceIntelligenceService();
