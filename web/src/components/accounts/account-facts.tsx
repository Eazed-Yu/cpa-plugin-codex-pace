import { useState } from "react"
import { ChevronDownIcon } from "lucide-react"
import { cn } from "cn"
import { HelpTip } from "@/components/common/help-tip"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { useI18n } from "@/i18n"
import { confidenceText, fmtAgo, fmtNext, sourceText } from "@/lib/format"
import type { AccountRow } from "@/lib/types"

export function AccountFacts({ account }: { account: AccountRow }) {
  const { lang, t } = useI18n()
  const [open, setOpen] = useState(false)
  const nextRefresh = fmtNext(account.next, t, lang)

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
        <dl className="grid grid-cols-1 gap-x-4 border-t sm:grid-cols-2">
          <div className="flex flex-col gap-0.5 border-b py-2">
            <dt className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span>{t("colPriority")}</span>
              <HelpTip text={t("tipPriority")} />
            </dt>
            <dd className="text-xs font-medium text-foreground">
              {account.priority != null ? account.priority : "—"}
            </dd>
          </div>

          <div className="flex flex-col gap-0.5 border-b py-2">
            <dt className="text-[11px] text-muted-foreground">
              {t("factSelected")}
            </dt>
            <dd className="text-xs font-medium text-foreground">
              {account.selected != null
                ? t("selectedCount", { n: account.selected })
                : "—"}
            </dd>
          </div>

          <div className="flex flex-col gap-0.5 border-b py-2">
            <dt className="text-[11px] text-muted-foreground">
              {t("factUpdated")}
            </dt>
            <dd className="text-xs text-foreground">
              {fmtAgo(account.updated, t, lang)}
              {account.source ? ` · ${sourceText(account.source, t)}` : ""}
            </dd>
          </div>

          <div className="flex flex-col gap-0.5 border-b py-2">
            <dt className="text-[11px] text-muted-foreground">
              {t("factNextRefresh")}
            </dt>
            <dd className="text-xs text-foreground">
              <span title={nextRefresh.title}>{nextRefresh.text}</span>
            </dd>
          </div>

          <div className="flex flex-col gap-0.5 border-b py-2">
            <dt className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span>{t("factConfidence")}</span>
              <HelpTip text={t("tipConfidence")} />
            </dt>
            <dd className="text-xs text-foreground">
              {confidenceText(account.confidence, t)}
            </dd>
          </div>

          <div className="flex flex-col gap-0.5 border-b py-2">
            <dt className="text-[11px] text-muted-foreground">{t("factKey")}</dt>
            <dd className="font-mono text-[11px] break-all text-muted-foreground">
              {account.key}
            </dd>
          </div>
        </dl>
      </CollapsibleContent>
    </Collapsible>
  )
}
