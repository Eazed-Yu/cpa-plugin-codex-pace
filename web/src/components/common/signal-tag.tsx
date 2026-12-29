import type { ComponentType, ReactNode } from "react"
import { ArrowUpRightIcon, InfoIcon } from "lucide-react"
import { cn } from "cn"
import { Badge } from "@/components/ui/badge"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { StatusTone } from "@/lib/types"

export function toneToBadgeVariant(tone: StatusTone) {
  switch (tone) {
    case "success":
      return "success" as const
    case "info":
      return "info" as const
    case "warning":
      return "warning" as const
    case "destructive":
      return "destructive" as const
    default:
      return "secondary" as const
  }
}

function toneTextClass(tone: StatusTone): string {
  switch (tone) {
    case "success":
      return "text-success"
    case "info":
      return "text-info"
    case "warning":
      return "text-warning"
    case "destructive":
      return "text-destructive"
    default:
      return "text-muted-foreground"
  }
}

interface SignalTagProps {
  label: string
  tone: StatusTone
  icon?: ComponentType<{ className?: string }>
  dot?: boolean
  pulse?: boolean
  hoverTitle: string
  hoverDescription?: string
  hoverMeta?: ReactNode
  actionHint?: string
  onClick?: () => void
  className?: string
  align?: "start" | "center" | "end"
}

export function SignalTag({
  label,
  tone,
  icon: Icon,
  dot,
  pulse,
  hoverTitle,
  hoverDescription,
  hoverMeta,
  actionHint,
  onClick,
  className,
  align = "start",
}: SignalTagProps) {
  const variant = toneToBadgeVariant(tone)
  const interactive = Boolean(onClick)

  const badgeInner = (
    <>
      {dot && (
        <span className="relative flex size-1.5 shrink-0" aria-hidden="true">
          {pulse && (
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" />
          )}
          <span className="relative inline-flex size-1.5 rounded-full bg-current" />
        </span>
      )}
      {Icon && <Icon className="size-3 shrink-0" />}
      <span>{label}</span>
      {interactive && (
        <ArrowUpRightIcon
          className="size-3 shrink-0 opacity-65"
          aria-hidden="true"
        />
      )}
    </>
  )

  return (
    <HoverCard>
      <HoverCardTrigger
        render={
          interactive ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onClick?.()
              }}
              className="inline-flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Badge
                variant={variant}
                className={cn(
                  "h-6 cursor-pointer gap-1.5 px-2.5 text-[11.5px] font-medium transition-opacity hover:opacity-85",
                  className
                )}
              >
                {badgeInner}
              </Badge>
            </button>
          ) : (
            <span
              tabIndex={0}
              className="inline-flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Badge
                variant={variant}
                className={cn(
                  "h-6 cursor-default gap-1.5 px-2.5 text-[11.5px] font-medium",
                  className
                )}
              >
                {badgeInner}
              </Badge>
            </span>
          )
        }
      />
      <HoverCardContent align={align} className="flex flex-col gap-2">
        <div className="flex items-start gap-2">
          {Icon && (
            <span className={cn("mt-0.5 shrink-0", toneTextClass(tone))}>
              <Icon className="size-3.5" />
            </span>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="font-semibold text-foreground">{hoverTitle}</div>
            {hoverDescription && (
              <p className="leading-relaxed text-muted-foreground">
                {hoverDescription}
              </p>
            )}
          </div>
        </div>
        {hoverMeta}
        {actionHint && (
          <div className="flex items-center justify-between border-t pt-1.5 text-[11px] font-medium text-info">
            <span>{actionHint}</span>
            <ArrowUpRightIcon className="size-3 shrink-0" aria-hidden="true" />
          </div>
        )}
      </HoverCardContent>
    </HoverCard>
  )
}

export function InfoIconTip({
  text,
  className,
}: {
  text: string
  className?: string
}) {
  if (!text) return null
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={text}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "inline-grid size-4 shrink-0 cursor-help place-items-center rounded-full text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              className
            )}
          >
            <InfoIcon className="size-3.5" />
          </button>
        }
      />
      <TooltipContent className="max-w-72 leading-relaxed text-pretty">
        {text}
      </TooltipContent>
    </Tooltip>
  )
}
