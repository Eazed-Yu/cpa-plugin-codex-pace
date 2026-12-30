export type WorkingMode = "native" | "observe" | "pace"
export type PluginRole = "scheduler" | "advisor" | "unknown"
export type AffinityState = "on" | "off" | "unknown"
export type StorageState = "ok" | "error"
export type ThemeMode = "light" | "white" | "dark"
export type Language = "zh" | "en"
export type PageId = "overview" | "accounts" | "history" | "settings"
export type FrequencyPreset = "eco" | "balanced" | "fast" | "custom"
export type StatusTone = "success" | "info" | "warning" | "destructive" | "neutral"

export interface PaceConfig {
  mode: WorkingMode
  refreshMinutes: number
  idleMinutes: number
  ttlMinutes: number
  resetDelaySeconds: number
  concurrency: number
  activeMinutes: number
  startupRefresh: boolean
  protect: boolean
  threshold: number
  minimumHours: number
  tiePercent: number
  retentionDays: number
  samplePercent: number
  maxRecords: number
}

export type ConfigKey = keyof PaceConfig

export type NumericConfigKey =
  | "refreshMinutes"
  | "idleMinutes"
  | "ttlMinutes"
  | "resetDelaySeconds"
  | "concurrency"
  | "activeMinutes"
  | "threshold"
  | "minimumHours"
  | "tiePercent"
  | "retentionDays"
  | "samplePercent"
  | "maxRecords"

export type FieldGroupId = "refresh" | "schedule" | "records"
export type FieldUnit =
  | "minutes"
  | "seconds"
  | "accounts"
  | "percent"
  | "hours"
  | "days"
  | "records"

export interface NumericFieldDef {
  key: NumericConfigKey
  group: FieldGroupId
  kind: "int" | "float"
  min: number
  max: number
  unit: FieldUnit
}

export interface QuotaWindow {
  remaining: number | null
  reset: number | null
  seconds: number | null
}

export interface AccountRow {
  key: string
  name: string
  plan: string
  priority: number | null
  short: QuotaWindow | null
  long: QuotaWindow | null
  source: string
  updated: number | null
  next: number | null
  score: number | null
  rank: number | null
  status: string
  reason: string
  failure: string
  confidence: string | number | null
  selected: number | null
}

export interface DistributionSegment {
  name: string
  count: number
}

export interface TrendPoint {
  at: number
  remaining: number
}

export interface PaceEvent {
  at?: number | string | null
  model?: string | null
  recommended?: string | null
  actual?: string | null
  mode?: string | null
  reason?: string | null
  fallback?: boolean | string | null
  affinity?: boolean | null
  count?: number | string | null
  priority?: number | string | null
  micros?: number | string | null
}

export interface PaceState {
  config: PaceConfig
  role: PluginRole
  strategy: string
  affinity: AffinityState
  rosterFresh: boolean
  storage: StorageState
  refreshEnabled: boolean
  dropped: number
  accounts: AccountRow[]
  distribution: DistributionSegment[]
  trend: TrendPoint[]
  events: PaceEvent[]
}

export interface HistoryPoint {
  at: number
  short: number | null
  long: number | null
}

export type ApiErrorKind =
  | "auth_missing"
  | "auth_invalid"
  | "forbidden"
  | "not_found"
  | "network"
  | "timeout"
  | "bad_response"
  | "server"

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status: number
  readonly detail: string

  constructor(kind: ApiErrorKind, status = 0, detail = "") {
    super(detail || kind)
    this.name = "ApiError"
    this.kind = kind
    this.status = status
    this.detail = detail
  }
}

export type AccountSortKey =
  | "name"
  | "rank"
  | "shortRemaining"
  | "longRemaining"
  | "status"
  | "priority"
  | "updated"

export type SortDir = "asc" | "desc"

export interface AccountsFilterPreset {
  status?: string
  tier?: string
  sortKey?: AccountSortKey
  sortDir?: SortDir
  query?: string
}

export interface SettingsJumpOptions {
  openAdvanced?: boolean
  field?: `cfg-${NumericConfigKey}`
  section?: "mode" | "quota" | "advanced" | "scenario"
}

export type HistoryOutcomeFilter =
  | "all"
  | "observe"
  | "pace"
  | "fallback"
  | "affinity"
  | "native"

export interface RuntimeSummary {
  label: string
  desc: string
  tone: StatusTone
  alert: boolean
  observing: boolean
}

export interface AccountCounts {
  total: number
  available: number
  shortExhausted: number
  longExhausted: number
  stale: number
  unknown: number
  refreshFailed: number
  resetsSoon: number
  nearestReset: number | null
}
