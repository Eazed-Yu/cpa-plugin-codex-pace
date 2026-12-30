import type { TranslateFn } from "@/i18n"
import { CONFIG_KEYS, DEFAULT_CONFIG, FREQUENCIES, NUMERIC_FIELD_DEFS } from "./constants"
import { asText } from "./api"
import { modeLabel, nowSec, reasonText, windowResetAt } from "./format"
import type {
  AccountCounts,
  AccountRow,
  FrequencyPreset,
  NumericConfigKey,
  PaceConfig,
  PaceEvent,
  PaceState,
  RuntimeSummary,
} from "./types"

export function isAvailableAccount(a: AccountRow): boolean {
  return (
    a.status !== "disabled" &&
    a.status !== "cooldown" &&
    a.status !== "exhausted_short" &&
    a.status !== "exhausted_long"
  )
}

export function runtimeSummary(st: PaceState, t: TranslateFn): RuntimeSummary {
  const { mode } = st.config
  const { role, affinity: aff } = st
  if (mode === "native") {
    return {
      label: modeLabel("native", t),
      desc: t("rtNativeDesc"),
      tone: "neutral",
      alert: false,
      observing: false,
    }
  }
  if (st.storage === "error" || !st.rosterFresh) {
    return {
      label: t("rtYield"),
      desc: st.storage === "error" ? t("storageErrorTitle") : t("rtRosterStale"),
      tone: "warning",
      alert: true,
      observing: mode === "observe",
    }
  }
  if (role === "scheduler") {
    if (aff === "on" || aff === "unknown") {
      if (mode === "observe") {
        return {
          label: t("rtObserve"),
          desc: t(
            aff === "on"
              ? "rtSchedulerAffinityOnObserve"
              : "rtSchedulerAffinityUnknownObserve"
          ),
          tone: "warning",
          alert: true,
          observing: true,
        }
      }
      return {
        label: t("rtYield"),
        desc: t(
          aff === "on" ? "rtSchedulerAffinityOnPace" : "rtSchedulerAffinityUnknownPace"
        ),
        tone: "warning",
        alert: true,
        observing: false,
      }
    }
    if (mode === "pace") {
      return { label: t("rtPace"), desc: t("rtPaceDesc"), tone: "success", alert: false, observing: false }
    }
    return { label: t("rtObserve"), desc: t("rtObserveDesc"), tone: "info", alert: false, observing: true }
  }
  if (role === "advisor") {
    if (aff === "unknown") {
      return {
        label: t("rtWaiting"),
        desc: t("rtWaitingDesc"),
        tone: "neutral",
        alert: false,
        observing: mode === "observe",
      }
    }
    if (aff === "on") {
      if (mode === "pace") {
        return {
          label: t("rtAdvisorPace"),
          desc: t("rtAdvisorPaceDesc"),
          tone: "success",
          alert: false,
          observing: false,
        }
      }
      return {
        label: t("rtObserve"),
        desc: t("rtAdvisorObserveDesc"),
        tone: "info",
        alert: false,
        observing: true,
      }
    }
    return {
      label: t("rtNoEffect"),
      desc: t(mode === "pace" ? "rtAdvisorNoAffinity" : "rtAdvisorNoAffinityObserve"),
      tone: "warning",
      alert: true,
      observing: false,
    }
  }
  return {
    label: t("rtUnknown"),
    desc: t("rtUnknownDesc"),
    tone: "warning",
    alert: true,
    observing: false,
  }
}

export function upcomingReset(a: AccountRow, now: number): number | null {
  let nearest: number | null = null
  for (const window of [a.short, a.long]) {
    const ts = windowResetAt(window)
    if (ts == null || ts <= now || ts > now + 3600) continue
    if (nearest == null || ts < nearest) nearest = ts
  }
  return nearest
}

export function accountCounts(st: PaceState): AccountCounts {
  const counts: AccountCounts = {
    total: st.accounts.length,
    available: 0,
    shortExhausted: 0,
    longExhausted: 0,
    stale: 0,
    unknown: 0,
    refreshFailed: 0,
    resetsSoon: 0,
    nearestReset: null,
  }
  const now = nowSec()
  for (const a of st.accounts) {
    if (isAvailableAccount(a)) counts.available++
    if (a.status === "exhausted_short") counts.shortExhausted++
    if (a.status === "exhausted_long") counts.longExhausted++
    if (a.status === "stale") counts.stale++
    if (a.status === "unknown") counts.unknown++
    if (a.status === "refresh_failed") counts.refreshFailed++
    const reset = upcomingReset(a, now)
    if (reset != null) {
      counts.resetsSoon++
      if (counts.nearestReset == null || reset < counts.nearestReset) {
        counts.nearestReset = reset
      }
    }
  }
  return counts
}

export function cloneConfig(c: PaceConfig | null | undefined): PaceConfig {
  const src = c ?? DEFAULT_CONFIG
  return { ...src }
}

export function configsEqual(a: PaceConfig | null, b: PaceConfig | null): boolean {
  if (!a || !b) return false
  return CONFIG_KEYS.every((k) => a[k] === b[k])
}

export function matchesPatch(draft: PaceConfig, patch: Partial<PaceConfig>): boolean {
  return (Object.keys(patch) as (keyof PaceConfig)[]).every((k) => draft[k] === patch[k])
}

export function currentFrequency(draft: PaceConfig): FrequencyPreset {
  const names = Object.keys(FREQUENCIES) as Array<Exclude<FrequencyPreset, "custom">>
  return names.find((name) => matchesPatch(draft, FREQUENCIES[name])) ?? "custom"
}

export function validateDraft(
  draft: PaceConfig,
  t: TranslateFn
): Partial<Record<NumericConfigKey, string>> {
  const errors: Partial<Record<NumericConfigKey, string>> = {}
  for (const f of NUMERIC_FIELD_DEFS) {
    const v = draft[f.key]
    if (typeof v !== "number" || !Number.isFinite(v)) {
      errors[f.key] = t("errNumber")
      continue
    }
    if (f.kind === "int" && !Number.isInteger(v)) {
      errors[f.key] = t("errInteger")
      continue
    }
    if (v < f.min || v > f.max) {
      errors[f.key] = t("errRange", { min: f.min, max: f.max })
    }
  }
  return errors
}

export function eventFallbackText(e: PaceEvent, t: TranslateFn): string {
  const fb = e.fallback
  if (typeof fb === "boolean") return fb ? t("fallbackGeneric") : ""
  if (typeof fb === "string") {
    const trimmed = fb.trim()
    if (!trimmed || ["none", "false", "no", "null"].includes(trimmed.toLowerCase())) {
      return ""
    }
    return reasonText(trimmed, true, t)
  }
  return ""
}

export function buildRefResolver(accounts: AccountRow[]): (ref: unknown) => string | null {
  const byName = new Map<string, string | null>()
  for (const a of accounts) {
    if (!byName.has(a.name)) byName.set(a.name, a.key)
    else if (byName.get(a.name) !== a.key) byName.set(a.name, null)
  }
  return (rawRef: unknown) => {
    const ref = asText(rawRef)
    if (!ref) return null
    for (const a of accounts) {
      if (a.key === ref) return ref
    }
    return byName.has(ref) ? (byName.get(ref) ?? null) : null
  }
}

export function differentKnownAccounts(
  rec: string,
  act: string,
  resolve: (ref: unknown) => string | null
): boolean {
  if (!rec || !act || rec === act) return false
  const ra = resolve(rec)
  const rb = resolve(act)
  return ra != null && rb != null && ra !== rb
}
