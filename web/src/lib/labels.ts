import type { TranslateFn, TranslationKey } from "@/i18n"
import { asText } from "./normalize"
import type { AffinityState, StatusTone, WorkingMode } from "./types"

const STATUS_KEYS: Record<string, TranslationKey> = {
  all: "statusAll",
  available: "statusAvailable",
  exhausted: "statExhausted",
  outdated: "statStale",
  reset_soon: "statReset",
  fresh: "statusFresh",
  aging: "statusAging",
  stale: "statusStale",
  unknown: "statusUnknown",
  exhausted_short: "statusExhaustedShort",
  exhausted_long: "statusExhaustedLong",
  cooldown: "statusCooldown",
  disabled: "statusDisabled",
  refresh_failed: "statusRefreshFailed",
}

const STATUS_TONES: Record<string, StatusTone> = {
  fresh: "success",
  aging: "info",
  stale: "warning",
  unknown: "neutral",
  exhausted_short: "destructive",
  exhausted_long: "destructive",
  cooldown: "warning",
  disabled: "neutral",
  refresh_failed: "warning",
}

export function statusText(status: string, t: TranslateFn): string {
  if (!status) return t("statusUnknown")
  const key = STATUS_KEYS[status]
  return key ? t(key) : status
}

export function statusTone(status: string): StatusTone {
  return STATUS_TONES[status] ?? "neutral"
}

const SOURCE_KEYS: Record<string, TranslationKey> = {
  response: "srcResponse",
  passive: "srcResponse",
  business_response: "srcResponse",
  usage: "srcBackground",
  event: "srcResponse",
  signals: "srcHost",
  usage_record: "srcResponse",
  "codex.rate_limits": "srcResponse",
  headers: "srcResponse",
  x_codex_headers: "srcResponse",
  background: "srcBackground",
  auto: "srcBackground",
  auto_refresh: "srcBackground",
  scheduler: "srcBackground",
  refresh: "srcBackground",
  manual: "srcManual",
  manual_refresh: "srcManual",
  cache: "srcCache",
  disk: "srcCache",
  persisted: "srcCache",
  sqlite: "srcCache",
  snapshot: "srcCache",
  host: "srcHost",
  cpa: "srcHost",
  quota_provider: "srcHost",
}

export function sourceText(source: string, t: TranslateFn): string {
  if (!source) return t("srcUnknown")
  return source
    .split(/\s*\+\s*/)
    .map((part) => {
      const key = SOURCE_KEYS[part.toLowerCase()]
      return key ? t(key) : part
    })
    .join(" + ")
}

const REASON_DETAILS: Record<string, TranslationKey> = {
  short_protection: "rShortProtected",
  burst_balance: "dBurstBalance",
  mixed_provider: "dMixedProvider",
  unsafe_context: "dUnsafeContext",
  incomplete_quota: "dIncompleteQuota",
  storage_unavailable: "dStorageUnavailable",
  roster_unavailable: "dRosterUnavailable",
  contention: "dContention",
  websocket: "dWebsocket",
  child_session: "dChildSession",
}

const REASON_KEYS: Record<string, TranslationKey> = {
  highest_pace: "rHighestPace",
  top_ranked: "rHighestPace",
  selected: "rSelected",
  selected_highest_pace: "rHighestPace",
  tie_rotation: "rTieRotation",
  tied_rotation: "rTieRotation",
  tie: "rTieRotation",
  near_tie: "rTieRotation",
  short_protected: "rShortProtected",
  short_window_protected: "rShortProtected",
  low_short_window: "rShortProtected",
  protection: "rShortProtected",
  lower_priority: "rLowerPriority",
  lower_tier: "rLowerPriority",
  priority_tier: "rLowerPriority",
  exhausted_short: "rExhaustedShort",
  short_exhausted: "rExhaustedShort",
  exhausted_long: "rExhaustedLong",
  weekly_exhausted: "rExhaustedLong",
  exhausted: "rExhaustedLong",
  cooldown: "rCooldown",
  disabled: "rDisabled",
  unknown: "rUnknownData",
  unknown_data: "rUnknownData",
  stale: "rStaleData",
  stale_data: "rStaleData",
  refresh_failed: "rRefreshFailed",
  not_selected: "rNotSelected",
  lower_pace: "rNotSelected",
  same_tier_lower_pace: "rNotSelected",
}

