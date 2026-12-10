import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Deadline } from './parser'
import { groupByWeek, loadPlan, savePlan } from './planner'
import type { PlanState } from './planner'

function deadline(id: string, date: string | null, courseId = 'studio', week: number | null = null): Deadline {
  return { id, courseId, title: id, date, week, weight: null, kind: 'assignment' }
}

describe('groupByWeek', () => {
  it('combines courses across the year boundary and starts a new week on Monday', () => {
    const monday = deadline('Lab notes', '2027-01-04')
    const sunday = deadline('Reading response', '2027-01-03', 'seminar')
    const thursday = deadline('Design brief', '2026-12-31')

    expect(groupByWeek([monday, sunday, thursday])).toEqual([
      { start: '2026-12-28', end: '2027-01-03', items: [thursday, sunday] },
      { start: '2027-01-04', end: '2027-01-10', items: [monday] },
    ])
  })

  it('uses each course anchor for week-only items and keeps their due date unknown', () => {
    const dated = deadline('Short quiz', '2027-01-24', 'seminar')
    const anchored = deadline('Project proposal', null, 'studio', 2)
    const unanchored = deadline('Reflection', null, 'seminar', 2)
    const anchors = new Map([['studio', '2027-01-13']])

    expect(groupByWeek([anchored, dated, unanchored], anchors)).toEqual([
      { start: '2027-01-18', end: '2027-01-24', items: [dated, anchored] },
    ])
    expect(anchored.date).toBeNull()
  })
})

describe('plan storage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('round-trips courses and checkoffs', () => {
    const entries = new Map<string, string>()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => entries.get(key) ?? null,
        setItem: (key: string, value: string) => entries.set(key, value),
      },
    })
    const task = deadline('Design brief', '2027-01-12')
    const plan: PlanState = {
      courses: [{ id: 'studio', name: 'Design Studio', termStart: '2027-01-11', warnings: [], items: [task] }],
      completed: [task.id],
    }

    expect(savePlan(plan)).toBe(true)
    expect(loadPlan()).toEqual(plan)
  })

  it.each([
    '{',
    '{"courses":[null],"completed":[]}',
    '{"courses":[],"completed":"brief"}',
  ])('loads an empty plan for invalid storage (%s)', (raw) => {
    vi.stubGlobal('window', { localStorage: { getItem: () => raw } })

    expect(loadPlan()).toEqual({ courses: [], completed: [] })
  })

  it('handles a browser that blocks localStorage access', () => {
    vi.stubGlobal('window', {
      get localStorage() {
        throw new Error('Storage access denied')
      },
    })
    const emptyPlan = { courses: [], completed: [] }

    expect(loadPlan()).toEqual(emptyPlan)
    expect(savePlan(emptyPlan)).toBe(false)
  })
})
