import type { ComponentType } from "react"
import { DatabaseIcon, InfoIcon, ShieldAlertIcon } from "lucide-react"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { useI18n } from "@/i18n"
import { runtimeSummary } from "@/lib/runtime"
import type { PaceState } from "@/lib/types"
import { HelpTip } from "./help-tip"

interface NoticeItem {
  id: string
  variant: "warning" | "subtle"
  icon: ComponentType
  title: string
  help?: string
}

function NoticeList({ items }: { items: NoticeItem[] }) {
  if (!items.length) return null
  return (
    <div className="flex flex-col gap-2">
      {items.map((item) => {
        const Icon = item.icon
        return (
          <Alert key={item.id} variant={item.variant} className="items-center py-2.5">
            <Icon />
            <AlertTitle className="flex items-center gap-2 text-xs font-medium">
              <span>{item.title}</span>
              {item.help && <HelpTip text={item.help} />}
            </AlertTitle>
          </Alert>
        )
      })}
    </div>
  )
}

export function RuntimeNotices({ state }: { state: PaceState }) {
  const { t } = useI18n()
  const items: NoticeItem[] = []
  if (state.storage === "error") {
    items.push({
      id: "storage",
      variant: "warning",
      icon: DatabaseIcon,
      title: t("storageErrorTitle"),
      help: t("storageErrorDesc"),
    })
  }
  if (!state.refreshEnabled) {
    items.push({
      id: "passive",
      variant: "subtle",
      icon: InfoIcon,
      title: t("refreshDisabledTitle"),
      help: t("refreshDisabledDesc"),
    })
  }
  return <NoticeList items={items} />
}

export function HistoryNotices({ state }: { state: PaceState }) {
  const { t } = useI18n()
  const items: NoticeItem[] = []
  if (state.dropped > 0) {
    items.push({
      id: "dropped",
      variant: "subtle",
      icon: InfoIcon,
      title: t("droppedText", { n: state.dropped }),
      help: t("droppedTip"),
    })
  }
  if (state.storage === "error") {
    items.push({
      id: "storage",
      variant: "warning",
      icon: DatabaseIcon,
      title: t("storageErrorTitle"),
      help: t("storageErrorDesc"),
    })
  }
  return <NoticeList items={items} />
}

export function SettingsContextNotices({ state }: { state: PaceState }) {
  const { t } = useI18n()
  const rt = runtimeSummary(state, t)
  const items: NoticeItem[] = []
  if (rt.alert && state.storage !== "error") {
    items.push({
      id: "runtime-alert",
      variant: "warning",
      icon: ShieldAlertIcon,
      title: rt.desc,
    })
  }
  if (state.storage === "error") {
    items.push({
      id: "storage",
      variant: "warning",
      icon: DatabaseIcon,
      title: t("storageErrorTitle"),
      help: t("storageErrorDesc"),
    })
  }
  if (!state.refreshEnabled) {
    items.push({
      id: "passive",
      variant: "subtle",
      icon: InfoIcon,
      title: t("refreshDisabledTitle"),
      help: t("refreshDisabledDesc"),
    })
  }
  return <NoticeList items={items} />
}