const EVENT_REASON_KEYS: Record<string, TranslationKey> = {
  native: "eNative",
  mode_native: "eNative",
  observe: "eObserve",
  mode_observe: "eObserve",
  pace: "eModePace",
  mode_pace: "eModePace",
  session_affinity: "eSessionAffinity",
  affinity: "eSessionAffinity",
  affinity_yield: "eSessionAffinity",
  pinned: "ePinned",
  pinned_auth: "ePinned",
  explicit_auth: "ePinned",
  single_candidate: "eSingleCandidate",
  only_candidate: "eSingleCandidate",
  no_candidate: "eNoCandidate",
  no_candidates: "eNoCandidate",
  all_exhausted: "eAllExhausted",
  exhausted: "eAllExhausted",
  uncertain: "eUncertain",
  unknown: "eUncertain",
  insufficient_data: "eUncertain",
  stale: "eUncertain",
  plugin_error: "ePluginError",
  error: "ePluginError",
  tied: "eTied",
  tie_rotation: "eTied",
  fallback: "eFallback",
  highest_pace: "rHighestPace",
  tie: "rTieRotation",
  near_tie: "rTieRotation",
  short_protected: "rShortProtected",
}

export function reasonText(reason: unknown, isEvent: boolean, t: TranslateFn): string {
  const raw = asText(reason).trim()
  if (!raw) return ""
  const lower = raw.toLowerCase()
  const detailKey = REASON_DETAILS[lower]
  if (detailKey) return t(detailKey)
  if (isEvent && EVENT_REASON_KEYS[lower]) return t(EVENT_REASON_KEYS[lower])
  if (REASON_KEYS[lower]) return t(REASON_KEYS[lower])
  if (EVENT_REASON_KEYS[lower]) return t(EVENT_REASON_KEYS[lower])
  return raw
}

export function modeLabel(mode: WorkingMode | string, t: TranslateFn): string {
  if (mode === "native") return t("modeNative")
  if (mode === "observe") return t("modeObserve")
  if (mode === "pace") return t("modePace")
  return mode || t("modeUnknown")
}

export function strategyText(raw: string, t: TranslateFn): string {
  const s = asText(raw).trim().toLowerCase().replace(/[\s-]+/g, "_")
  if (!s) return t("strategyUnknown")
  if (s === "round_robin" || s === "roundrobin" || s === "rr") return t("strategyRR")
  if (s === "fill_first" || s === "fillfirst" || s === "fill") return t("strategyFill")
  if (s === "weighted_round_robin" || s === "weighted_roundrobin" || s === "weighted" || s === "wrr") {
    return t("strategyWeighted")
  }
  return asText(raw)
}

export function affinityText(a: AffinityState, t: TranslateFn): string {
  if (a === "on") return t("affinityOn")
  if (a === "off") return t("affinityOff")
  return t("affinityUnknown")
}

const PLAN_MAP: Record<string, string> = {
  plus: "Plus",
  pro: "Pro",
  team: "Team",
  business: "Business",
  enterprise: "Enterprise",
  edu: "Edu",
  free: "Free",
  basic: "Basic",
}

export function planText(plan: string): string {
  if (!plan) return "—"
  return PLAN_MAP[plan.toLowerCase()] ?? plan
}

export function confidenceText(v: string | number | null, t: TranslateFn): string {
  if (v == null || v === "") return t("confidenceUnknown")
  if (typeof v === "number" && Number.isFinite(v)) {
    const p = v >= 0 && v <= 1 ? v * 100 : v
    return `${Math.round(p)}%`
  }
  const s = String(v).toLowerCase()
  if (s === "high") return t("confidenceHigh")
  if (s === "medium" || s === "med") return t("confidenceMedium")
  if (s === "low") return t("confidenceLow")
  return String(v)
}
