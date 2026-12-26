import { describe, expect, it } from 'vitest'
import { emptyPlanFilters, filterPlanDeadlines } from './plan-filters'
import type { PlanFilters } from './plan-filters'
import type { Deadline } from './parser'

const items: Deadline[] = [
  { id: 'done', courseId: 'studio', title: 'Early draft', kind: 'assignment', date: '2026-12-29', week: 1, weight: 15 },
  { id: 'late', courseId: 'studio', title: 'Final quiz', kind: 'quiz', date: '2026-12-30', week: 1, weight: 5 },
  { id: 'now', courseId: 'studio', title: 'Résumé project', kind: 'project', date: '2026-12-31', week: 1, weight: 23 },
  { id: 'edge', courseId: 'data', title: 'Lab quiz', kind: 'quiz', date: '2027-01-06', week: 2, weight: 8 },
  { id: 'later', courseId: 'data', title: 'Lab report', kind: 'assignment', date: '2027-01-07', week: 2, weight: 12 },
  { id: 'unknown', courseId: 'data', title: 'Practice project', kind: 'project', date: null, week: 3, weight: null },
]
const names = new Map([['studio', 'Writing Studio'], ['data', 'Data Tables']])
const completed = new Set(['done'])

function filter(changes: Partial<PlanFilters>) {
  return filterPlanDeadlines(items, { ...emptyPlanFilters, ...changes }, names, completed, '2026-12-31').map(({ id }) => id)
}

describe('planner filters', () => {
  it('matches accent-insensitive search terms in the title and the course', () => {
    expect(filter({ search: '  Studio  resume  ' })).toEqual(['now'])
    expect(filter({ search: 'studio tables' })).toEqual([])
  })

  it('combines assessment, date and completion filters', () => {
    expect(filter({})).toEqual(items.map(({ id }) => id))
    expect(filter({ kind: 'quiz', dateRange: 'next-seven', search: 'lab' })).toEqual(['edge'])
    expect(filter({ search: 'writing', kind: 'assignment', hideCompleted: true })).toEqual([])
  })

  it('counts today and the next six days across a year boundary', () => {
    expect(filter({ dateRange: 'next-seven' })).toEqual(['now', 'edge'])
  })

  it('finds unfinished overdue work and retains week-only tasks in Needs a date', () => {
    expect(filter({ dateRange: 'overdue' })).toEqual(['late'])
    expect(filter({ dateRange: 'needs-date', search: 'data' })).toEqual(['unknown'])
  })
})
