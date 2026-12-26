import { describe, expect, it } from 'vitest'
import type { Deadline } from './parser'
import { groupByWeek } from './planner'
import { findClashes, rankTonight } from './priorities'

function deadline(title: string, date: string | null, overrides: Partial<Deadline> = {}): Deadline {
  return { id: title, courseId: 'studio', title, date, kind: 'assignment', week: null, weight: null, ...overrides }
}

describe('rankTonight', () => {
  it('balances date and weight across courses, excluding completed and undated items', () => {
    const today = deadline('Checkpoint', '2027-01-28', { weight: 10 })
    const tomorrow = deadline('Quiz', '2027-01-29', { weight: 5, kind: 'quiz' })
    const project = deadline('Final project', '2027-01-30', { weight: 40, kind: 'project', courseId: 'design' })
    const distant = deadline('Distant project', '2027-02-02', { weight: 100, kind: 'project' })
    const undated = deadline('Week-only project', null, { week: 4 })
    const complete = deadline('Completed assignment', '2027-01-28', { weight: 50 })
    const ranked = rankTonight([distant, today, tomorrow, project, undated, complete], new Set([complete.id]), '2027-01-28')

    expect(ranked.map(({ item, daysUntil, size }) => [item.title, daysUntil, size])).toEqual([
      ['Final project', 2, 40],
      ['Checkpoint', 0, 10],
      ['Quiz', 1, 5],
      ['Distant project', 5, 100],
    ])
  })

  it('retains overdue work and uses the kind to estimate missing weights', () => {
    const quiz = deadline('Overdue quiz', '2026-12-27', { kind: 'quiz' })
    const exam = deadline('Overdue exam', '2026-12-30', { kind: 'exam' })
    const assignment = deadline('Upcoming assignment', '2027-01-02', { weight: 5 })

    expect(rankTonight([quiz, assignment, exam], new Set(), '2027-01-01')).toEqual([
      { item: exam, daysUntil: -2, size: 20 },
      { item: quiz, daysUntil: -5, size: 5 },
      { item: assignment, daysUntil: 1, size: 5 },
    ])
  })
})

describe('findClashes', () => {
  it('flags calendar weeks with at least two unfinished major deadlines', () => {
    const project = deadline('Major project', null, { kind: 'project', week: 2 })
    const exam = deadline('Midterm', '2027-01-20', { kind: 'exam', courseId: 'design' })
    const smaller = deadline('Short exam', '2027-01-21', { kind: 'exam', weight: 10 })
    const completed = deadline('Report', '2027-01-22', { weight: 30 })
    const boundary = deadline('Next project', '2027-01-25', { weight: 20 })
    const weeks = groupByWeek([project, exam, smaller, completed, boundary], new Map([['studio', '2027-01-11']]))

    expect(findClashes(weeks, new Set([completed.id]))).toEqual([
      { start: '2027-01-18', end: '2027-01-24', items: [exam, project] },
    ])
    expect(findClashes(weeks, new Set([completed.id, exam.id]))).toEqual([])
  })
})
