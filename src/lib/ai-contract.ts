import { parseCalendarDate } from './calendar.js'
import type { Deadline } from './parser'

export type AiDeadline = Pick<Deadline, 'title' | 'kind' | 'date' | 'week' | 'weight'>

export const MAX_AI_CHARACTERS = 20_000
export const MAX_AI_ITEMS = 100
const MAX_TITLE_CHARACTERS = 160

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseAiDeadlines(value: unknown): AiDeadline[] | null {
  if (!isRecord(value) || !Array.isArray(value.items) || value.items.length > MAX_AI_ITEMS) return null

  const items: AiDeadline[] = []
  for (const candidate of value.items) {
    if (!isRecord(candidate)) return null
    const { title, kind, date, week, weight } = candidate

    if (typeof title !== 'string' || !title.trim() || title.trim().length > MAX_TITLE_CHARACTERS) return null
    if (kind !== 'assignment' && kind !== 'exam' && kind !== 'quiz' && kind !== 'project') return null
    if (date !== null && (typeof date !== 'string' || !parseCalendarDate(date))) return null
    if (week !== null && (typeof week !== 'number' || !Number.isInteger(week) || week < 1 || week > 99)) return null
    if (weight !== null && (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0 || weight > 100)) return null

    items.push({ title: title.trim().replace(/\s+/g, ' '), kind, date, week, weight })
  }

  return items
}
