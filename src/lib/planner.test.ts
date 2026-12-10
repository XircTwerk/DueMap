import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Deadline } from './parser'
import { addPlanDeadline, editStoredPlan, groupByWeek, loadPlan, removePlanEntries, restorePlanEntries, reviseDeadline, savePlan, subscribeToPlan } from './planner'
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

  it('clamps the final four-digit calendar week and excludes unsupported week offsets', () => {
    const final = deadline('Final exam', '9999-12-31')
    const followingWeek = deadline('Project review', null, 'studio', 2)
    const anchors = new Map([['studio', '9999-12-31']])

    expect(groupByWeek([final, followingWeek], anchors)).toEqual([
      { start: '9999-12-27', end: '9999-12-31', items: [final] },
    ])
  })
})

describe('deadline corrections', () => {
  const original = deadline('Field assignment', null, 'studio', 2)
  const course = { id: 'studio', name: 'Studio', termStart: '2027-01-11', warnings: [], items: [original] }
  const plan: PlanState = { courses: [course], completed: [original.id] }

  it('dates a week-only item and preserves its identity and completion', () => {
    const updated = reviseDeadline(plan, original, { date: '2027-01-25', weight: 24.5 })

    expect(updated.completed).toEqual([original.id])
    expect(updated.courses[0].items).toEqual([{ ...original, date: '2027-01-25', week: 3, weight: 24.5 }])
    expect(groupByWeek(updated.courses[0].items)[0].start).toBe('2027-01-25')
    expect(course.items).toEqual([original])
  })

  it('preserves a newer date on a weight-only correction and removes stale timing when explicitly cleared', () => {
    const dated = reviseDeadline(plan, original, { date: '2027-02-01' })
    const weighted = reviseDeadline(dated, original, { weight: 0 })
    expect(weighted.courses[0].items[0]).toMatchObject({ date: '2027-02-01', week: 4, weight: 0 })

    const cleared = reviseDeadline(weighted, original, { date: null })
    expect(cleared.courses[0].items[0]).toMatchObject({ date: null, week: null, weight: 0 })
  })

  it('does not restore a course removed while its editor was open', () => {
    const empty = { courses: [], completed: [] }
    expect(reviseDeadline(empty, original, { date: '2027-02-01' })).toEqual(empty)
  })

  it('adds manual deadlines to the selected course and leaves later retries unchanged', () => {
    const draft = { ...deadline('Manual deadline', '2027-01-20'), weight: 0 }
    const updated = addPlanDeadline(plan, draft)
    expect(updated.courses[0].items).toEqual([original, { ...draft, week: 2 }])
    expect(addPlanDeadline(updated, draft)).toBe(updated)
    expect(addPlanDeadline(plan, { ...draft, courseId: 'removed' })).toBe(plan)
  })

  it('keeps the same completion when a title and assessment type change', () => {
    const renamed = reviseDeadline(plan, original, { title: 'Field exam', kind: 'exam' })
    expect(renamed.courses[0].items[0]).toEqual({ ...original, title: 'Field exam', kind: 'exam' })
    expect(renamed.completed).toEqual([original.id])
  })
})

