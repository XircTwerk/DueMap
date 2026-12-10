import { addCalendarDays, calendarKey, mondayOf, parseCalendarDate, wholeWeeksFromMonday } from './calendar'
import type { Deadline } from './parser'

export interface Course {
  id: string
  name: string
  termStart: string
  items: Deadline[]
  warnings: string[]
}

export interface PlanState {
  courses: Course[]
  completed: string[]
}

export type DeadlineChanges = Partial<Pick<Deadline, 'date' | 'weight'>>

export function reviseDeadline(plan: PlanState, item: Deadline, changes: DeadlineChanges): PlanState {
  return {
    ...plan,
    courses: plan.courses.map((course) => {
      if (course.id !== item.courseId) return course
      const termStart = parseCalendarDate(course.termStart)
      return {
        ...course,
        items: course.items.map((current) => {
          if (current.id !== item.id) return current
          const updated = { ...current, ...changes }
          if (updated.date === current.date) return updated
          const due = updated.date && parseCalendarDate(updated.date)
          updated.week = due && termStart && due >= termStart ? wholeWeeksFromMonday(due, termStart) + 1 : null
          return updated
        }),
      }
    }),
  }
}

interface CalendarWeek {
  start: string
  end: string
  items: Deadline[]
}

const storageKey = 'duemap.plan.v1'
const deadlineKinds = new Set<unknown>(['assignment', 'exam', 'quiz', 'project'])
type PlanEdit = (plan: PlanState) => PlanState
let pendingEdits: PlanEdit[] = []

export function groupByWeek(
  items: readonly Deadline[],
  termStarts?: ReadonlyMap<string, string>,
): CalendarWeek[] {
  const weeks = new Map<string, CalendarWeek>()

  for (const item of items) {
    const date = weekReferenceDate(item, termStarts)
    if (!date) continue

    const monday = mondayOf(date)
    const sunday = addCalendarDays(monday, 6)
    const start = calendarKey(monday)
    const week: CalendarWeek = weeks.get(start) ?? {
      start,
      end: sunday.getUTCFullYear() > 9999 ? '9999-12-31' : calendarKey(sunday),
      items: [],
    }
    week.items.push(item)
    weeks.set(start, week)
  }

  const chronologicalWeeks = [...weeks.values()].sort((a, b) => a.start.localeCompare(b.start))
  for (const week of chronologicalWeeks) {
    week.items.sort((a, b) =>
      Number(a.date === null) - Number(b.date === null) ||
      (a.date ?? '').localeCompare(b.date ?? ''),
    )
  }

  return chronologicalWeeks
}

function weekReferenceDate(item: Deadline, termStarts?: ReadonlyMap<string, string>): Date | null {
  if (item.date !== null) return parseCalendarDate(item.date)
  if (item.week === null) return null

  const termStart = termStarts?.get(item.courseId)
  const anchor = termStart && parseCalendarDate(termStart)
  if (!anchor) return null

  const date = addCalendarDays(anchor, (item.week - 1) * 7)
  const year = date.getUTCFullYear()
  return year >= 1 && year <= 9999 ? date : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

function isDeadline(value: unknown): value is Deadline {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.courseId === 'string' &&
    typeof value.title === 'string' &&
    deadlineKinds.has(value.kind) &&
    (value.date === null || (typeof value.date === 'string' && parseCalendarDate(value.date) !== null)) &&
    (value.week === null || (typeof value.week === 'number' && Number.isSafeInteger(value.week) && value.week > 0)) &&
    (value.weight === null || (typeof value.weight === 'number' && value.weight >= 0 && value.weight <= 100))
  )
}

function isCourse(value: unknown): value is Course {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.termStart === 'string' &&
    (value.termStart === '' || parseCalendarDate(value.termStart) !== null) &&
    Array.isArray(value.items) &&
    value.items.every(isDeadline) &&
    isStringList(value.warnings)
  )
}

function readStoredPlan(storage?: Storage): PlanState | null | undefined {
  try {
    const stored = (storage ?? window.localStorage).getItem(storageKey)
    if (stored === null) return undefined

    const plan: unknown = JSON.parse(stored)
    if (isRecord(plan) && Array.isArray(plan.courses) && plan.courses.every(isCourse) && isStringList(plan.completed)) {
      return { courses: plan.courses, completed: plan.completed }
    }
  } catch {
    // The browser may block access, or the stored plan may be unreadable.
  }

  return null
}

export function loadPlan(): PlanState {
  return readStoredPlan() ?? { courses: [], completed: [] }
}

export function savePlan(plan: PlanState): boolean {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(plan))
    return true
  } catch {
    return false
  }
}

function replayPendingEdits(plan: PlanState): PlanState {
  return pendingEdits.reduce((latest, edit) => edit(latest), plan)
}

/**
 * Apply a pure edit to the latest plan. Unsaved edits can be replayed when
 * storage is readable but temporarily rejects writes.
 */
export async function editStoredPlan(
  getFallback: () => PlanState,
  edit: PlanEdit,
): Promise<{ plan: PlanState; saved: boolean }> {
  function applyEdit() {
    const stored = readStoredPlan()
    const plan = edit(stored ? replayPendingEdits(stored) : getFallback())
    const saved = savePlan(plan)
    if (saved) pendingEdits = []
    else pendingEdits.push(edit)
    return { plan, saved }
  }

  let started = false
  try {
    const locks = window.navigator?.locks
    if (locks) {
      return await locks.request(storageKey, () => {
        started = true
        return applyEdit()
      })
    }
  } catch (error) {
    if (started) throw error
    // Restricted environments can reject lock requests before running the edit.
  }

  return applyEdit()
}

export function subscribeToPlan(listener: (plan: PlanState) => void): () => void {
  function onStorage(event: StorageEvent) {
    if (event.key !== storageKey && event.key !== null) return

    let storage: Storage
    try {
      storage = window.localStorage
    } catch {
      return
    }
    if (event.storageArea !== storage) return

    // Read again because events can be delivered after a newer edit was saved.
    const plan = readStoredPlan(storage)
    if (plan !== null) listener(replayPendingEdits(plan ?? { courses: [], completed: [] }))
  }

  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}
