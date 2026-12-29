import type { ComponentType } from "react"
import { EyeIcon, GaugeIcon, ShieldAlertIcon, ShieldIcon } from "lucide-react"
import { cn } from "cn"
import { InfoIconTip, SignalTag } from "@/components/common/signal-tag"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
import { runtimeSummary } from "@/lib/runtime"
import type { PaceState, WorkingMode } from "@/lib/types"

interface ModeSectionProps {
  state: PaceState
  mode: WorkingMode
  onModeChange: (mode: WorkingMode) => void
}

const MODE_OPTIONS: ReadonlyArray<{
  value: WorkingMode
  icon: ComponentType<{ className?: string }>
  tone: "info" | "success" | "neutral"
  nameKey: TranslationKey
  descKey: TranslationKey
  tipKey: TranslationKey
}> = [
  {
    value: "observe",
    icon: EyeIcon,
    tone: "info",
    nameKey: "modeObserve",
    descKey: "modeObserveDesc",
    tipKey: "tipObserve",
  },
  {
    value: "pace",
    icon: GaugeIcon,
    tone: "success",
    nameKey: "modePace",
    descKey: "modePaceDesc",
    tipKey: "tipPace",
  },
  {
    value: "native",
    icon: ShieldIcon,
    tone: "neutral",
    nameKey: "modeNative",
    descKey: "modeNativeDesc",
    tipKey: "tipNative",
  },
]

export function ModeSection({ state, mode, onModeChange }: ModeSectionProps) {
  const { t } = useI18n()
  const rt = runtimeSummary(state, t)
  const roleWarning = rt.alert && state.storage !== "error" && state.rosterFresh

  return (
    <Card id="settings-mode">
      <CardHeader>
        <CardTitle className="text-[15px] font-bold">{t("secMode")}</CardTitle>
        {roleWarning && (
          <CardAction>
            <SignalTag
              label={t("tagRoleMismatch")}
              tone="warning"
              icon={ShieldAlertIcon}
              hoverTitle={rt.label}
              hoverDescription={rt.desc}
            />
          </CardAction>
        )}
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
              const iconSelectedCls =
                opt.tone === "success"
                  ? "border-success/30 bg-success/10 text-success"
                  : opt.tone === "info"
                    ? "border-info/30 bg-info/10 text-info"
                    : "border-primary/30 bg-primary/10 text-primary"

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
                      <RadioGroupItem id={id} value={opt.value} className="mt-1" />
                      <span
                        className={cn(
                          "mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg border",
                          selected
                            ? iconSelectedCls
                            : "bg-surface-subtle text-muted-foreground"
                        )}
                        aria-hidden="true"
                      >
                        <Icon className="size-3.5" />
                      </span>
                      <FieldContent className="gap-0.5">
                        <FieldTitle className="text-[13px] font-semibold text-foreground">
                          {t(opt.nameKey)}
                        </FieldTitle>
                        <FieldDescription className="text-[11.5px] leading-snug">
                          {t(opt.descKey)}
                        </FieldDescription>
                      </FieldContent>
                    </Field>
                  </FieldLabel>
                  <InfoIconTip text={t(opt.tipKey)} className="mt-0.5" />
                </div>
              )
            })}
          </RadioGroup>
        </FieldSet>
      </CardContent>
    </Card>
  )
}
