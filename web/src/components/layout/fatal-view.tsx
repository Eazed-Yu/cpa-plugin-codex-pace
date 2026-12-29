import { useState, type ComponentType, type FormEvent } from "react"
import {
  AlertTriangleIcon,
  ClockIcon,
  InfoIcon,
  LockIcon,
  RefreshCwIcon,
} from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { useI18n, type TranslationKey } from "@/i18n"
import { getErrorKind } from "@/lib/api"
import type { ApiError, ApiErrorKind } from "@/lib/types"

interface FatalViewProps {
  error: ApiError
  onRetry: () => void
  onConnectWithKey: (key: string) => void
}

const FATAL_META: Record<
  ApiErrorKind,
  { title: TranslationKey; desc: TranslationKey; icon: ComponentType }
> = {
  auth_missing: {
    title: "fatalAuthMissingTitle",
    desc: "fatalAuthMissingDesc",
    icon: LockIcon,
  },
  auth_invalid: {
    title: "fatalAuthInvalidTitle",
    desc: "fatalAuthInvalidDesc",
    icon: LockIcon,
  },
  forbidden: {
    title: "fatalForbiddenTitle",
    desc: "fatalForbiddenDesc",
    icon: LockIcon,
  },
  not_found: {
    title: "fatalNotFoundTitle",
    desc: "fatalNotFoundDesc",
    icon: InfoIcon,
  },
  network: {
    title: "fatalNetworkTitle",
    desc: "fatalNetworkDesc",
    icon: InfoIcon,
  },
  timeout: {
    title: "fatalTimeoutTitle",
    desc: "fatalTimeoutDesc",
    icon: ClockIcon,
  },
  bad_response: {
    title: "fatalBadResponseTitle",
    desc: "fatalBadResponseDesc",
    icon: AlertTriangleIcon,
  },
  server: {
    title: "fatalGenericTitle",
    desc: "fatalGenericDesc",
    icon: AlertTriangleIcon,
  },
}

export function FatalView({ error, onRetry, onConnectWithKey }: FatalViewProps) {
  const { t } = useI18n()
  const [keyInput, setKeyInput] = useState("")

  const kind = getErrorKind(error)
  const meta = FATAL_META[kind]
  const Icon = meta.icon
  const detail = error.detail || (error.status ? `HTTP ${error.status}` : "")
  const needsTempAuth = kind === "auth_missing" || kind === "auth_invalid"
  const showAuthNote = needsTempAuth || kind === "forbidden"

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = keyInput.trim()
    setKeyInput("")
    if (trimmed) onConnectWithKey(trimmed)
  }

  return (
    <div className="flex min-h-[52vh] items-center justify-center py-5">
      <Card role="alert" className="w-full max-w-lg">
        <CardHeader className="gap-3">
          <div
            className={cn(
              "grid size-10 place-items-center rounded-xl border",
              needsTempAuth
                ? "border-info/25 bg-info/10 text-info"
                : "border-border bg-surface-subtle text-muted-foreground"
            )}
          >
            <Icon />
          </div>
          <div className="flex flex-col gap-1.5">
            <CardTitle className="text-lg font-semibold">{t(meta.title)}</CardTitle>
            <CardDescription className="leading-relaxed">
              {t(meta.desc)}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {detail && (
            <div className="rounded-lg border bg-surface-subtle px-3 py-2 font-mono text-xs break-words text-muted-foreground">
              {detail}
            </div>
          )}

          {needsTempAuth ? (
            <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
              <Field className="min-w-0 flex-1">
                <FieldLabel htmlFor="temp-mgmt-key" className="sr-only">
                  {t("tempAuthPlaceholder")}
                </FieldLabel>
                <Input
                  id="temp-mgmt-key"
                  type="password"
                  required
                  autoComplete="off"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder={t("tempAuthPlaceholder")}
                />
              </Field>
              <Button type="submit">{t("tempAuthConnect")}</Button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <Button type="button" onClick={onRetry}>
                <RefreshCwIcon data-icon="inline-start" />
                {t("retry")}
              </Button>
            </div>
          )}
        </CardContent>

        {showAuthNote && (
          <>
            <Separator />
            <CardFooter className="bg-transparent py-3">
              <p className="text-xs text-muted-foreground">{t("fatalAuthNote")}</p>
            </CardFooter>
          </>
        )}
      </Card>
    </div>
  )
}
