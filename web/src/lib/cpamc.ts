import { LANG_STORE, THEME_STORE } from "./constants"
import type { Language, ThemeMode } from "./types"

function readStoredJSON(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) || "null")
  } catch {
    return null
  }
}

export function getHostRoot(): HTMLElement | null {
  try {
    if (window.parent !== window && window.parent.location.origin === window.location.origin) {
      return window.parent.document.documentElement
    }
  } catch {
    // Cross-origin parent: treat as standalone.
  }
  return null
}

// Mirror resolved tokens from same-origin CPAMC host into shadcn CSS variables.
// Never mutates the parent document.
export function mirrorHostTokens(hostRoot: HTMLElement | null): void {
  const root = document.documentElement
  if (!hostRoot) {
    root.classList.remove("embedded")
    return
  }

  root.classList.add("embedded")
  const vars = window.parent.getComputedStyle(hostRoot)
  const read = (name: string): string => vars.getPropertyValue(`--${name}`).trim()

  const setVar = (target: string, source: string, fallbackSource?: string) => {
    const value = read(source) || (fallbackSource ? read(fallbackSource) : "")
    if (value) root.style.setProperty(`--${target}`, value)
    else root.style.removeProperty(`--${target}`)
  }

  setVar("background", "bg-secondary")
  setVar("card", "bg-primary")
  setVar("popover", "floating-surface", "bg-primary")
  setVar("surface-subtle", "bg-quinary", "bg-secondary")
  setVar("secondary", "bg-quinary", "bg-tertiary")
  setVar("muted", "bg-tertiary", "bg-quinary")
  setVar("accent", "bg-hover")
  setVar("tab-track", "bg-tertiary")
  setVar("border", "border-color")
  setVar("input", "border-primary", "border-color")
  setVar("foreground", "text-primary")
  setVar("card-foreground", "text-primary")
  setVar("popover-foreground", "text-primary")
  setVar("secondary-foreground", "text-primary")
  setVar("accent-foreground", "text-primary")
  setVar("muted-foreground", "text-tertiary", "text-secondary")
  setVar("primary", "primary-solid", "primary-color")
  setVar("primary-foreground", "primary-contrast")
  setVar("info", "primary-color")
  setVar("ring", "primary-color")
  setVar("chart-1", "primary-color")
  setVar("success", "success-color")
  setVar("warning", "warning-color")
  setVar("destructive", "error-color")

  const gutter = Math.max(20, Math.min(48, window.parent.innerWidth * 0.03))
  root.style.setProperty("--gutter", `${gutter}px`)

  const hostFont = window.parent.getComputedStyle(window.parent.document.body).fontFamily
  if (hostFont) {
    root.style.setProperty("--pace-font-sans", hostFont)
  }
}

export function readCPAMCTheme(hostRoot: HTMLElement | null): ThemeMode | null {
  if (hostRoot) {
    const t = hostRoot.dataset.theme
    if (t === "dark") return "dark"
    if (t === "white") return "white"
    return "light"
  }
  const obj = readStoredJSON("cli-proxy-theme") as { state?: { theme?: unknown } } | null
  const value = obj?.state?.theme
  if (value === "dark") return "dark"
  if (value === "white") return "white"
  if (value === "light" || value === "auto") {
    const prefersDark =
      value === "auto" &&
      Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches)
    return prefersDark ? "dark" : "light"
  }
  return null
}

export function readOwnTheme(): ThemeMode | null {
  try {
    const v = window.localStorage.getItem(THEME_STORE)
    return v === "light" || v === "dark" ? v : null
  } catch {
    return null
  }
}

export function saveOwnTheme(theme: "light" | "dark"): void {
  try {
    window.localStorage.setItem(THEME_STORE, theme)
  } catch {
    // Ignore storage quota or sandbox errors.
  }
}

export function resolveTheme(hostRoot: HTMLElement | null): ThemeMode {
  if (hostRoot) return readCPAMCTheme(hostRoot) ?? "light"
  const own = readOwnTheme()
  if (own) return own
  const cp = readCPAMCTheme(null)
  if (cp) return cp
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

export function readCPAMCLanguage(): Language | null {
  const raw = readStoredJSON("cli-proxy-language") as { state?: { language?: unknown } } | null
  const value = raw?.state?.language
  if (typeof value === "string") {
    return value.toLowerCase().startsWith("zh") ? "zh" : "en"
  }
  return null
}

export function readOwnLanguage(): Language | null {
  try {
    const v = window.localStorage.getItem(LANG_STORE)
    return v === "zh" || v === "en" ? v : null
  } catch {
    return null
  }
}

export function saveOwnLanguage(lang: Language): void {
  try {
    window.localStorage.setItem(LANG_STORE, lang)
  } catch {
    // Ignore storage errors.
  }
}

export function resolveLanguage(hostRoot: HTMLElement | null): Language {
  const cp = readCPAMCLanguage()
  if (hostRoot && cp) return cp
  const own = readOwnLanguage()
  if (own) return own
  if (cp) return cp
  const nav = navigator.languages?.[0] || navigator.language || "zh-CN"
  return nav.toLowerCase().startsWith("zh") ? "zh" : "en"
}
