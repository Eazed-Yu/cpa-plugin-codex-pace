import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useI18n } from "@/i18n"

interface SaveBarProps {
  dirty: boolean
  invalid: boolean
  saving: boolean
  clearing: boolean
  onDiscard: () => void
  onSave: () => void
}

export function SaveBar({
  dirty,
  invalid,
  saving,
  clearing,
  onDiscard,
  onSave,
}: SaveBarProps) {
  const { t } = useI18n()

  if (!dirty && !saving) return null

  const statusText = saving
    ? t("savingSummary")
    : invalid
      ? t("invalidSummary")
      : dirty
        ? t("unsaved")
        : t("allSaved")

  const dotClass =
    invalid && !saving
      ? "bg-destructive"
      : dirty && !saving
        ? "bg-warning"
        : "bg-success"

  const textClass =
    invalid && !saving
      ? "text-destructive"
      : dirty && !saving
        ? "text-warning"
        : "text-muted-foreground"

  return (
    <div
      role="group"
      aria-label={t("save")}
      className="sticky bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card/95 px-4 py-2.5 shadow-lg backdrop-blur-md"
    >
      <div className={cn("flex items-center gap-2 text-xs", textClass)}>
        <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", dotClass)} />
        <span role="status" aria-live="polite">
          {statusText}
        </span>
      </div>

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
