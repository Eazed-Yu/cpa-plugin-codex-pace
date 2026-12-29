import { RefreshCwIcon, RotateCcwIcon, SearchIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { useI18n } from "@/i18n"

interface SelectOption {
  value: string
  label: string
}

interface AccountsToolbarProps {
  query: string
  statusFilter: string
  tierFilter: string
  statusItems: SelectOption[]
  tierItems: SelectOption[]
  shownCount: number
  totalCount: number
  selectedCount: number
  hasActiveFilters: boolean
  refreshEnabled: boolean
  refreshing: boolean
  onQueryChange: (value: string) => void
  onStatusChange: (value: string) => void
  onTierChange: (value: string) => void
  onResetFilters: () => void
  onRefreshSelected: () => void
  onRefreshAll: () => void
}

export function AccountsToolbar({
  query,
  statusFilter,
  tierFilter,
  statusItems,
  tierItems,
  shownCount,
  totalCount,
  selectedCount,
  hasActiveFilters,
  refreshEnabled,
  refreshing,
  onQueryChange,
  onStatusChange,
  onTierChange,
  onResetFilters,
  onRefreshSelected,
  onRefreshAll,
}: AccountsToolbarProps) {
  const { t } = useI18n()

  return (
    <div
      role="search"
      className="flex flex-wrap items-center gap-2 border-b px-3.5 py-3"
    >
      <InputGroup className="min-w-44 flex-1 basis-52 sm:max-w-72">
        <InputGroupAddon align="inline-start">
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={t("searchAccounts")}
          aria-label={t("searchAccounts")}
        />
      </InputGroup>

      <Select
        items={statusItems}
        value={statusFilter}
        onValueChange={(v) => {
          if (v) onStatusChange(v)
        }}
      >
        <SelectTrigger aria-label={t("filterStatusAria")} className="min-w-32">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {statusItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>

      <Select
        items={tierItems}
        value={tierFilter}
        onValueChange={(v) => {
          if (v) onTierChange(v)
        }}
      >
        <SelectTrigger aria-label={t("filterTierAria")} className="min-w-28">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {tierItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>

      {hasActiveFilters && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onResetFilters}
          className="text-muted-foreground"
        >
          <RotateCcwIcon data-icon="inline-start" />
          {t("activeFiltersClear")}
        </Button>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Badge variant="secondary" className="tabular-nums">
          {t("displayCount", { shown: shownCount, total: totalCount })}
        </Badge>

        {refreshEnabled && selectedCount > 0 && (
          <Button
            type="button"
            variant="outline"
            disabled={refreshing}
            onClick={onRefreshSelected}
          >
            {refreshing ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <RefreshCwIcon data-icon="inline-start" />
            )}
            {t("refreshSelected", { n: selectedCount })}
          </Button>
        )}

        {refreshEnabled && (
          <Button type="button" disabled={refreshing} onClick={onRefreshAll}>
            {refreshing ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <RefreshCwIcon data-icon="inline-start" />
            )}
            {t("refreshAll")}
          </Button>
        )}
      </div>
    </div>
  )
}
