import { addCalendarDays, calendarKey, parseCalendarDate } from './calendar'
import type { Deadline } from './parser'

export const kindLabels = { assignment: 'Assignment', exam: 'Exam', quiz: 'Quiz', project: 'Project' } satisfies Record<Deadline['kind'], string>

export interface PlanFilters {
  search: string
  kind: Deadline['kind'] | 'all'
  dateRange: 'all' | 'next-seven' | 'overdue' | 'needs-date'
  hideCompleted: boolean
}

export const emptyPlanFilters: PlanFilters = { search: '', kind: 'all', dateRange: 'all', hideCompleted: false }

function searchText(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
}

export function filterPlanDeadlines(
  items: readonly Deadline[],
  filters: PlanFilters,
  courseNames: ReadonlyMap<string, string>,
  completed: ReadonlySet<string>,
  today: string,
): Deadline[] {
  const terms = searchText(filters.search).split(/\s+/).filter(Boolean)
  const todayDate = parseCalendarDate(today)
  const lastDay = todayDate && calendarKey(addCalendarDays(todayDate, 6))

  return items.filter((item) => {
    const done = completed.has(item.id)
    if (filters.hideCompleted && done) return false
    if (filters.kind !== 'all' && filters.kind !== item.kind) return false
    if (filters.dateRange === 'needs-date' && item.date !== null) return false
    if (filters.dateRange === 'overdue' && (!todayDate || done || item.date === null || item.date >= today)) return false
    if (filters.dateRange === 'next-seven' && (item.date === null || item.date < today || !lastDay || item.date > lastDay)) return false
    if (!terms.length) return true

    const searchable = searchText(`${item.title} ${courseNames.get(item.courseId) ?? ''}`)
    return terms.every((term) => searchable.includes(term))
  })
}
