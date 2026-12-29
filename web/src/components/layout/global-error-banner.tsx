import { AlertTriangleIcon, RefreshCwIcon } from "lucide-react"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/i18n"
import { getErrorKind } from "@/lib/api"
import { describeError } from "@/lib/format"
import type { ApiError } from "@/lib/types"

interface GlobalErrorBannerProps {
  error: ApiError
  onRetry: () => void
}

export function GlobalErrorBanner({ error, onRetry }: GlobalErrorBannerProps) {
  const { t } = useI18n()
  const kind = getErrorKind(error)
  const isAuth =
    kind === "auth_missing" || kind === "auth_invalid" || kind === "forbidden"
  const detail = error.detail || (error.status ? `HTTP ${error.status}` : "")

  return (
    <Alert variant={isAuth ? "destructive" : "warning"} className="mb-4">
      <AlertTriangleIcon />
      <AlertTitle>{t("globalErrorTitle")}</AlertTitle>
      <AlertDescription>
        {t("globalErrorStale")} {describeError(error, t)}
        {detail && <span className="ml-1 opacity-75">({detail})</span>}
      </AlertDescription>
      <AlertAction>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RefreshCwIcon data-icon="inline-start" />
          {t("retry")}
        </Button>
      </AlertAction>
    </Alert>
  )
}
