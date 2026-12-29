import { useCallback, useEffect, useState } from "react"
import { THEME_STORE } from "@/lib/constants"
import {
  getHostRoot,
  mirrorHostTokens,
  readCPAMCTheme,
  readOwnTheme,
  resolveTheme,
  saveOwnTheme,
} from "@/lib/cpamc"
import type { ThemeMode } from "@/lib/types"

function applyThemeToDOM(theme: ThemeMode, hostRoot: HTMLElement | null) {
  const root = document.documentElement
  root.setAttribute("data-theme", theme)
  root.classList.toggle("dark", theme === "dark")
  root.style.colorScheme = theme === "dark" ? "dark" : "light"
  mirrorHostTokens(hostRoot)
}

export function useTheme() {
  const [hostRoot] = useState<HTMLElement | null>(() => getHostRoot())
  const [theme, setTheme] = useState<ThemeMode>(() => resolveTheme(hostRoot))

  useEffect(() => {
    applyThemeToDOM(theme, hostRoot)
  }, [theme, hostRoot])

  useEffect(() => {
    const cleanups: Array<() => void> = []

    if (hostRoot) {
      const observer = new MutationObserver(() => {
        const next = resolveTheme(hostRoot)
        setTheme(next)
        applyThemeToDOM(next, hostRoot)
      })
      observer.observe(hostRoot, { attributes: true, attributeFilter: ["data-theme"] })
      const onResize = () => mirrorHostTokens(hostRoot)
      window.addEventListener("resize", onResize)
      cleanups.push(() => {
        observer.disconnect()
        window.removeEventListener("resize", onResize)
      })
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === "cli-proxy-theme" || e.key === THEME_STORE) {
        if (hostRoot || !readOwnTheme() || e.key === THEME_STORE) {
          setTheme(resolveTheme(hostRoot))
        }
      }
    }
    window.addEventListener("storage", onStorage)
    cleanups.push(() => window.removeEventListener("storage", onStorage))

    const mq = window.matchMedia?.("(prefers-color-scheme: dark)")
    if (mq) {
      const onMQ = () => {
        if (!hostRoot && !readOwnTheme() && !readCPAMCTheme(null)) {
          setTheme(resolveTheme(null))
        }
      }
      mq.addEventListener("change", onMQ)
      cleanups.push(() => mq.removeEventListener("change", onMQ))
    }

    return () => {
      for (const fn of cleanups) fn()
    }
  }, [hostRoot])

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: "light" | "dark" = prev === "dark" ? "light" : "dark"
      saveOwnTheme(next)
      return next
    })
  }, [])

  return {
    theme,
    embedded: hostRoot !== null,
    toggleTheme,
  }
}
