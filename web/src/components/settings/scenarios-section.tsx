import { HelpTip } from "@/components/common/help-tip"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "@/components/ui/toast"
import { useI18n, type TranslationKey } from "@/i18n"
import { SCENARIOS, type ScenarioId } from "@/lib/constants"
import { matchesPatch } from "@/lib/runtime"
import type { PaceConfig } from "@/lib/types"

interface ScenariosSectionProps {
  draft: PaceConfig
  onApplyPatch: (patch: Partial<PaceConfig>) => void
}

const SCENE_TITLE_KEYS: Record<ScenarioId, TranslationKey> = {
  New: "sceneNew",
  Ready: "sceneReady",
  Waste: "sceneWaste",
  Many: "sceneMany",
  Affinity: "sceneAffinity",
  Trouble: "sceneTrouble",
}

const SCENE_DO_KEYS: Record<ScenarioId, TranslationKey> = {
  New: "sceneNewDo",
  Ready: "sceneReadyDo",
  Waste: "sceneWasteDo",
  Many: "sceneManyDo",
  Affinity: "sceneAffinityDo",
  Trouble: "sceneTroubleDo",
}

export function ScenariosSection({
  draft,
  onApplyPatch,
}: ScenariosSectionProps) {
  const { t } = useI18n()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-bold">
          <span>{t("secScenario")}</span>
          <HelpTip text={t("tipScenario")} />
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {SCENARIOS.map((item) => {
            const active = item.patch ? matchesPatch(draft, item.patch) : false
            return (
              <li
                key={item.key}
                className="flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <strong className="block text-[13px] font-semibold text-foreground">
                    {t(SCENE_TITLE_KEYS[item.key])}
                  </strong>
                  <span className="block text-xs text-muted-foreground">
                    {t(SCENE_DO_KEYS[item.key])}
                  </span>
                </div>
                {item.patch ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={active}
                    onClick={() => {
                      if (!item.patch) return
                      onApplyPatch(item.patch)
                      toast.add({
                        title: t("scenarioFilled"),
                        type: "info",
                        timeout: 4200,
                      })
                    }}
                  >
                    {active ? t("applied") : t("apply")}
                  </Button>
                ) : (
                  <HelpTip text={t("tipRole")} />
                )}
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
