import type {
  ConfigKey,
  FrequencyPreset,
  NumericConfigKey,
  NumericFieldDef,
  PaceConfig,
} from "./types"

export const API_BASE = "/v0/management/plugins/cpa-codex-pace"
export const THEME_STORE = "cpa-codex-pace-theme"
export const LANG_STORE = "cpa-codex-pace-language"
export const POLL_MS = 10_000
export const PAGE_SIZE = 20

export const CONFIG_KEYS: readonly ConfigKey[] = [
  "mode",
  "refreshMinutes",
  "idleMinutes",
  "ttlMinutes",
  "resetDelaySeconds",
  "concurrency",
  "activeMinutes",
  "startupRefresh",
  "protect",
  "threshold",
  "minimumHours",
  "tiePercent",
  "retentionDays",
  "samplePercent",
  "maxRecords",
] as const

export const DEFAULT_CONFIG: PaceConfig = {
  mode: "observe",
  refreshMinutes: 30,
  idleMinutes: 120,
  ttlMinutes: 120,
  resetDelaySeconds: 60,
  concurrency: 1,
  activeMinutes: 30,
  startupRefresh: false,
  protect: true,
  threshold: 10,
  minimumHours: 0.5,
  tiePercent: 2,
  retentionDays: 30,
  samplePercent: 100,
  maxRecords: 5000,
}

export const NUMERIC_FIELD_DEFS: readonly NumericFieldDef[] = [
  { key: "refreshMinutes", group: "refresh", kind: "int", min: 1, max: 10080, unit: "minutes" },
  { key: "idleMinutes", group: "refresh", kind: "int", min: 1, max: 10080, unit: "minutes" },
  { key: "ttlMinutes", group: "refresh", kind: "int", min: 1, max: 10080, unit: "minutes" },
  { key: "resetDelaySeconds", group: "refresh", kind: "int", min: 0, max: 86400, unit: "seconds" },
  { key: "concurrency", group: "refresh", kind: "int", min: 1, max: 16, unit: "accounts" },
  { key: "activeMinutes", group: "refresh", kind: "int", min: 1, max: 10080, unit: "minutes" },
  { key: "threshold", group: "schedule", kind: "float", min: 0, max: 100, unit: "percent" },
  { key: "minimumHours", group: "schedule", kind: "float", min: 0.01, max: 168, unit: "hours" },
  { key: "tiePercent", group: "schedule", kind: "float", min: 0, max: 100, unit: "percent" },
  { key: "retentionDays", group: "records", kind: "int", min: 1, max: 365, unit: "days" },
  { key: "samplePercent", group: "records", kind: "int", min: 0, max: 100, unit: "percent" },
  { key: "maxRecords", group: "records", kind: "int", min: 1, max: 100000, unit: "records" },
] as const

export const FIELD_BY_KEY: Record<NumericConfigKey, NumericFieldDef> =
  NUMERIC_FIELD_DEFS.reduce(
    (acc, def) => {
      acc[def.key] = def
      return acc
    },
    {} as Record<NumericConfigKey, NumericFieldDef>
  )

export const FREQUENCIES: Record<
  Exclude<FrequencyPreset, "custom">,
  Pick<PaceConfig, "refreshMinutes" | "idleMinutes" | "ttlMinutes" | "activeMinutes">
> = {
  eco: { refreshMinutes: 60, idleMinutes: 360, ttlMinutes: 360, activeMinutes: 30 },
  balanced: { refreshMinutes: 30, idleMinutes: 120, ttlMinutes: 120, activeMinutes: 30 },
  fast: { refreshMinutes: 10, idleMinutes: 60, ttlMinutes: 60, activeMinutes: 30 },
}

export type ScenarioId = "New" | "Ready" | "Waste" | "Many" | "Affinity" | "Trouble"

export interface ScenarioDef {
  key: ScenarioId
  patch?: Partial<PaceConfig>
}

export const SCENARIOS: readonly ScenarioDef[] = [
  { key: "New", patch: { mode: "observe" } },
  { key: "Ready", patch: { mode: "pace" } },
  { key: "Waste", patch: { mode: "pace", ...FREQUENCIES.fast } },
  { key: "Many", patch: { ...FREQUENCIES.eco } },
  { key: "Affinity" },
  { key: "Trouble", patch: { mode: "native" } },
] as const

export const ACCOUNT_STATUS_FILTERS = [
  "all",
  "available",
  "exhausted",
  "outdated",
  "reset_soon",
  "fresh",
  "aging",
  "stale",
  "unknown",
  "refresh_failed",
  "exhausted_short",
  "exhausted_long",
  "cooldown",
  "disabled",
] as const
