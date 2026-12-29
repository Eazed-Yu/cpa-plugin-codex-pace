import { API_BASE } from "./constants"
import { isRecord, normalizeHistory, normalizeState } from "./normalize"
import {
  ApiError,
  type ApiErrorKind,
  type HistoryPoint,
  type PaceConfig,
  type PaceState,
} from "./types"

export { asNum, asText, asTs, normalizeConfig, normalizeHistory, normalizeState } from "./normalize"

// In-memory only temporary management key when "Remember password" is off.
// Never persisted to storage, query parameters, or HTML.
let temporaryKey = ""

export function setTemporaryKey(key: string): void {
  temporaryKey = key.trim()
}

export function clearTemporaryKey(): void {
  temporaryKey = ""
}

function xorDecode(b64: string, keyText: string): string {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const key = new TextEncoder().encode(keyText)
  const out = new Uint8Array(bytes.length)
  for (let j = 0; j < bytes.length; j++) out[j] = bytes[j] ^ key[j % key.length]
  return new TextDecoder().decode(out)
}

export function readCPAMCAuthKey(): string {
  if (temporaryKey) return temporaryKey
  try {
    const raw = window.localStorage.getItem("cli-proxy-auth")
    if (!raw || !raw.startsWith("enc::v2::")) return ""
    const plain = xorDecode(
      raw.slice("enc::v2::".length),
      "cli-proxy-api-webui::secure-storage|" + window.location.host
    )
    const parsed = JSON.parse(plain) as { state?: { managementKey?: unknown } }
    const value = parsed?.state?.managementKey
    return typeof value === "string" ? value.trim() : ""
  } catch {
    return ""
  }
}

function extractErrorDetail(data: unknown): string {
  if (!data) return ""
  if (typeof data === "string") return data.slice(0, 300)
  if (!isRecord(data)) return ""
  for (const candidate of [data.error, data.message, data.detail, data.msg]) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim().slice(0, 300)
    }
    if (isRecord(candidate)) {
      if (typeof candidate.message === "string" && candidate.message.trim()) {
        return candidate.message.trim().slice(0, 300)
      }
      if (typeof candidate.detail === "string" && candidate.detail.trim()) {
        return candidate.detail.trim().slice(0, 300)
      }
    }
  }
  return ""
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT"
  body?: unknown
  timeoutMs?: number
}

async function apiRequest(path: string, opts: RequestOptions = {}): Promise<unknown> {
  const key = readCPAMCAuthKey()
  if (!key) {
    throw new ApiError("auth_missing", 0)
  }

  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), opts.timeoutMs ?? 18_000)

  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    Accept: "application/json",
  }

  const init: RequestInit = {
    method: opts.method ?? "GET",
    headers,
    redirect: "error",
    credentials: "same-origin",
    cache: "no-store",
    signal: controller.signal,
  }

  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json"
    init.body = JSON.stringify(opts.body)
  }

  try {
    const res = await fetch(`${API_BASE}${path}`, init)
    const text = await res.text()
    window.clearTimeout(timeout)

    let data: unknown = null
    let parseFailed = false
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        parseFailed = true
      }
    }

    if (!res.ok) {
      const detail = parseFailed
        ? text.trim().startsWith("<")
          ? ""
          : text.trim().slice(0, 300)
        : extractErrorDetail(data)
      let kind: ApiErrorKind = "server"
      if (res.status === 401) kind = "auth_invalid"
      else if (res.status === 403) kind = "forbidden"
      else if (res.status === 404) kind = "not_found"
      throw new ApiError(kind, res.status, detail)
    }

    if (parseFailed) {
      if ((opts.method ?? "GET") === "GET") {
        throw new ApiError("bad_response", res.status)
      }
      return {}
    }

    return data ?? {}
  } catch (err) {
    window.clearTimeout(timeout)
    if (err instanceof ApiError) throw err
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError("timeout", 0)
    }
    throw new ApiError("network", 0)
  }
}

export async function fetchPaceState(): Promise<PaceState> {
  const raw = await apiRequest("/state", { method: "GET" })
  return normalizeState(raw)
}

export async function fetchAccountHistory(key: string): Promise<HistoryPoint[]> {
  const raw = await apiRequest(`/history?key=${encodeURIComponent(key)}`, { method: "GET" })
  return normalizeHistory(raw)
}

export async function putSettings(config: PaceConfig): Promise<void> {
  await apiRequest("/settings", { method: "PUT", body: config })
}

export async function postRefresh(keys: string[]): Promise<void> {
  await apiRequest("/refresh", {
    method: "POST",
    body: { keys },
    timeoutMs: 30_000,
  })
}

export async function postClearHistory(): Promise<void> {
  await apiRequest("/clear", {
    method: "POST",
    body: {},
    timeoutMs: 30_000,
  })
}

export function getErrorKind(err: unknown): ApiErrorKind {
  return err instanceof ApiError ? err.kind : "server"
}
