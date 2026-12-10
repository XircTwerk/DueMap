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

export type DeadlineFields = Pick<Deadline, 'title' | 'kind' | 'date' | 'weight'>
export type DeadlineChanges = Partial<DeadlineFields>

function weekForDate(date: string | null, termStart: string): number | null {
  const due = date && parseCalendarDate(date)
  const start = parseCalendarDate(termStart)
  return due && start && due >= start ? wholeWeeksFromMonday(due, start) + 1 : null
}

export function addPlanDeadline(plan: PlanState, item: Omit<Deadline, 'week'>): PlanState {
  const course = plan.courses.find(({ id }) => id === item.courseId)
  if (!course || course.items.some(({ id }) => id === item.id)) return plan

  const deadline = { ...item, week: weekForDate(item.date, course.termStart) }
  return {
    ...plan,
    courses: plan.courses.map((entry) => entry === course ? { ...course, items: [...course.items, deadline] } : entry),
  }
}

export type PlanRemoval = { courseIds: ReadonlySet<string> } | { courseId: string; deadlineId: string }

export function removePlanEntries(plan: PlanState, removal: PlanRemoval): PlanState {
  if ('courseIds' in removal) {
    const removed = plan.courses.filter(({ id }) => removal.courseIds.has(id))
    if (!removed.length) return plan
    const removedIds = new Set(removed.flatMap((course) => course.items.map(({ id }) => id)))
    return {
      courses: plan.courses.filter(({ id }) => !removal.courseIds.has(id)),
      completed: plan.completed.filter((id) => !removedIds.has(id)),
    }
  }

  const course = plan.courses.find(({ id }) => id === removal.courseId)
  if (!course?.items.some(({ id }) => id === removal.deadlineId)) return plan
  return {
    courses: plan.courses.map((entry) => entry === course
      ? { ...course, items: course.items.filter(({ id }) => id !== removal.deadlineId) }
      : entry),
    completed: plan.completed.filter((id) => id !== removal.deadlineId),
  }
}

export function restorePlanEntries(plan: PlanState, before: PlanState, removal: PlanRemoval): PlanState {
  const courses = [...plan.courses]
  const restored = new Set<string>()
  if ('courseIds' in removal) {
    before.courses.forEach((course, index) => {
      if (!removal.courseIds.has(course.id) || courses.some(({ id }) => id === course.id)) return
      courses.splice(index, 0, course)
      for (const item of course.items) restored.add(item.id)
    })
  } else {
    const original = before.courses.find(({ id }) => id === removal.courseId)
    const currentIndex = courses.findIndex(({ id }) => id === removal.courseId)
    const originalIndex = original?.items.findIndex(({ id }) => id === removal.deadlineId) ?? -1
    const item = original?.items[originalIndex]
    if (!item || currentIndex === -1) return plan
    const course = courses[currentIndex]
    if (course.items.some(({ id }) => id === item.id)) return plan
    const items = [...course.items]
    items.splice(originalIndex, 0, item)
    courses[currentIndex] = { ...course, items }
    restored.add(item.id)
  }

  if (courses.length === plan.courses.length && !restored.size) return plan

  const completed = new Set(plan.completed)
  for (const id of before.completed) {
    if (restored.has(id)) completed.add(id)
  }
  return { courses, completed: [...completed] }
}

export function reviseDeadline(plan: PlanState, item: Deadline, changes: DeadlineChanges): PlanState {
  return {
    ...plan,
    courses: plan.courses.map((course) => {
      if (course.id !== item.courseId) return course
      return {
        ...course,
        items: course.items.map((current) => {
          if (current.id !== item.id) return current
          const updated = { ...current, ...changes }
          if (updated.date === current.date) return updated
          updated.week = weekForDate(updated.date, course.termStart)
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
): Promise<{ before: PlanState; plan: PlanState; saved: boolean }> {
  function applyEdit() {
    const stored = readStoredPlan()
    const before = stored ? replayPendingEdits(stored) : getFallback()
    const plan = edit(before)
    const saved = savePlan(plan)
    if (saved) pendingEdits = []
    else pendingEdits.push(edit)
    return { before, plan, saved }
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
