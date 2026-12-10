import { useRef } from 'react'
import type { Ref } from 'react'
import { emptyPlanFilters, kindLabels } from './lib/plan-filters'
import type { PlanFilters } from './lib/plan-filters'

interface DeadlineFiltersProps {
  filters: PlanFilters
  hasFilters: boolean
  currentWeekId: string | null
  completedFilter: Ref<HTMLInputElement>
  onChange: (filters: PlanFilters) => void
}

export default function DeadlineFilters({ filters, hasFilters, currentWeekId, completedFilter, onChange }: DeadlineFiltersProps) {
  const searchInput = useRef<HTMLInputElement>(null)

  return (
    <div className="plan-tools" role="group" aria-label="Filter deadlines">
      <div className="plan-filter-fields">
        <label className="field deadline-search">
          <span>Search deadlines</span>
          <input
            type="search"
            ref={searchInput}
            value={filters.search}
            placeholder="Title or course"
            onChange={(event) => onChange({ ...filters, search: event.target.value })}
          />
        </label>
        <label className="field">
          <span>Assessment type</span>
          <select value={filters.kind} onChange={(event) => onChange({ ...filters, kind: event.target.value as PlanFilters['kind'] })}>
            <option value="all">All types</option>
            {Object.entries(kindLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Date</span>
          <select value={filters.dateRange} onChange={(event) => onChange({ ...filters, dateRange: event.target.value as PlanFilters['dateRange'] })}>
            <option value="all">All dates</option>
            <option value="next-seven">Next 7 days</option>
            <option value="overdue">Overdue</option>
            <option value="needs-date">Needs a date</option>
          </select>
        </label>
      </div>
      <div className="plan-filter-actions">
        <label className="completed-filter">
          <input ref={completedFilter} type="checkbox" checked={filters.hideCompleted} onChange={(event) => onChange({ ...filters, hideCompleted: event.target.checked })} />
          <span>Hide completed</span>
        </label>
        {hasFilters && (
          <button className="quiet-button" type="button" onClick={() => {
            onChange(emptyPlanFilters)
            searchInput.current?.focus()
          }}>Clear filters</button>
        )}
        {currentWeekId && <a className="quiet-button current-week-link" href={`#${currentWeekId}`}>Jump to this week</a>}
      </div>
    </div>
  )
}
