import { describe, expect, it } from 'vitest'
import type { AiDeadline } from './ai-contract'
import { mergeDeadlines } from './merge-deadlines'
import type { Deadline } from './parser'

const courseId = 'studio'
const termStart = '2027-01-11'

function local(id: string, fields: Partial<Deadline> = {}): Deadline {
  return { id, courseId, title: 'Prototype assignment', kind: 'assignment', date: null, week: null, weight: null, ...fields }
}

function suggestion(fields: Partial<AiDeadline> = {}): AiDeadline {
  return { title: 'Prototype assignment', kind: 'assignment', date: null, week: null, weight: null, ...fields }
}

describe('mergeDeadlines', () => {
  it('keeps every parsed deadline and known field when model results are incomplete', () => {
    const prototype = local('prototype', { date: '2027-01-15', week: 1, weight: 10 })
    const midterm = local('midterm', { title: 'Midterm exam', kind: 'exam', date: '2027-02-03', week: 4, weight: 20 })
    const results = mergeDeadlines(
      [prototype, midterm],
      [suggestion({ title: 'PROTOTYPE assignment!', date: '2027-01-15', weight: 12 })],
      courseId,
      termStart,
    )

    expect(results).toEqual([prototype, midterm])
    expect(results[0].id).toBe('prototype')
  })

  it('fills missing fields from a uniquely matched scheduled suggestion', () => {
    const prototype = local('prototype', { week: 2 })
    const results = mergeDeadlines(
      [prototype],
      [suggestion({ date: '2027-01-22', weight: 15 })],
      courseId,
      termStart,
    )

    expect(results).toEqual([{ ...prototype, date: '2027-01-22', weight: 15 }])
    expect(prototype.date).toBeNull()
  })

  it('prefers exact dates and keeps repeated assessments distinct', () => {
    const early = local('quiz-one', { title: 'Quiz', kind: 'quiz', date: '2027-01-14', week: 1 })
    const late = local('quiz-two', { title: 'Quiz', kind: 'quiz', date: '2027-01-15', week: 1 })
    const results = mergeDeadlines(
      [early, late],
      [
        suggestion({ title: 'Quiz', kind: 'quiz', week: 1, weight: 90 }),
        suggestion({ title: 'Quiz', kind: 'quiz', date: late.date, weight: 8 }),
        suggestion({ title: 'Quiz', kind: 'quiz', date: '2027-01-18', weight: 9 }),
      ],
      courseId,
      termStart,
    )

    expect(results).toEqual([
      early,
      { ...late, weight: 8 },
      expect.objectContaining({ title: 'Quiz', date: '2027-01-18', courseId, week: 2, weight: 9 }),
    ])
  })

  it('keeps a conflicting exact date separate and gives each added deadline a distinct ID', () => {
    const project = local('showcase', { title: 'Project showcase', kind: 'project', date: '2027-01-15', week: 1 })
    const otherDate = suggestion({ title: project.title, kind: 'project', date: '2027-01-16' })
    const newTitle = suggestion({ title: 'Reflection paper', date: '2027-01-16' })
    const results = mergeDeadlines([project], [otherDate, newTitle], courseId, termStart)

    expect(results.map(({ title, date }) => [title, date])).toEqual([
      ['Project showcase', '2027-01-15'],
      ['Project showcase', '2027-01-16'],
      ['Reflection paper', '2027-01-16'],
    ])
    expect(new Set(results.map(({ id }) => id)).size).toBe(3)
  })

  it('does not guess which of several suggestions matches a local week-only entry', () => {
    const quiz = local('quiz', { title: 'Quiz', kind: 'quiz', week: 2 })
    const results = mergeDeadlines(
      [quiz],
      [
        suggestion({ title: 'Quiz', kind: 'quiz', date: '2027-01-21', weight: 6 }),
        suggestion({ title: 'Quiz', kind: 'quiz', date: '2027-01-22', weight: 7 }),
      ],
      courseId,
      termStart,
    )

    expect(results).toEqual([quiz])
  })

  it('uses agreed duplicate fields and leaves conflicting fields unknown', () => {
    const prototype = local('prototype', { date: '2027-01-15', week: 1 })
    const dated = suggestion({ date: prototype.date })
    const together = (weight: number | null) =>
      mergeDeadlines([prototype], [dated, { ...dated, weight: 10 }, { ...dated, weight }], courseId, termStart)[0]

    expect(together(null).weight).toBe(10)
    expect(together(20).weight).toBeNull()
  })

  it('deduplicates exact AI identities and omits less specific matches', () => {
    const exam = suggestion({ title: 'Midterm exam', kind: 'exam', date: '2027-01-22', weight: 20 })
    const results = mergeDeadlines(
      [],
      [exam, { ...exam, title: 'MIDTERM EXAM!' }, { ...exam, date: null, week: 2 }],
      courseId,
      termStart,
    )

    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ kind: 'exam', date: '2027-01-22', week: 2, weight: 20, courseId })
    expect(mergeDeadlines([], [exam], courseId, termStart)[0].id).toBe(results[0].id)
  })
})
