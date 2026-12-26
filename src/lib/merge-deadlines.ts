import type { AiDeadline } from './ai-contract'
import { parseCalendarDate, wholeWeeksFromMonday } from './calendar'
import type { Deadline } from './parser'

interface Schedule {
  date: string | null
  week: number | null
}

type Scheduled<T extends AiDeadline> = Schedule & { item: T }

function titleKey(title: string): string {
  return title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function weekFromDate(date: string | null, termStart: Date | null): number | null {
  if (date === null || termStart === null) return null
  const due = parseCalendarDate(date)
  return due && due >= termStart ? wholeWeeksFromMonday(due, termStart) + 1 : null
}

function groupByTitle<T extends AiDeadline>(items: readonly T[], schedule: (item: T) => Schedule) {
  const groups = new Map<string, Scheduled<T>[]>()
  for (const item of items) {
    const key = titleKey(item.title)
    if (!key) continue
    const group = groups.get(key) ?? []
    group.push({ ...schedule(item), item })
    groups.set(key, group)
  }
  return groups
}

function timingKey({ date, week }: Schedule): string {
  if (date !== null) return date
  return week === null ? 'undated' : `w${week}`
}

function agreedNumber(values: readonly (number | null)[]): number | null {
  const known = new Set(values.filter((value) => value !== null))
  return known.size === 1 ? (known.values().next().value ?? null) : null
}

function deduplicate(group: readonly Scheduled<AiDeadline>[]): Scheduled<AiDeadline>[] {
  const byTiming = new Map<string, Scheduled<AiDeadline>[]>()
  for (const suggestion of group) {
    const key = timingKey(suggestion)
    const matches = byTiming.get(key) ?? []
    matches.push(suggestion)
    byTiming.set(key, matches)
  }

  return [...byTiming.values()].map((matches) => ({
    ...matches[0],
    week: agreedNumber(matches.map(({ week }) => week)),
    item: {
      ...matches[0].item,
      weight: agreedNumber(matches.map(({ item }) => item.weight)),
    },
  }))
}

// Prefer an exact date, then a shared course week. A negative score means distinct timing.
function compareSchedule(first: Schedule, second: Schedule): number {
  if (first.date !== null && second.date !== null) return first.date === second.date ? 3 : -1
  if (first.week !== null && second.week !== null) return first.week === second.week ? 2 : -1
  if ((first.date === null && first.week === null) || (second.date === null && second.week === null)) return 1
  return 0
}

function bestMatch<T extends AiDeadline>(
  candidate: Schedule,
  group: readonly Scheduled<T>[],
  allowTitleOnly: boolean,
): Scheduled<T> | null {
  let best: Scheduled<T> | null = null
  let bestScore = allowTitleOnly ? 0 : 1

  for (const item of group) {
    const score = compareSchedule(candidate, item)
    if (score > bestScore) {
      best = item
      bestScore = score
    } else if (score === bestScore) {
      best = null
    }
  }

  return best
}

function specificity({ date, week }: Schedule): number {
  if (date !== null) return 2
  return week === null ? 0 : 1
}

export function mergeDeadlines(
  localItems: readonly Deadline[],
  suggestions: readonly AiDeadline[],
  courseId: string,
  termStart: string,
): Deadline[] {
  const start = parseCalendarDate(termStart)
  const localByTitle = groupByTitle(localItems, (item) => ({
    date: item.date,
    week: item.week ?? weekFromDate(item.date, start),
  }))
  const suggestionsByTitle = groupByTitle(suggestions, (item) => ({
    date: item.date,
    week: weekFromDate(item.date, start) ?? item.week,
  }))
  const enriched = new Map<string, Deadline>()
  const added: Deadline[] = []

  for (const [key, group] of suggestionsByTitle) {
    const local = localByTitle.get(key) ?? []
    const distinct = deduplicate(group)
    const allowTitleOnly = local.length === 1 && distinct.length === 1

    for (const suggestion of distinct) {
      const match = bestMatch(suggestion, local, allowTitleOnly)
      if (match && bestMatch(match, distinct, allowTitleOnly) === suggestion) {
        const original = match.item
        enriched.set(original.id, {
          ...original,
          date: original.date ?? suggestion.date,
          week: original.week ?? match.week ?? suggestion.week,
          weight: original.weight ?? suggestion.item.weight,
        })
        continue
      }

      const overlapsLocal = local.some((item) => compareSchedule(item, suggestion) >= 0)
      const hasMoreSpecificSuggestion = distinct.some((other) =>
        specificity(other) > specificity(suggestion) && compareSchedule(other, suggestion) >= 0,
      )
      if (overlapsLocal || hasMoreSpecificSuggestion) continue

      added.push({
        ...suggestion.item,
        week: suggestion.week,
        id: `${courseId}:ai:${JSON.stringify(key)}:${timingKey(suggestion)}`,
        courseId,
      })
    }
  }

  return [...localItems.map((item) => enriched.get(item.id) ?? item), ...added]
}
