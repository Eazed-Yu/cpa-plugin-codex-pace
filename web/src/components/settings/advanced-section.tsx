import { ChevronDownIcon, Trash2Icon } from "lucide-react"
import { cn } from "cn"
import { InfoIconTip } from "@/components/common/signal-tag"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { useI18n, type TranslationKey } from "@/i18n"
import { NUMERIC_FIELD_DEFS } from "@/lib/constants"
import type { FieldGroupId, NumericConfigKey, PaceConfig } from "@/lib/types"
import { NumericField } from "./numeric-field"

interface AdvancedSectionProps {
  open: boolean
  draft: PaceConfig
  errors: Partial<Record<NumericConfigKey, string>>
  clearing: boolean
  saving: boolean
  onOpenChange: (open: boolean) => void
  onUpdateDraft: (patch: Partial<PaceConfig>) => void
  onClearHistory: () => void
}

const GROUPS: ReadonlyArray<{ id: FieldGroupId; titleKey: TranslationKey }> = [
  { id: "refresh", titleKey: "secRefresh" },
  { id: "schedule", titleKey: "secSchedule" },
  { id: "records", titleKey: "secRecord" },
]

export function AdvancedSection({
  open,
  draft,
  errors,
  clearing,
  saving,
  onOpenChange,
  onUpdateDraft,
  onClearHistory,
}: AdvancedSectionProps) {
  const { t } = useI18n()

  return (
    <Card id="settings-advanced" className="gap-0">
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <CollapsibleTrigger
          render={
            <button
              type="button"
              className="flex w-full items-center justify-between px-4 py-0.5 text-left focus-visible:outline-none"
            />
          }
        >
          <span className="font-heading text-[15px] font-bold text-foreground">
            {t("advanced")}
          </span>
          <ChevronDownIcon
            className={cn(
              "size-4 text-muted-foreground transition-transform",
              open && "rotate-180"
            )}
            aria-hidden="true"
          />
        </CollapsibleTrigger>

        <CollapsibleContent>
          <CardContent className="flex flex-col gap-5 pt-4">
            {GROUPS.map((group) => {
              const fields = NUMERIC_FIELD_DEFS.filter(
                (f) => f.group === group.id && f.key !== "threshold"
              )
              return (
                <FieldSet key={group.id}>
                  <FieldLegend
                    variant="label"
                    className="text-xs font-semibold text-muted-foreground"
                  >
                    {t(group.titleKey)}
                  </FieldLegend>
                  <FieldGroup className="grid grid-cols-1 gap-x-5 gap-y-3.5 md:grid-cols-3">
                    {fields.map((def) => (
                      <NumericField
                        key={def.key}
                        def={def}
                        value={draft[def.key]}
                        error={errors[def.key]}
                        onChange={(v) => onUpdateDraft({ [def.key]: v })}
                      />
                    ))}
                  </FieldGroup>
                </FieldSet>
              )
            })}

            <Separator />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <strong className="text-[13px] font-semibold">
                  {t("clearTitle")}
                </strong>
                <InfoIconTip text={t("clearText")} />
              </div>

              <AlertDialog>
                <AlertDialogTrigger
                  render={
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={clearing || saving}
                    />
                  }
                >
                  {clearing ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <Trash2Icon data-icon="inline-start" />
                  )}
                  {t("clearButton")}
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogMedia className="bg-destructive/10 text-destructive">
                      <Trash2Icon />
                    </AlertDialogMedia>
                    <AlertDialogTitle>{t("clearConfirmTitle")}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {t("clearConfirmMessage")}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("confirmCancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={onClearHistory}
                    >
                      {t("clearConfirmAction")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}
