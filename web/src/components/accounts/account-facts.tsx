import { useState } from "react"
import { CheckIcon, ChevronDownIcon, CopyIcon } from "lucide-react"
import { cn } from "cn"
import { InfoIconTip } from "@/components/common/signal-tag"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { toast } from "@/components/ui/toast"
import { useI18n } from "@/i18n"
import { confidenceText, fmtAgo, fmtNext, sourceText } from "@/lib/format"
import type { AccountRow } from "@/lib/types"

export function AccountFacts({ account }: { account: AccountRow }) {
  const { lang, t } = useI18n()
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const nextRefresh = fmtNext(account.next, t, lang)

  const handleCopyKey = () => {
    navigator.clipboard?.writeText(account.key).then(() => {
      setCopied(true)
      toast.add({ title: t("copiedKey"), type: "success", timeout: 2200 })
      window.setTimeout(() => setCopied(false), 1800)
    })
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger
        render={
          <button
            type="button"
            className="flex items-center gap-1.5 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:underline focus-visible:outline-none"
          />
        }
      >
        <span>{t("moreInfo")}</span>
        <ChevronDownIcon
          className={cn("size-3.5 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-2">
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1 rounded-lg border bg-popover px-3 py-2">
            <span className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
              {t("colPriority")}
              <InfoIconTip text={t("tipPriority")} />
            </span>
            <span className="font-mono text-xs font-semibold text-foreground">
              {account.priority != null ? account.priority : "—"}
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-lg border bg-popover px-3 py-2">
            <span className="text-[10.5px] text-muted-foreground">
              {t("factSelected")}
            </span>
            <span className="font-mono text-xs font-semibold text-foreground">
              {account.selected != null
                ? t("selectedCount", { n: account.selected })
                : "—"}
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-lg border bg-popover px-3 py-2">
            <span className="text-[10.5px] text-muted-foreground">
              {t("factUpdated")}
            </span>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-foreground">
              <span>{fmtAgo(account.updated, t, lang)}</span>
              {account.source && (
                <Badge variant="secondary" className="h-4.5 px-1.5 text-[10px]">
                  {sourceText(account.source, t)}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1 rounded-lg border bg-popover px-3 py-2">
            <span className="text-[10.5px] text-muted-foreground">
              {t("factNextRefresh")}
            </span>
            <span title={nextRefresh.title} className="text-xs text-foreground">
              {nextRefresh.text}
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-lg border bg-popover px-3 py-2">
            <span className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
              {t("factConfidence")}
              <InfoIconTip text={t("tipConfidence")} />
            </span>
            <span className="text-xs font-medium text-foreground">
              {confidenceText(account.confidence, t)}
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-lg border bg-popover px-3 py-2">
            <span className="text-[10.5px] text-muted-foreground">
              {t("factKey")}
            </span>
            <div className="flex items-center gap-1">
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">
                {account.key}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={handleCopyKey}
                aria-label={copied ? t("tagCopied") : t("tagCopy")}
                title={copied ? t("tagCopied") : t("tagCopy")}
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
              </Button>
            </div>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
