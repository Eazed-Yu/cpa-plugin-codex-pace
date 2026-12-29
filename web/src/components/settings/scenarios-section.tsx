import type { ComponentType } from "react"
import {
  CheckIcon,
  EyeIcon,
  FlameIcon,
  GaugeIcon,
  Link2Icon,
  ShieldOffIcon,
  UsersIcon,
} from "lucide-react"
import { cn } from "cn"
import { InfoIconTip } from "@/components/common/signal-tag"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { toast } from "@/components/ui/toast"
import { useI18n, type TranslationKey } from "@/i18n"
import { SCENARIOS, type ScenarioId } from "@/lib/constants"
import { modeLabel } from "@/lib/format"
import { matchesPatch } from "@/lib/runtime"
import type { PaceConfig } from "@/lib/types"

interface ScenariosSectionProps {
  draft: PaceConfig
  onApplyPatch: (patch: Partial<PaceConfig>) => void
}

const SCENE_META: Record<
  ScenarioId,
  {
    shortKey: TranslationKey
    titleKey: TranslationKey
    doKey: TranslationKey
    icon: ComponentType<{ className?: string }>
  }
> = {
  New: {
    shortKey: "sceneNewShort",
    titleKey: "sceneNew",
    doKey: "sceneNewDo",
    icon: EyeIcon,
  },
  Ready: {
    shortKey: "sceneReadyShort",
    titleKey: "sceneReady",
    doKey: "sceneReadyDo",
    icon: GaugeIcon,
  },
  Waste: {
    shortKey: "sceneWasteShort",
    titleKey: "sceneWaste",
    doKey: "sceneWasteDo",
    icon: FlameIcon,
  },
  Many: {
    shortKey: "sceneManyShort",
    titleKey: "sceneMany",
    doKey: "sceneManyDo",
    icon: UsersIcon,
  },
  Affinity: {
    shortKey: "sceneAffinityShort",
    titleKey: "sceneAffinity",
    doKey: "sceneAffinityDo",
    icon: Link2Icon,
  },
  Trouble: {
    shortKey: "sceneTroubleShort",
    titleKey: "sceneTrouble",
    doKey: "sceneTroubleDo",
    icon: ShieldOffIcon,
  },
}

export function ScenariosSection({
  draft,
  onApplyPatch,
}: ScenariosSectionProps) {
  const { t } = useI18n()

  return (
    <Card id="settings-scenario">
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5 text-[15px] font-bold">
          <span>{t("secScenario")}</span>
          <InfoIconTip text={t("tipScenario")} />
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SCENARIOS.map((item) => {
            const meta = SCENE_META[item.key]
            const Icon = meta.icon
            const active = item.patch ? matchesPatch(draft, item.patch) : false
            const previewTags: string[] = []
            if (item.patch?.mode) previewTags.push(modeLabel(item.patch.mode, t))
            if (item.patch?.refreshMinutes) {
              previewTags.push(`${item.patch.refreshMinutes}m`)
            }
            if (!item.patch) previewTags.push("role: advisor")

            const tileInner = (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-md border",
                      active
                        ? "border-primary/30 bg-primary/10 text-info"
                        : "bg-surface-subtle text-muted-foreground"
                    )}
                  >
                    <Icon className="size-3.5" />
                  </span>
                  {active && (
                    <Badge variant="info" className="h-4.5 gap-0.5 px-1.5 text-[10px]">
                      <CheckIcon className="size-2.5" />
                      {t("applied")}
                    </Badge>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <span className="truncate text-xs font-semibold text-foreground">
                    {t(meta.shortKey)}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {previewTags.map((tag) => (
                      <Badge
                        key={tag}
                        variant="secondary"
                        className="h-4.5 px-1.5 font-mono text-[10px]"
                      >
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </div>
              </>
            )

            return (
              <HoverCard key={item.key}>
                <HoverCardTrigger
                  render={
                    item.patch ? (
                      <button
                        type="button"
                        disabled={active}
                        onClick={() => {
                          if (!item.patch) return
                          onApplyPatch(item.patch)
                          toast.add({
                            title: t("scenarioFilled"),
                            type: "info",
                            timeout: 3600,
                          })
                        }}
                        className={cn(
                          "flex flex-col gap-2 rounded-xl border bg-popover p-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          active
                            ? "border-primary/50 bg-primary/5"
                            : "cursor-pointer hover:border-input hover:bg-accent/50"
                        )}
                      >
                        {tileInner}
                      </button>
                    ) : (
                      <div
                        tabIndex={0}
                        className="flex cursor-default flex-col gap-2 rounded-xl border border-dashed bg-popover p-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {tileInner}
                      </div>
                    )
                  }
                />
                <HoverCardContent align="start" className="flex flex-col gap-1.5">
                  <div className="font-semibold text-foreground">
                    {t(meta.titleKey)}
                  </div>
                  <p className="leading-relaxed text-muted-foreground">
                    {item.patch ? t(meta.doKey) : t("tipRole")}
                  </p>
                  {item.patch && (
                    <div className="border-t pt-1.5 text-[11px] font-medium text-info">
                      {active ? t("noChanges") : t("tipScenario")}
                    </div>
                  )}
                </HoverCardContent>
              </HoverCard>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
