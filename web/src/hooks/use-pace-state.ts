import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "@/components/ui/toast"
import { useI18n } from "@/i18n"
import {
  clearTemporaryKey,
  fetchPaceState,
  getErrorKind,
  postClearHistory,
  postRefresh,
  putSettings,
  setTemporaryKey,
} from "@/lib/api"
import { DEFAULT_CONFIG, POLL_MS } from "@/lib/constants"
import { describeError } from "@/lib/format"
import { cloneConfig, configsEqual, validateDraft } from "@/lib/runtime"
import { ApiError, type PaceConfig, type PaceState } from "@/lib/types"

interface UsePaceStateOptions {
  onRefreshed?: (keys: string[]) => void
  onCleared?: () => void
}

export function usePaceState(options: UsePaceStateOptions = {}) {
  const { t } = useI18n()
  const [state, setState] = useState<PaceState | null>(null)
  const [booting, setBooting] = useState(true)
  const [fatal, setFatal] = useState<ApiError | null>(null)
  const [globalError, setGlobalError] = useState<ApiError | null>(null)
  const [lastStateAt, setLastStateAt] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [clearing, setClearing] = useState(false)

  const [savedConfig, setSavedConfig] = useState<PaceConfig>(() => cloneConfig(DEFAULT_CONFIG))
  const [draft, setDraft] = useState<PaceConfig>(() => cloneConfig(DEFAULT_CONFIG))
  const settingsInitRef = useRef(false)
  const loadSeqRef = useRef(0)

  const stateRef = useRef(state)
  const fatalRef = useRef(fatal)
  const lastStateAtRef = useRef(lastStateAt)
  const busyRef = useRef({ refreshing, saving, clearing })
  const draftRef = useRef(draft)
  const savedConfigRef = useRef(savedConfig)
  const optionsRef = useRef(options)
  const tRef = useRef(t)

  useEffect(() => {
    stateRef.current = state
    fatalRef.current = fatal
    lastStateAtRef.current = lastStateAt
    busyRef.current = { refreshing, saving, clearing }
    draftRef.current = draft
    savedConfigRef.current = savedConfig
    optionsRef.current = options
    tRef.current = t
  })

  const settingsDirty = state !== null && !configsEqual(draft, savedConfig)

  const fetchLatest = useCallback(
    async (opts: { userInitiated?: boolean; forceSettings?: boolean } = {}) => {
      const seq = ++loadSeqRef.current
      try {
        const next = await fetchPaceState()
        if (seq !== loadSeqRef.current) return
        setFatal(null)
        setGlobalError(null)
        setState(next)
        setLastStateAt(Date.now())

        const nextSaved = cloneConfig(next.config)
        const wasDirty =
          settingsInitRef.current && !configsEqual(draftRef.current, savedConfigRef.current)
        setSavedConfig(nextSaved)
        if (!settingsInitRef.current || opts.forceSettings || !wasDirty) {
          setDraft(cloneConfig(nextSaved))
          settingsInitRef.current = true
        }
      } catch (err) {
        if (seq !== loadSeqRef.current) return
        const apiErr = err instanceof ApiError ? err : new ApiError("server")
        if (apiErr.kind === "auth_missing" || apiErr.kind === "auth_invalid") {
          clearTemporaryKey()
        }
        if (!stateRef.current) {
          setFatal(apiErr)
        } else {
          setGlobalError(apiErr)
          if (opts.userInitiated) {
            toast.add({
              title: describeError(apiErr, tRef.current),
              type: "error",
              timeout: 6200,
            })
          }
        }
      } finally {
        if (seq === loadSeqRef.current) {
          setBooting(false)
        }
      }
    },
    []
  )

  const loadState = useCallback(
    async (opts: { userInitiated?: boolean; forceSettings?: boolean } = {}) => {
      if (!stateRef.current) {
        setBooting(true)
        setFatal(null)
      }
      await fetchLatest(opts)
    },
    [fetchLatest]
  )

  const connectWithTemporaryKey = useCallback(
    (key: string) => {
      setTemporaryKey(key)
      if (key.trim()) {
        void loadState({ userInitiated: true })
      }
    },
    [loadState]
  )

  const refreshQuotas = useCallback(
    async (keys: string[]) => {
      if (busyRef.current.refreshing || !stateRef.current?.refreshEnabled) return
      setRefreshing(true)
      try {
        await postRefresh(keys)
        toast.add({ title: tRef.current("refreshSuccess"), type: "success", timeout: 4200 })
        await fetchLatest()
        optionsRef.current.onRefreshed?.(keys)
      } catch (err) {
        toast.add({
          title: describeError(err, tRef.current) || tRef.current("refreshFailed"),
          type: "error",
          timeout: 6200,
        })
      } finally {
        setRefreshing(false)
      }
    },
    [fetchLatest]
  )

  const updateDraft = useCallback((patch: Partial<PaceConfig>) => {
    setDraft((prev) => ({ ...prev, ...patch }))
  }, [])

  const discardSettings = useCallback(() => {
    setDraft(cloneConfig(savedConfigRef.current))
  }, [])

  const saveSettings = useCallback(async () => {
    if (busyRef.current.saving) return
    const currentDraft = draftRef.current
    const errs = validateDraft(currentDraft, tRef.current)
    if (Object.keys(errs).length > 0 || configsEqual(currentDraft, savedConfigRef.current)) {
      return
    }
    setSaving(true)
    const payload = cloneConfig(currentDraft)
    try {
      await putSettings(payload)
      setFatal(null)
      setSavedConfig(cloneConfig(payload))
      setDraft(cloneConfig(payload))
      toast.add({ title: tRef.current("saveSuccess"), type: "success", timeout: 4200 })
      await fetchLatest({ forceSettings: true })
    } catch (err) {
      toast.add({
        title: describeError(err, tRef.current),
        type: "error",
        timeout: 6200,
      })
    } finally {
      setSaving(false)
    }
  }, [fetchLatest])

  const clearHistory = useCallback(async () => {
    if (busyRef.current.clearing) return
    setClearing(true)
    try {
      await postClearHistory()
      optionsRef.current.onCleared?.()
      toast.add({ title: tRef.current("clearSuccess"), type: "success", timeout: 4200 })
      await fetchLatest()
    } catch (err) {
      toast.add({
        title: describeError(err, tRef.current) || tRef.current("clearFailed"),
        type: "error",
        timeout: 6200,
      })
    } finally {
      setClearing(false)
    }
  }, [fetchLatest])

  // Initial load + periodic polling.
  useEffect(() => {
    let cancelled = false
    void Promise.resolve().then(() => {
      if (!cancelled) void fetchLatest()
    })
    const timer = window.setInterval(() => {
      if (document.hidden) return
      const b = busyRef.current
      if (b.saving || b.clearing || b.refreshing) return
      if (!stateRef.current) return
      void fetchLatest()
    }, POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [fetchLatest])

  // Visibility & storage listeners.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) return
      if (fatalRef.current || !stateRef.current) {
        void loadState()
      } else if (Date.now() - lastStateAtRef.current > 5000) {
        void fetchLatest()
      }
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === "cli-proxy-auth" || e.key === "isLoggedIn") {
        clearTemporaryKey()
      }
      if (e.key === "cli-proxy-auth" && fatalRef.current) {
        const kind = getErrorKind(fatalRef.current)
        if (kind === "auth_missing" || kind === "auth_invalid") {
          void loadState()
        }
      }
    }
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("storage", onStorage)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("storage", onStorage)
    }
  }, [fetchLatest, loadState])

  // Warn before closing with unsaved settings changes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (settingsDirty) {
        e.preventDefault()
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [settingsDirty])

  return {
    state,
    booting,
    fatal,
    globalError,
    lastStateAt,
    refreshing,
    saving,
    clearing,
    draft,
    savedConfig,
    settingsDirty,
    loadState,
    connectWithTemporaryKey,
    refreshQuotas,
    updateDraft,
    discardSettings,
    saveSettings,
    clearHistory,
  }
}
