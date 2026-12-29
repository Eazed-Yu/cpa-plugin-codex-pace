import { useState } from "react"
import { InfoIconTip } from "@/components/common/signal-tag"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { useI18n, type TranslationKey } from "@/i18n"
import type { FieldUnit, NumericConfigKey, NumericFieldDef } from "@/lib/types"

const UNIT_KEYS: Record<FieldUnit, TranslationKey> = {
  minutes: "unitMinutes",
  seconds: "unitSeconds",
  accounts: "unitAccounts",
  percent: "unitPercent",
  hours: "unitHours",
  days: "unitDays",
  records: "unitRecords",
}

export const FIELD_LABEL_KEYS: Record<NumericConfigKey, TranslationKey> = {
  refreshMinutes: "fieldRefreshMinutes",
  idleMinutes: "fieldIdleMinutes",
  ttlMinutes: "fieldTtlMinutes",
  resetDelaySeconds: "fieldResetDelaySeconds",
  concurrency: "fieldConcurrency",
  activeMinutes: "fieldActiveMinutes",
  threshold: "fieldThreshold",
  minimumHours: "fieldMinimumHours",
  tiePercent: "fieldTiePercent",
  retentionDays: "fieldRetentionDays",
  samplePercent: "fieldSamplePercent",
  maxRecords: "fieldMaxRecords",
}

const FIELD_HELP_KEYS: Record<NumericConfigKey, TranslationKey> = {
  refreshMinutes: "helpRefreshMinutes",
  idleMinutes: "helpIdleMinutes",
  ttlMinutes: "helpTtlMinutes",
  resetDelaySeconds: "helpResetDelaySeconds",
  concurrency: "helpConcurrency",
  activeMinutes: "helpActiveMinutes",
  threshold: "helpThreshold",
  minimumHours: "helpMinimumHours",
  tiePercent: "helpTiePercent",
  retentionDays: "helpRetentionDays",
  samplePercent: "helpSamplePercent",
  maxRecords: "helpMaxRecords",
}

interface NumericInputProps {
  def: NumericFieldDef
  value: number
  disabled?: boolean
  invalid?: boolean
  ariaLabel?: string
  ariaDescribedBy?: string
  className?: string
  onChange: (value: number) => void
}

export function NumericInput({
  def,
  value,
  disabled,
  invalid,
  ariaLabel,
  ariaDescribedBy,
  className,
  onChange,
}: NumericInputProps) {
  const { t } = useI18n()
  const [focused, setFocused] = useState(false)
  const [localText, setLocalText] = useState("")

  const displayValue = focused
    ? localText
    : Number.isFinite(value)
      ? String(value)
      : ""

  return (
    <InputGroup data-disabled={disabled ? "true" : undefined} className={className}>
      <InputGroupInput
        id={`cfg-${def.key}`}
        type="number"
        inputMode="decimal"
        min={def.min}
        max={def.max}
        step={def.kind === "int" ? "1" : "any"}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-label={ariaLabel ?? t(FIELD_LABEL_KEYS[def.key])}
        aria-describedby={ariaDescribedBy ?? `err-${def.key}`}
        value={displayValue}
        onFocus={() => {
          setFocused(true)
          setLocalText(Number.isFinite(value) ? String(value) : "")
        }}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const raw = e.target.value
          setLocalText(raw)
          onChange(raw.trim() === "" ? Number.NaN : Number(raw))
        }}
        className="tabular-nums"
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText className="text-xs">{t(UNIT_KEYS[def.unit])}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  )
}

interface NumericFieldProps {
  def: NumericFieldDef
  value: number
  error?: string
  onChange: (value: number) => void
}

export function NumericField({ def, value, error, onChange }: NumericFieldProps) {
  const { t } = useI18n()
  const label = t(FIELD_LABEL_KEYS[def.key])
  const help = t(FIELD_HELP_KEYS[def.key])

  return (
    <Field data-invalid={error ? "true" : undefined}>
      <div className="flex items-center gap-1">
        <FieldLabel htmlFor={`cfg-${def.key}`} className="text-xs font-medium">
          {label}
        </FieldLabel>
        <InfoIconTip text={help} />
      </div>
      <NumericInput
        def={def}
        value={value}
        invalid={Boolean(error)}
        onChange={onChange}
      />
      {error && (
        <FieldError id={`err-${def.key}`} className="text-xs">
          {error}
        </FieldError>
      )}
    </Field>
  )
}
