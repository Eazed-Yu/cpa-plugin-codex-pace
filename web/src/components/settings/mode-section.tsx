import type { ComponentType } from "react"
import { EyeIcon, GaugeIcon, ShieldIcon } from "lucide-react"
import { cn } from "cn"
import { HelpTip } from "@/components/common/help-tip"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { useI18n, type TranslationKey } from "@/i18n"
import type { WorkingMode } from "@/lib/types"

interface ModeSectionProps {
  mode: WorkingMode
  onModeChange: (mode: WorkingMode) => void
}

const MODE_OPTIONS: ReadonlyArray<{
  value: WorkingMode
  icon: ComponentType
  nameKey: TranslationKey
  descKey: TranslationKey
  tipKey: TranslationKey
}> = [
  {
    value: "observe",
    icon: EyeIcon,
    nameKey: "modeObserve",
    descKey: "modeObserveDesc",
    tipKey: "tipObserve",
  },
  {
    value: "pace",
    icon: GaugeIcon,
    nameKey: "modePace",
    descKey: "modePaceDesc",
    tipKey: "tipPace",
  },
  {
    value: "native",
    icon: ShieldIcon,
    nameKey: "modeNative",
    descKey: "modeNativeDesc",
    tipKey: "tipNative",
  },
]

export function ModeSection({ mode, onModeChange }: ModeSectionProps) {
  const { t } = useI18n()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-bold">{t("secMode")}</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldSet>
          <FieldLegend className="sr-only">{t("secMode")}</FieldLegend>
          <RadioGroup
            value={mode}
            onValueChange={(value) => {
              if (value === "observe" || value === "pace" || value === "native") {
                onModeChange(value)
              }
            }}
            className="grid grid-cols-1 gap-2.5 md:grid-cols-3"
          >
            {MODE_OPTIONS.map((opt) => {
              const Icon = opt.icon
              const selected = mode === opt.value
              const id = `cfg-mode-${opt.value}`
              return (
                <div
                  key={opt.value}
                  className={cn(
                    "relative flex items-start gap-2 rounded-xl border bg-popover p-3 transition-colors",
                    selected
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "hover:border-input"
                  )}
                >
                  <FieldLabel
                    htmlFor={id}
                    className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 border-0 bg-transparent p-0 font-normal"
                  >
                    <Field orientation="horizontal" className="items-start gap-2.5 p-0">
                      <RadioGroupItem id={id} value={opt.value} className="mt-0.5" />
                      <span
                        className={cn(
                          "mt-0.5 hidden size-6 shrink-0 place-items-center rounded-md border sm:grid [&_svg]:size-3.5",
                          selected
                            ? "border-primary/30 bg-card text-info"
                            : "bg-surface-subtle text-muted-foreground"
                        )}
                        aria-hidden="true"
                      >
                        <Icon />
                      </span>
                      <FieldContent className="gap-0.5">
                        <FieldTitle className="text-xs font-semibold text-foreground">
                          {t(opt.nameKey)}
                        </FieldTitle>
                        <FieldDescription className="text-[11.5px] leading-relaxed">
                          {t(opt.descKey)}
                        </FieldDescription>
                      </FieldContent>
                    </Field>
                  </FieldLabel>
                  <HelpTip text={t(opt.tipKey)} className="mt-0.5" />
                </div>
              )
            })}
          </RadioGroup>
        </FieldSet>
      </CardContent>
    </Card>
  )
}
