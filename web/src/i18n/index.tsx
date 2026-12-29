import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { LANG_STORE } from "@/lib/constants"
import { getHostRoot, readOwnLanguage, resolveLanguage, saveOwnLanguage } from "@/lib/cpamc"
import type { Language } from "@/lib/types"
import { en } from "./en"
import { zh, type TranslationKey } from "./zh"

export type { TranslationKey }

export type TranslateVars = Record<string, string | number>
export type TranslateFn = (key: TranslationKey, vars?: TranslateVars) => string

const TABLES: Record<Language, Record<TranslationKey, string>> = { zh, en }

export function translate(lang: Language, key: TranslationKey, vars?: TranslateVars): string {
  const raw = TABLES[lang][key] ?? zh[key] ?? key
  if (!vars) return raw
  return raw.replace(/\{(\w+)\}/g, (_, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : `{${name}}`
  )
}

interface I18nContextValue {
  lang: Language
  t: TranslateFn
  toggleLanguage: () => void
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Language>(() => resolveLanguage(getHostRoot()))

  const t = useCallback<TranslateFn>(
    (key, vars) => translate(lang, key, vars),
    [lang]
  )

  const toggleLanguage = useCallback(() => {
    setLang((prev) => {
      const next: Language = prev === "zh" ? "en" : "zh"
      saveOwnLanguage(next)
      return next
    })
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en"
    document.title = translate(lang, "appTitle")
  }, [lang])

  useEffect(() => {
    const hostRoot = getHostRoot()
    const onStorage = (e: StorageEvent) => {
      if (e.key === "cli-proxy-language" || e.key === LANG_STORE) {
        if (hostRoot || !readOwnLanguage() || e.key === LANG_STORE) {
          setLang(resolveLanguage(hostRoot))
        }
      }
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [])

  const value = useMemo(() => ({ lang, t, toggleLanguage }), [lang, t, toggleLanguage])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error("useI18n must be used within I18nProvider")
  return ctx
}
