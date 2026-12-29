import { useMemo, useState } from "react"
import { SettingsContextNotices } from "@/components/common/runtime-notices"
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
  dirty: boolean
  saving: boolean
  clearing: boolean
  onUpdateDraft: (patch: Partial<PaceConfig>) => void
  onDiscard: () => void
  onSave: () => void
  onClearHistory: () => void
}

export function SettingsPage({
  state,
  draft,
  dirty,
  saving,
  clearing,
  onUpdateDraft,
  onDiscard,
  onSave,
  onClearHistory,
}: SettingsPageProps) {
  const { t } = useI18n()
  const [advancedOpen, setAdvancedOpen] = useState(false)

  const errors = useMemo(() => validateDraft(draft, t), [draft, t])
  const errorKeys = Object.keys(errors)
  const invalid = errorKeys.length > 0
  const hasAdvancedError = errorKeys.some((k) => k !== "threshold")
  const effectiveAdvancedOpen = advancedOpen || hasAdvancedError

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <SettingsContextNotices state={state} />

      <div className="flex flex-col gap-3.5">
        <ModeSection
          mode={draft.mode}
          onModeChange={(mode) => onUpdateDraft({ mode })}
        />

        <QuotaSection
          draft={draft}
          thresholdError={errors.threshold}
          onUpdateDraft={onUpdateDraft}
          onOpenAdvanced={() => setAdvancedOpen(true)}
        />

        <AdvancedSection
          open={effectiveAdvancedOpen}
          draft={draft}
          errors={errors}
          clearing={clearing}
          saving={saving}
          onOpenChange={setAdvancedOpen}
          onUpdateDraft={onUpdateDraft}
          onClearHistory={onClearHistory}
        />

        <ScenariosSection draft={draft} onApplyPatch={onUpdateDraft} />

        <SaveBar
          dirty={dirty}
          invalid={invalid}
          saving={saving}
          clearing={clearing}
          onDiscard={onDiscard}
          onSave={onSave}
        />
      </div>
    </div>
  )
}
