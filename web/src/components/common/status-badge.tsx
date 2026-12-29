import { Badge } from "@/components/ui/badge"
import { useI18n } from "@/i18n"
import { modeLabel, statusText, statusTone } from "@/lib/format"
import type { StatusTone } from "@/lib/types"

function toneToBadgeVariant(tone: StatusTone) {
  switch (tone) {
    case "success":
      return "success" as const
    case "info":
      return "info" as const
    case "warning":
      return "warning" as const
    case "destructive":
      return "destructive" as const
    default:
      return "secondary" as const
  }
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n()
  const tone = statusTone(status)
  return (
    <Badge variant={toneToBadgeVariant(tone)}>
      <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
      {statusText(status, t)}
    </Badge>
  )
}

export function ModeBadge({ mode }: { mode: string }) {
  const { t } = useI18n()
  return (
    <Badge variant={mode === "pace" ? "info" : "secondary"}>
      {modeLabel(mode, t)}
    </Badge>
  )
}
