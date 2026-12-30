import { useMemo } from "react"
import { useI18n } from "@/i18n"
import { validateDraft } from "@/lib/runtime"
import type { PaceConfig, PaceState } from "@/lib/types"
import { AdvancedSection } from "./advanced-section"
import { ModeSection } from "./mode-section"
import { QuotaSection } from "./quota-section"
import { SaveBar } from "./save-bar"
import { ScenariosSection } from "./scenarios-section"

interface SettingsPageProps {
  state: PaceState
  draft: PaceConfig
  savedConfig: PaceConfig
  dirty: boolean
  saving: boolean
  clearing: boolean
  advancedOpen: boolean
  onAdvancedOpenChange: (open: boolean) => void
  onUpdateDraft: (patch: Partial<PaceConfig>) => void
  onDiscard: () => void
  onSave: () => void
  onClearHistory: () => void
}

export function SettingsPage({
  state,
  draft,
  savedConfig,
  dirty,
  saving,
  clearing,
  advancedOpen,
  onAdvancedOpenChange,
  onUpdateDraft,
  onDiscard,
  onSave,
  onClearHistory,
}: SettingsPageProps) {
  const { t } = useI18n()

  const errors = useMemo(() => validateDraft(draft, t), [draft, t])
  const errorKeys = Object.keys(errors)
  const invalid = errorKeys.length > 0
  const hasAdvancedError = errorKeys.some((k) => k !== "threshold")
  const effectiveAdvancedOpen = advancedOpen || hasAdvancedError

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ModeSection
        state={state}
        mode={draft.mode}
        onModeChange={(mode) => onUpdateDraft({ mode })}
      />

      <ScenariosSection draft={draft} onApplyPatch={onUpdateDraft} />

      <QuotaSection
        draft={draft}
        thresholdError={errors.threshold}
        onUpdateDraft={onUpdateDraft}
        onOpenAdvanced={() => {
          onAdvancedOpenChange(true)
          requestAnimationFrame(() => {
            document.getElementById("cfg-refreshMinutes")?.focus()
          })
        }}
      />

      <AdvancedSection
        open={effectiveAdvancedOpen}
        draft={draft}
        errors={errors}
        clearing={clearing}
        saving={saving}
        onOpenChange={onAdvancedOpenChange}
        onUpdateDraft={onUpdateDraft}
        onClearHistory={onClearHistory}
      />

      <SaveBar
        draft={draft}
        savedConfig={savedConfig}
        dirty={dirty}
        invalid={invalid}
        saving={saving}
        clearing={clearing}
        onDiscard={onDiscard}
        onSave={onSave}
      />
    </div>
  )
}
