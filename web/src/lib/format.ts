import type { TranslateFn } from "@/i18n"
import { asNum, asTs } from "./normalize"
import type { Language, QuotaWindow } from "./types"

export {
  affinityText,
  confidenceText,
  modeLabel,
  planText,
  reasonText,
  sourceText,
  statusText,
  statusTone,
  strategyText,
} from "./labels"

export function nowSec(): number {
  return Math.floor(Date.now() / 1000)
}

export function dateLocale(lang: Language): string {
  return lang === "zh" ? "zh-CN" : "en-US"
}

export function fmtDateTime(ts: number | null, lang: Language, withSeconds = false): string {
  if (ts == null) return "—"
  const d = new Date(ts * 1000)
  if (Number.isNaN(d.getTime())) return "—"
  const opts: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric"
  if (withSeconds) opts.second = "2-digit"
  try {
    return new Intl.DateTimeFormat(dateLocale(lang), opts).format(d)
  } catch {
    return d.toISOString()
  }
}

export function fmtFull(ts: number | null, lang: Language): string {
  if (ts == null) return ""
  const d = new Date(ts * 1000)
  if (Number.isNaN(d.getTime())) return ""
  try {
    return new Intl.DateTimeFormat(dateLocale(lang), {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(d)
  } catch {
    return d.toISOString()
  }
}

export function fmtDuration(sec: number, t: TranslateFn): string {
  const s = Math.max(0, Math.round(sec))
  if (s < 60) return t("durationUnderMinute")
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  const mins = Math.floor((s % 3600) / 60)
  if (days > 0) return t("durationDays", { d: days, h: hours })
  if (hours > 0) return t("durationHours", { h: hours, m: mins })
  return t("durationMinutes", { m: mins })
}

export function fmtDurationShort(sec: number, t: TranslateFn): string {
  const s = Math.max(0, Math.round(sec))
  if (s < 60) return t("durationShortUnderMin")
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  const mins = Math.floor((s % 3600) / 60)
  if (days > 0) return t("durationShortDays", { d: days, h: hours })
  if (hours > 0) return t("durationShortHours", { h: hours, m: mins })
  return t("durationShortMinutes", { m: mins })
}

export function windowResetAt(w: QuotaWindow | null): number | null {
  if (!w) return null
  const r = asTs(w.reset)
  if (r != null) return r
  const s = asNum(w.seconds)
  return s != null ? nowSec() + s : null
}

export function fmtReset(
  w: QuotaWindow | null,
  t: TranslateFn,
  lang: Language
): { text: string; title: string; due: boolean; diff?: number } {
  const ts = windowResetAt(w)
  if (ts == null) return { text: "—", title: "", due: false }
  const diff = ts - nowSec()
  if (diff <= 0) {
    return {
      text: t("resetDue"),
      title: `${t("resetDueTitle")} · ${fmtFull(ts, lang)}`,
      due: true,
    }
  }
  return {
    text: t("resetIn", { duration: fmtDuration(diff, t) }),
    title: fmtFull(ts, lang),
    due: false,
    diff,
  }
}

export function fmtAgo(ts: number | null, t: TranslateFn, lang: Language): string {
  if (ts == null) return "—"
  const diff = nowSec() - ts
  if (diff < 10) return t("justNow")
  if (diff < 60) return t("minutesAgo", { n: 1 })
  if (diff < 3600) return t("minutesAgo", { n: Math.floor(diff / 60) })
  if (diff < 86400) return t("hoursAgo", { n: Math.floor(diff / 3600) })
  if (diff < 86400 * 7) return t("daysAgo", { n: Math.floor(diff / 86400) })
  return fmtDateTime(ts, lang)
}

export function fmtNext(
  ts: number | null,
  t: TranslateFn,
  lang: Language
): { text: string; title: string } {
  if (ts == null) return { text: "—", title: "" }
  const diff = ts - nowSec()
  if (diff <= 5) return { text: t("dueNow"), title: fmtFull(ts, lang) }
  if (diff < 60) return { text: t("dueSoon"), title: fmtFull(ts, lang) }
  return { text: t("inDuration", { duration: fmtDuration(diff, t) }), title: fmtFull(ts, lang) }
}

export function fmtPct(v: number | null): string {
  if (v == null) return "—"
  const r = Math.round(v * 10) / 10
  if (Math.abs(r - Math.round(r)) < 0.001) return `${Math.round(r)}%`
  return `${r.toFixed(1)}%`
}

export function fmtScore(v: number | null): string {
  if (v == null) return "—"
  const abs = Math.abs(v)
  if (abs > 0 && abs < 0.01) return "<0.01"
  if (abs >= 1000) return v.toFixed(0)
  return v.toFixed(2).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")
}

export function fmtLatency(micros: number | null): string {
  if (micros == null) return "—"
  if (micros < 1000) return `${Math.round(micros)} µs`
  if (micros < 1_000_000) {
    const ms = micros / 1000
    return `${ms.toFixed(ms < 10 ? 2 : 1)} ms`
  }
  return `${(micros / 1_000_000).toFixed(2)} s`
}

export function clampPct(v: number): number {
  return Math.max(0, Math.min(100, v))
}

export function quotaTone(
  v: number | null,
  low: number,
  mid: number
): "default" | "warning" | "destructive" | "muted" {
  if (v == null) return "muted"
  if (v <= 0 || v < low) return "destructive"
  if (v < mid) return "warning"
  return "default"
}

export function describeError(err: unknown, t: TranslateFn): string {
  const kind = err && typeof err === "object" && "kind" in err ? String(err.kind) : "server"
  if (kind === "auth_missing") return t("errAuthMissing")
  if (kind === "auth_invalid") return t("errAuthInvalid")
  if (kind === "forbidden") return t("errForbidden")
  if (kind === "not_found") return t("errNotFound")
  if (kind === "network") return t("errNetwork")
  if (kind === "timeout") return t("errTimeout")
  if (kind === "bad_response") return t("errBadResponse")
  const detail =
    err && typeof err === "object" && "detail" in err && typeof err.detail === "string"
      ? err.detail.trim()
      : ""
  return detail ? t("errServerDetail", { detail }) : t("errServerNoDetail")
}
