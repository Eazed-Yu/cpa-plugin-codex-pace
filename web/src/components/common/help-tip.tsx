import { useState } from "react"
import { cn } from "cn"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

interface HelpTipProps {
  text: string
  className?: string
}

export function HelpTip({ text, className }: HelpTipProps) {
  const [open, setOpen] = useState(false)

  if (!text) return null

  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={text}
            onClick={(e) => {
              e.stopPropagation()
              setOpen((prev) => !prev)
            }}
            className={cn(
              "relative inline-grid size-4 shrink-0 cursor-help place-items-center rounded-full border border-input bg-transparent text-[10.5px] leading-none font-semibold text-muted-foreground transition-colors after:absolute after:-inset-1.5 after:content-[''] hover:border-ring hover:text-info focus-visible:border-ring focus-visible:text-info focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
              className
            )}
          >
            ?
          </button>
        }
      />
      <TooltipContent className="max-w-72 leading-relaxed text-pretty">
        {text}
      </TooltipContent>
    </Tooltip>
  )
}
