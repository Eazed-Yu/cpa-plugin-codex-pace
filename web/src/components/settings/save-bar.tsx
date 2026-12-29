import { useMemo } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { Spinner } from "@/components/ui/spinner"
import { useI18n } from "@/i18n"
import { CONFIG_KEYS } from "@/lib/constants"
import { modeLabel } from "@/lib/format"
import type { ConfigKey, NumericConfigKey, PaceConfig } from "@/lib/types"
import { FIELD_LABEL_KEYS } from "./numeric-field"

interface SaveBarProps {
  draft: PaceConfig
  savedConfig: PaceConfig
  dirty: boolean
  invalid: boolean
  saving: boolean
  clearing: boolean
  onDiscard: () => void
  onSave: () => void
}

export function SaveBar({
  draft,
  savedConfig,
  dirty,
  invalid,
  saving,
  clearing,
  onDiscard,
  onSave,
}: SaveBarProps) {
  const { t } = useI18n()

  const changedItems = useMemo(() => {
    const list: Array<{ key: ConfigKey; label: string; value: string }> = []
    for (const k of CONFIG_KEYS) {
      if (draft[k] === savedConfig[k]) continue
      if (k === "mode") {
        list.push({ key: k, label: t("secMode"), value: modeLabel(draft.mode, t) })
      } else if (k === "protect") {
        list.push({
          key: k,
          label: t("fieldProtect"),
          value: draft.protect ? t("affinityOn") : t("affinityOff"),
        })
      } else if (k === "startupRefresh") {
        list.push({
          key: k,
          label: t("fieldStartupRefresh"),
          value: draft.startupRefresh ? t("affinityOn") : t("affinityOff"),
        })
      } else {
        const nk = k as NumericConfigKey
        list.push({
          key: k,
          label: t(FIELD_LABEL_KEYS[nk]),
          value: Number.isFinite(draft[nk]) ? String(draft[nk]) : "—",
        })
      }
    }
    return list
  }, [draft, savedConfig, t])

  if (!dirty && !saving) return null

  const badgeVariant =
    invalid && !saving
      ? "destructive"
      : dirty && !saving
        ? "warning"
        : "info"

  const badgeLabel = saving
    ? t("saving")
    : invalid
      ? t("invalidSummary")
      : t("unsavedCount", { n: changedItems.length })

  return (
    <div
      role="group"
      aria-label={t("save")}
      className="sticky bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-4 py-2.5 shadow-lg backdrop-blur-md"
    >
      <HoverCard>
        <HoverCardTrigger
          render={
            <span
              role="status"
              aria-live="polite"
              tabIndex={0}
              className="inline-flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Badge variant={badgeVariant} className="h-6 cursor-default gap-1.5 px-2.5">
                <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                {badgeLabel}
              </Badge>
            </span>
          }
        />
        {changedItems.length > 0 && (
          <HoverCardContent align="start" className="flex flex-col gap-1.5">
            <div className="font-semibold text-foreground">
              {t("changedFieldsTitle")}
            </div>
            <div className="flex flex-col gap-1">
              {changedItems.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 text-[11.5px]"
                >
                  <span className="text-muted-foreground">{item.label}</span>
                  <span className="font-mono font-medium text-foreground">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </HoverCardContent>
        )}
      </HoverCard>

      <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
        <Button
          type="button"
          variant="outline"
          disabled={!dirty || saving || clearing}
          onClick={onDiscard}
          className="flex-1 sm:flex-none"
        >
          {t("discard")}
        </Button>
        <Button
          type="button"
          disabled={!dirty || invalid || saving || clearing}
          onClick={onSave}
          className="flex-1 sm:flex-none"
        >
          {saving && <Spinner data-icon="inline-start" />}
          {saving ? t("saving") : t("save")}
        </Button>
      </div>
    </div>
  )
}
