import { DEFAULT_CONFIG } from "./constants"
import type {
  AccountRow,
  HistoryPoint,
  PaceConfig,
  PaceEvent,
  PaceState,
  QuotaWindow,
} from "./types"

export function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v)
}

export function asNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return null
}

export function asText(v: unknown): string {
  if (v == null) return ""
  return typeof v === "string" ? v : String(v)
}

export function asTs(v: unknown): number | null {
  const n = asNum(v)
  return n != null && n > 0 ? n : null
}

export function normalizeConfig(raw: unknown): PaceConfig {
  const src = isRecord(raw) ? raw : {}
  const mode =
    src.mode === "native" || src.mode === "observe" || src.mode === "pace"
      ? src.mode
      : DEFAULT_CONFIG.mode

  return {
    mode,
    refreshMinutes: asNum(src.refreshMinutes) ?? DEFAULT_CONFIG.refreshMinutes,
    idleMinutes: asNum(src.idleMinutes) ?? DEFAULT_CONFIG.idleMinutes,
    ttlMinutes: asNum(src.ttlMinutes) ?? DEFAULT_CONFIG.ttlMinutes,
    resetDelaySeconds: asNum(src.resetDelaySeconds) ?? DEFAULT_CONFIG.resetDelaySeconds,
    concurrency: asNum(src.concurrency) ?? DEFAULT_CONFIG.concurrency,
    activeMinutes: asNum(src.activeMinutes) ?? DEFAULT_CONFIG.activeMinutes,
    startupRefresh:
      typeof src.startupRefresh === "boolean"
        ? src.startupRefresh
        : DEFAULT_CONFIG.startupRefresh,
    protect: typeof src.protect === "boolean" ? src.protect : DEFAULT_CONFIG.protect,
    threshold: asNum(src.threshold) ?? DEFAULT_CONFIG.threshold,
    minimumHours: asNum(src.minimumHours) ?? DEFAULT_CONFIG.minimumHours,
    tiePercent: asNum(src.tiePercent) ?? DEFAULT_CONFIG.tiePercent,
    retentionDays: asNum(src.retentionDays) ?? DEFAULT_CONFIG.retentionDays,
    samplePercent: asNum(src.samplePercent) ?? DEFAULT_CONFIG.samplePercent,
    maxRecords: asNum(src.maxRecords) ?? DEFAULT_CONFIG.maxRecords,
  }
}

function normalizeWindow(raw: unknown): QuotaWindow | null {
  if (!isRecord(raw)) return null
  return {
    remaining: asNum(raw.remaining),
    reset: asTs(raw.reset),
    seconds: asNum(raw.seconds),
  }
}

function normalizeAccount(raw: unknown): AccountRow | null {
  if (!isRecord(raw)) return null
  const key = asText(raw.key)
  if (!key) return null
  const conf = raw.confidence
  return {
    key,
    name: asText(raw.name) || key,
    plan: asText(raw.plan),
    priority: asNum(raw.priority),
    short: normalizeWindow(raw.short),
    long: normalizeWindow(raw.long),
    source: asText(raw.source),
    updated: asTs(raw.updated),
    next: asTs(raw.next),
    score: asNum(raw.score),
    rank: asNum(raw.rank),
    status: asText(raw.status),
    reason: asText(raw.reason),
    failure: asText(raw.failure),
    confidence: typeof conf === "string" || typeof conf === "number" ? conf : null,
    selected: asNum(raw.selected),
  }
}

export function normalizeState(raw: unknown): PaceState {
  const s = isRecord(raw) ? raw : {}
  const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

  const accounts = arr(s.accounts)
    .map(normalizeAccount)
    .filter((a): a is AccountRow => a !== null)

  const distribution = arr(s.distribution)
    .map((d) => {
      if (!isRecord(d)) return null
      const count = asNum(d.count)
      return count != null && count > 0 ? { name: asText(d.name), count } : null
    })
    .filter((d): d is { name: string; count: number } => d !== null)

  const trend = arr(s.trend)
    .map((p) => {
      if (!isRecord(p)) return null
      const at = asTs(p.at)
      const remaining = asNum(p.remaining)
      return at != null && remaining != null ? { at, remaining } : null
    })
    .filter((p): p is { at: number; remaining: number } => p !== null)
    .sort((a, b) => a.at - b.at)

  const events = arr(s.events).filter((e): e is PaceEvent => isRecord(e))

  return {
    config: normalizeConfig(s.config),
    role: s.role === "scheduler" || s.role === "advisor" ? s.role : "unknown",
    strategy: asText(s.strategy),
    affinity: s.affinity === "on" || s.affinity === "off" ? s.affinity : "unknown",
    rosterFresh: s.rosterFresh !== false,
    storage: s.storage === "error" ? "error" : "ok",
    refreshEnabled: typeof s.refreshEnabled === "boolean" ? s.refreshEnabled : true,
    dropped: Math.max(0, asNum(s.dropped) ?? 0),
    accounts,
    distribution,
    trend,
    events,
  }
}

export function normalizeHistory(raw: unknown): HistoryPoint[] {
  const arr = isRecord(raw) && Array.isArray(raw.points) ? raw.points : []
  return arr
    .map((p) => {
      if (!isRecord(p)) return null
      const at = asTs(p.at)
      if (at == null) return null
      return { at, short: asNum(p.short), long: asNum(p.long) }
    })
    .filter((p): p is HistoryPoint => p !== null)
    .sort((a, b) => a.at - b.at)
}
