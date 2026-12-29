import { HelpTip } from "@/components/common/help-tip"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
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
}> = [
  { value: "eco", labelKey: "freqEco" },
  { value: "balanced", labelKey: "freqBalanced" },
  { value: "fast", labelKey: "freqFast" },
  { value: "custom", labelKey: "freqCustom" },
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
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-bold">{t("secQuota")}</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldGroup className="gap-4">
          <Field
            orientation="responsive"
            className="items-start justify-between gap-3 sm:items-center"
          >
            <div className="flex items-center gap-1.5">
              <FieldTitle id="freq-label" className="text-[13.5px] font-semibold">
                {t("frequency")}
              </FieldTitle>
              <HelpTip text={t("tipFrequency")} />
            </div>
            <ToggleGroup
              aria-labelledby="freq-label"
              variant="outline"
              spacing={0}
              value={[frequency]}
              onValueChange={(values) => {
                const next = values[0] as FrequencyPreset | undefined
                if (!next) return
                if (next === "custom") {
                  onOpenAdvanced()
                } else {
                  onUpdateDraft(FREQUENCIES[next])
                }
              }}
              className="w-full sm:w-auto"
            >
              {FREQ_ITEMS.map((item) => (
                <ToggleGroupItem
                  key={item.value}
                  value={item.value}
                  size="sm"
                  className="flex-1 text-xs sm:flex-none sm:px-3"
                >
                  {t(item.labelKey)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>

          <Separator />

          <div className="flex flex-col gap-2">
            <Field
              orientation="responsive"
              data-invalid={thresholdError ? "true" : undefined}
              className="items-start justify-between gap-3 sm:items-center"
            >
              <FieldContent>
                <FieldLabel
                  htmlFor="cfg-protect"
                  className="text-[13.5px] font-semibold"
                >
                  {t("fieldProtect")}
                </FieldLabel>
                <FieldDescription id="help-protect" className="text-xs">
                  {t("helpProtect")}
                </FieldDescription>
              </FieldContent>

              <div className="flex items-center gap-4">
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
                  aria-describedby="help-protect"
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
            <FieldContent>
              <FieldLabel
                htmlFor="cfg-startupRefresh"
                className="text-[13.5px] font-semibold"
              >
                {t("fieldStartupRefresh")}
              </FieldLabel>
              <FieldDescription id="help-startupRefresh" className="text-xs">
                {t("helpStartupRefresh")}
              </FieldDescription>
            </FieldContent>
            <Switch
              id="cfg-startupRefresh"
              checked={draft.startupRefresh}
              aria-describedby="help-startupRefresh"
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
