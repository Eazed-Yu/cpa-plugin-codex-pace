import {
  AlertTriangleIcon,
  DatabaseIcon,
  LayersIcon,
  RadioIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
} from "lucide-react"
import { useI18n } from "@/i18n"
import { getErrorKind } from "@/lib/api"
import { describeError, fmtFull } from "@/lib/format"
import { runtimeSummary } from "@/lib/runtime"
import type { ApiError, PaceState, SettingsJumpOptions } from "@/lib/types"
import { SignalTag } from "./signal-tag"

interface StatusStripProps {
  state: PaceState
  globalError: ApiError | null
  lastStateAt: number
  onRetrySync: () => void
  onJumpSettings: (opts?: SettingsJumpOptions) => void
}

export function StatusStrip({
  state,
  globalError,
  lastStateAt,
  onRetrySync,
  onJumpSettings,
}: StatusStripProps) {
  const { lang, t } = useI18n()
  const rt = runtimeSummary(state, t)

  const syncErrAuth =
    globalError != null &&
    ["auth_missing", "auth_invalid", "forbidden"].includes(getErrorKind(globalError))
  const syncDetail = globalError
    ? globalError.detail || (globalError.status ? `HTTP ${globalError.status}` : "")
    : ""

  const hasTags =
    Boolean(globalError) ||
    state.storage === "error" ||
    !state.rosterFresh ||
    rt.alert ||
    !state.refreshEnabled ||
    state.dropped > 0

  if (!hasTags) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {globalError && (
        <SignalTag
          label={t("tagSyncError")}
          tone={syncErrAuth ? "destructive" : "warning"}
          icon={AlertTriangleIcon}
          hoverTitle={t("globalErrorTitle")}
          hoverDescription={`${t("globalErrorStale")} ${describeError(globalError, t)}`}
          hoverMeta={
            (syncDetail || lastStateAt > 0) && (
              <div className="flex flex-col gap-0.5 rounded-md bg-surface-subtle px-2 py-1 font-mono text-[10.5px] text-muted-foreground">
                {syncDetail && <span className="break-words">{syncDetail}</span>}
                {lastStateAt > 0 && (
                  <span>{fmtFull(Math.floor(lastStateAt / 1000), lang)}</span>
                )}
              </div>
            )
          }
          actionHint={t("clickToRetry")}
          onClick={onRetrySync}
        />
      )}

      {state.storage === "error" && (
        <SignalTag
          label={t("tagStorageError")}
          tone="destructive"
          icon={DatabaseIcon}
          hoverTitle={t("storageErrorTitle")}
          hoverDescription={t("storageErrorDesc")}
          actionHint={t("clickToFix")}
          onClick={() => onJumpSettings({ section: "mode" })}
        />
      )}

      {!state.rosterFresh && (
        <SignalTag
          label={t("tagRosterStale")}
          tone="warning"
          icon={RefreshCwIcon}
          hoverTitle={t("syncStale")}
          hoverDescription={t("rtRosterStale")}
          actionHint={t("clickToRetry")}
          onClick={onRetrySync}
        />
      )}

      {rt.alert && state.storage !== "error" && state.rosterFresh && (
        <SignalTag
          label={t("tagRoleMismatch")}
          tone="warning"
          icon={ShieldAlertIcon}
          hoverTitle={rt.label}
          hoverDescription={rt.desc}
          actionHint={t("clickToFix")}
          onClick={() => onJumpSettings({ section: "mode" })}
        />
      )}

      {!state.refreshEnabled && (
        <SignalTag
          label={t("tagPassive")}
          tone="neutral"
          icon={RadioIcon}
          hoverTitle={t("refreshDisabledTitle")}
          hoverDescription={t("refreshDisabledDesc")}
          actionHint={t("clickToFix")}
          onClick={() => onJumpSettings({ section: "quota" })}
        />
      )}

      {state.dropped > 0 && (
        <SignalTag
          label={t("tagDropped", { n: state.dropped })}
          tone="neutral"
          icon={LayersIcon}
          hoverTitle={t("droppedText", { n: state.dropped })}
          hoverDescription={t("droppedTip")}
          actionHint={t("clickToRecords")}
          onClick={() =>
            onJumpSettings({
              openAdvanced: true,
              section: "advanced",
              field: "cfg-retentionDays",
            })
          }
        />
      )}
    </div>
  )
}
