import { useCallback, useEffect, useRef, useState } from "react"
import { fetchAccountHistory } from "@/lib/api"
import type { HistoryPoint } from "@/lib/types"

interface HistoryResult {
  key: string | null
  error: unknown
  points: HistoryPoint[]
}

export function useAccountHistory(accountKey: string | null) {
  const [result, setResult] = useState<HistoryResult>({
    key: null,
    error: null,
    points: [],
  })
  const [reloadTick, setReloadTick] = useState(0)
  const tokenRef = useRef(0)

  const reload = useCallback(() => {
    setResult({ key: null, error: null, points: [] })
    setReloadTick((n) => n + 1)
  }, [])

  useEffect(() => {
    if (!accountKey) return
    const token = ++tokenRef.current
    let cancelled = false

    fetchAccountHistory(accountKey)
      .then((points) => {
        if (cancelled || token !== tokenRef.current) return
        setResult({ key: accountKey, error: null, points })
      })
      .catch((error: unknown) => {
        if (cancelled || token !== tokenRef.current) return
        setResult({ key: accountKey, error, points: [] })
      })

    return () => {
      cancelled = true
    }
  }, [accountKey, reloadTick])

  const loading = accountKey !== null && result.key !== accountKey

  return {
    loading,
    error: loading ? null : result.error,
    points: loading ? [] : result.points,
    reload,
  }
}
