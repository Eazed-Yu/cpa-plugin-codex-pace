import { InfoIconTip } from "@/components/common/signal-tag"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useI18n, type TranslationKey } from "@/i18n"
import { FIELD_BY_KEY, FREQUENCIES } from "@/lib/constants"
import { currentFrequency } from "@/lib/runtime"
import type { FrequencyPreset, PaceConfig } from "@/lib/types"
import { NumericInput } from "./numeric-field"

interface QuotaSectionProps {
  draft: PaceConfig
  thresholdError?: string
  onUpdateDraft: (patch: Partial<PaceConfig>) => void
  onOpenAdvanced: () => void
}

const FREQ_ITEMS: ReadonlyArray<{
  value: FrequencyPreset
  labelKey: TranslationKey
  badge?: string
}> = [
  { value: "eco", labelKey: "freqEcoShort", badge: "60m" },
  { value: "balanced", labelKey: "freqBalancedShort", badge: "30m" },
  { value: "fast", labelKey: "freqFastShort", badge: "10m" },
  { value: "custom", labelKey: "freqCustomShort" },
]

export function QuotaSection({
  draft,
  thresholdError,
  onUpdateDraft,
  onOpenAdvanced,
}: QuotaSectionProps) {
  const { t } = useI18n()
  const frequency = currentFrequency(draft)

  return (
    <Card id="settings-quota">
      <CardHeader>
        <CardTitle className="text-[15px] font-bold">{t("secQuota")}</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldGroup className="gap-4">
          <Field
            orientation="responsive"
            className="items-start justify-between gap-3 sm:items-center"
          >
            <div className="flex items-center gap-1.5">
              <FieldTitle id="freq-label" className="text-[13px] font-semibold">
                {t("frequency")}
              </FieldTitle>
              <InfoIconTip text={t("tipFrequency")} />
            </div>

            <ToggleGroup
              aria-labelledby="freq-label"
              variant="outline"
              spacing={0}
              value={[frequency]}
              onValueChange={(values) => {
                const next = values[0] as FrequencyPreset | undefined
                if (next === "custom" || (!next && frequency === "custom")) {
                  onOpenAdvanced()
                } else if (next) {
                  onUpdateDraft(FREQUENCIES[next])
                }
              }}
              className="w-full sm:w-auto"
            >
              {FREQ_ITEMS.map((item) => {
                const detail =
                  item.value !== "custom"
                    ? t("freqDetail", {
                        refresh: FREQUENCIES[item.value].refreshMinutes,
                        idle: FREQUENCIES[item.value].idleMinutes,
                        ttl: FREQUENCIES[item.value].ttlMinutes,
                      })
                    : t("advanced")

                return (
                  <Tooltip key={item.value}>
                    <TooltipTrigger
                      render={
                        <ToggleGroupItem
                          value={item.value}
                          size="sm"
                          className="flex-1 gap-1.5 text-xs sm:flex-none sm:px-3"
                        >
                          <span>{t(item.labelKey)}</span>
                          {item.badge && (
                            <span className="font-mono text-[10.5px] opacity-65">
                              {item.badge}
                            </span>
                          )}
                        </ToggleGroupItem>
                      }
                    />
                    <TooltipContent>{detail}</TooltipContent>
                  </Tooltip>
                )
              })}
            </ToggleGroup>
          </Field>

          <Separator />

          <div className="flex flex-col gap-2">
            <Field
              orientation="responsive"
              data-invalid={thresholdError ? "true" : undefined}
              className="items-start justify-between gap-3 sm:items-center"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <FieldLabel
                  htmlFor="cfg-protect"
                  className="text-[13px] font-semibold"
                >
                  {t("fieldProtect")}
                </FieldLabel>
                <InfoIconTip text={t("helpProtect")} />
                {draft.protect && Number.isFinite(draft.threshold) && (
                  <Badge variant="warning" className="h-5 px-1.5 text-[10.5px]">
                    {t("protectThresholdChip", { pct: draft.threshold })}
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-3.5">
                <div
                  data-disabled={!draft.protect ? "true" : undefined}
                  className="flex items-center gap-2 text-xs text-muted-foreground data-[disabled=true]:opacity-50"
                >
                  <span className="whitespace-nowrap">{t("fieldThreshold")}</span>
                  <NumericInput
                    def={FIELD_BY_KEY.threshold}
                    value={draft.threshold}
                    disabled={!draft.protect}
                    invalid={Boolean(thresholdError)}
                    className="w-24"
                    onChange={(v) => onUpdateDraft({ threshold: v })}
                  />
                </div>
                <Switch
                  id="cfg-protect"
                  checked={draft.protect}
                  onCheckedChange={(checked) => onUpdateDraft({ protect: checked })}
                />
              </div>
            </Field>
            {thresholdError && (
              <FieldError id="err-threshold" className="text-xs">
                {thresholdError}
              </FieldError>
            )}
          </div>

          <Separator />

          <Field
            orientation="horizontal"
            className="items-center justify-between gap-3"
          >
            <div className="flex items-center gap-1.5">
              <FieldLabel
                htmlFor="cfg-startupRefresh"
                className="text-[13px] font-semibold"
              >
                {t("fieldStartupRefresh")}
              </FieldLabel>
              <InfoIconTip text={t("helpStartupRefresh")} />
              {draft.startupRefresh && (
                <Badge variant="info" className="h-5 px-1.5 text-[10.5px]">
                  {t("startupRefreshChip")}
                </Badge>
              )}
            </div>
            <Switch
              id="cfg-startupRefresh"
              checked={draft.startupRefresh}
              onCheckedChange={(checked) =>
                onUpdateDraft({ startupRefresh: checked })
              }
            />
          </Field>
        </FieldGroup>
      </CardContent>
    </Card>
  )
}
