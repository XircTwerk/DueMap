import { parseCalendarDate } from './calendar'
import type { Deadline } from './parser'
import type { groupByWeek } from './planner'

export const MAJOR_GRADE_WEIGHT = 20

const dayMilliseconds = 86_400_000
const estimatedSize: Record<Deadline['kind'], number> = {
  assignment: 8,
  exam: MAJOR_GRADE_WEIGHT,
  quiz: 5,
  project: MAJOR_GRADE_WEIGHT,
}

interface RankedDeadline {
  item: Deadline
  daysUntil: number
  size: number
}

function priority({ daysUntil, size }: RankedDeadline): number {
  // Each ten grade points can pull a deadline one day forward, up to four days.
  // Treat overdue items as equally urgent before applying size and date tie-breaks.
  return Math.min(size, 40) / 10 - Math.max(daysUntil, -1)
}

export function rankTonight(
  items: readonly Deadline[],
  completed: ReadonlySet<string>,
  today: string,
): RankedDeadline[] {
  const todayDate = parseCalendarDate(today)
  if (!todayDate) return []

  const ranked: RankedDeadline[] = []
  for (const item of items) {
    if (item.date === null || completed.has(item.id)) continue
    const dueDate = parseCalendarDate(item.date)
    if (!dueDate) continue
    ranked.push({
      item,
      daysUntil: (dueDate.getTime() - todayDate.getTime()) / dayMilliseconds,
      size: item.weight ?? estimatedSize[item.kind],
    })
  }

  return ranked.sort((first, second) =>
    priority(second) - priority(first) ||
    first.daysUntil - second.daysUntil ||
    second.size - first.size,
  )
}

export function findClashes(
  weeks: Readonly<ReturnType<typeof groupByWeek>>,
  completed: ReadonlySet<string>,
): ReturnType<typeof groupByWeek> {
  return weeks
    .map(({ start, end, items }) => ({
      start,
      end,
      items: items.filter((item) =>
        !completed.has(item.id) && (item.weight ?? estimatedSize[item.kind]) >= MAJOR_GRADE_WEIGHT,
      ),
    }))
    .filter(({ items }) => items.length >= 2)
}