describe('plan cleanup', () => {
  const original = deadline('Field assignment', '2027-01-15')
  const other = deadline('Studio project', '2027-01-22')
  const course = { id: 'studio', name: 'Studio', termStart: '2027-01-11', warnings: [], items: [original, other] }
  const sample = { id: 'sample:Workshop', name: 'Workshop', termStart: '', warnings: [], items: [deadline('Demo quiz', null, 'sample:Workshop')] }
  const before = { courses: [course, sample], completed: [original.id, sample.items[0].id] }

  it('removes and restores a deadline with its completion while keeping later edits', () => {
    const selection = { courseId: course.id, deadlineId: original.id }
    const removed = removePlanEntries(before, selection)
    expect(removed.courses[0].items).toEqual([other])
    expect(removed.completed).toEqual([sample.items[0].id])

    const updated = reviseDeadline(removed, other, { weight: 22 })
    const restored = restorePlanEntries(updated, before, selection)
    expect(restored.courses[0].items).toEqual([original, { ...other, weight: 22 }])
    expect(restored.completed).toContain(original.id)
  })

  it('removes sample courses and restores only missing courses and their completion', () => {
    const selection = { courseIds: new Set([sample.id]) }
    const removed = removePlanEntries(before, selection)
    expect(removed).toEqual({ courses: [course], completed: [original.id] })
    expect(restorePlanEntries(removed, before, selection).courses).toEqual(before.courses)
    expect(restorePlanEntries(removed, before, selection).completed).toEqual(before.completed)

    const reimported = { ...removed, courses: [course, { ...sample, items: [] }] }
    expect(restorePlanEntries(reimported, before, selection)).toBe(reimported)
  })

  it('does not recreate a course removed after a deadline was deleted', () => {
    const empty = { courses: [], completed: [] }
    expect(restorePlanEntries(empty, before, { courseId: course.id, deadlineId: original.id })).toBe(empty)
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

  it('serializes edits and uses the latest stored plan instead of stale tab snapshots', async () => {
    let stored: string | null = JSON.stringify({ courses: [], completed: [] })
    let idle: Promise<unknown> = Promise.resolve()
    const request = vi.fn((_name: string, apply: () => unknown) => {
      idle = idle.then(apply)
      return idle
    })
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => stored,
        setItem: (_key: string, value: string) => { stored = value },
      },
      navigator: { locks: { request } },
    })
    const stale = () => ({ courses: [], completed: ['stale'] })
    const complete = (id: string) => (plan: PlanState) => ({ ...plan, completed: [...plan.completed, id] })

    const results = await Promise.all([
      editStoredPlan(stale, complete('brief')),
      editStoredPlan(stale, complete('outline')),
    ])

    expect(request).toHaveBeenCalledTimes(2)
    expect(results.map(({ saved }) => saved)).toEqual([true, true])
    expect(loadPlan().completed).toEqual(['brief', 'outline'])
  })

  it('uses the in-memory edit when storage is invalid and Web Locks are rejected', async () => {
    let stored = '{broken'
    const request = vi.fn().mockRejectedValue(new Error('Lock access denied'))
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => stored,
        setItem: (_key: string, value: string) => { stored = value },
      },
      navigator: { locks: { request } },
    })

    const result = await editStoredPlan(
      () => ({ courses: [], completed: ['brief'] }),
      (plan) => ({ ...plan, completed: [...plan.completed, 'outline'] }),
    )

    expect(request).toHaveBeenCalledOnce()
    expect(result).toEqual({
      before: { courses: [], completed: ['brief'] },
      plan: { courses: [], completed: ['brief', 'outline'] },
      saved: true,
    })
    expect(loadPlan()).toEqual(result.plan)
  })

  it('keeps checkoffs when storage reads work but writes temporarily fail', async () => {
    let stored = JSON.stringify({ courses: [], completed: [] })
    let rejectWrites = true
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => stored,
        setItem: (_key: string, value: string) => {
          if (rejectWrites) throw new Error('Storage quota exceeded')
          stored = value
        },
      },
    })
    const complete = (id: string) => (plan: PlanState) => ({ ...plan, completed: [...plan.completed, id] })

    const first = await editStoredPlan(loadPlan, complete('brief'))
    const second = await editStoredPlan(() => first.plan, complete('outline'))
    expect(first.saved).toBe(false)
    expect(second).toEqual({
      before: { courses: [], completed: ['brief'] },
      plan: { courses: [], completed: ['brief', 'outline'] },
      saved: false,
    })
    expect(loadPlan().completed).toEqual([])

    rejectWrites = false
    stored = JSON.stringify({ courses: [], completed: ['review'] })
    const restored = await editStoredPlan(() => second.plan, complete('notes'))
    expect(restored.saved).toBe(true)
    expect(loadPlan().completed).toEqual(['review', 'brief', 'outline', 'notes'])
  })

  it('reads the current snapshot on storage events and stops listening when unsubscribed', () => {
    const latest = { courses: [], completed: ['brief', 'outline'] }
    let stored: string | null = JSON.stringify(latest)
    const localStorage = { getItem: () => stored }
    const events = Object.assign(new EventTarget(), { localStorage })
    vi.stubGlobal('window', events)
    const listener = vi.fn()
    const unsubscribe = subscribeToPlan(listener)
    const trigger = (key: string | null, storageArea = localStorage) => events.dispatchEvent(Object.assign(
      new Event('storage'),
      { key, storageArea, newValue: JSON.stringify({ courses: [], completed: ['brief'] }) },
    ))

    trigger('unrelated')
    trigger('duemap.plan.v1', { getItem: () => null })
    expect(listener).not.toHaveBeenCalled()
    trigger('duemap.plan.v1')
    expect(listener).toHaveBeenLastCalledWith(latest)

    stored = '{broken'
    trigger('duemap.plan.v1')
    expect(listener).toHaveBeenCalledTimes(1)
    stored = null
    trigger(null)
    expect(listener).toHaveBeenLastCalledWith({ courses: [], completed: [] })

    unsubscribe()
    trigger('duemap.plan.v1')
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
