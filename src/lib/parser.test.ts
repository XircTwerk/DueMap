import { describe, expect, it } from 'vitest'
import { parseSyllabus } from './parser'

const options = {
  courseId: 'studio-methods',
  courseName: 'Studio Methods',
  termStart: '2027-01-11',
}

function parse(text: string, termStart = options.termStart) {
  return parseSyllabus(text, { ...options, termStart })
}

function deadlines(text: string, termStart?: string) {
  return parse(text, termStart).items.map(({ title, kind, date, week, weight }) => ({
    title, kind, date, week, weight,
  }))
}

describe('parseSyllabus', () => {
  it('extracts date formats, weight, titles and assessment types from schedule rows', () => {
    expect(deadlines([
      'Week 1 | Observation assignment due January 15th (12.5%)',
      '1/20/27 | Quiz 1: Terminology (5%)',
      '2027-02-01 | Midterm exam | 25%',
      'Project: Field notes due 12 Feb. 2027 (30%)',
    ].join('\n'))).toEqual([
      { title: 'Observation assignment', kind: 'assignment', date: '2027-01-15', week: 1, weight: 12.5 },
      { title: 'Quiz 1: Terminology', kind: 'quiz', date: '2027-01-20', week: 2, weight: 5 },
      { title: 'Midterm exam', kind: 'exam', date: '2027-02-01', week: 4, weight: 25 },
      { title: 'Project: Field notes', kind: 'project', date: '2027-02-12', week: 5, weight: 30 },
    ])
  })

  it('maps weekdays within an explicit term week and retains week-only work', () => {
    expect(deadlines([
      'Week 2',
      'Wed. | Methods test (20%)',
      'Week 3 | Portfolio project (15%)',
    ].join('\n'), '2027-01-13')).toEqual([
      { title: 'Methods test', kind: 'exam', date: '2027-01-20', week: 2, weight: 20 },
      { title: 'Portfolio project', kind: 'project', date: null, week: 3, weight: 15 },
    ])
  })

  it('uses a separate exact date heading for the next items', () => {
    expect(deadlines('Jan 19, 2027:\nQuiz 2\nDesign assignment\nWeek 3\nPractice worksheet')).toEqual([
      { title: 'Quiz 2', kind: 'quiz', date: '2027-01-19', week: 2, weight: null },
      { title: 'Design assignment', kind: 'assignment', date: '2027-01-19', week: 2, weight: null },
      { title: 'Practice worksheet', kind: 'assignment', date: null, week: 3, weight: null },
    ])
  })

  it('preserves week-only items when a heading gives the date the week starts', () => {
    expect(deadlines('Week 2 | Jan 18\nLab report 1')).toEqual([
      { title: 'Lab report 1', kind: 'assignment', date: null, week: 2, weight: null },
    ])
  })

  it('combines PDF-style title, deadline, and weight lines', () => {
    expect(deadlines('Technique portfolio project\nDue: 02/11/2027 at 11:59 PM\nWeight: 20%')).toEqual([
      { title: 'Technique portfolio project', kind: 'project', date: '2027-02-11', week: 5, weight: 20 },
    ])
  })

  it('extracts multiple dated rows and assignments that share a date', () => {
    expect(deadlines([
      'Quiz 1 Jan 14; Homework 1 due Jan 16 (10%)',
      'Jan 21 | Topic review | Quiz 2 and Lab report 1 (5%)',
      'Lab assignment 2, Feb 2, 2027, Quiz 3, Feb 4, 2027',
    ].join('\n'))).toEqual([
      { title: 'Quiz 1', kind: 'quiz', date: '2027-01-14', week: 1, weight: null },
      { title: 'Homework 1', kind: 'assignment', date: '2027-01-16', week: 1, weight: 10 },
      { title: 'Quiz 2', kind: 'quiz', date: '2027-01-21', week: 2, weight: null },
      { title: 'Lab report 1', kind: 'assignment', date: '2027-01-21', week: 2, weight: 5 },
      { title: 'Lab assignment 2', kind: 'assignment', date: '2027-02-02', week: 4, weight: null },
      { title: 'Quiz 3', kind: 'quiz', date: '2027-02-04', week: 4, weight: null },
    ])
  })

  it.each([
    'Quiz 2 (5%) and Lab report 1 (20%) are due Jan 21',
    'Jan 21 | Quiz 2 (5%) and Lab report 1 (20%) due',
    'Jan 21 | Quiz 2 (5%) / Lab report 1 (20%)',
    'Jan 21    Quiz 2 (5%)    Lab report 1 (20%)',
  ])('keeps each grade weight when two items share a date in %s', (row) => {
    expect(deadlines(row)).toEqual([
      { title: 'Quiz 2', kind: 'quiz', date: '2027-01-21', week: 2, weight: 5 },
      { title: 'Lab report 1', kind: 'assignment', date: '2027-01-21', week: 2, weight: 20 },
    ])
  })

  it('respects semicolon boundaries and explicitly pending dates', () => {
    expect(deadlines([
      'Quiz 1 (5%); Lab report 1 due Jan 21 (20%)',
      'Quiz 2 due TBD and Lab report 2 due Jan 28 (20%)',
      'Project opens Jan 25; closes Feb 4 (30%)',
    ].join('\n'))).toMatchObject([
      { title: 'Quiz 1', date: null, week: null, weight: 5 },
      { title: 'Lab report 1', date: '2027-01-21', weight: 20 },
      { title: 'Quiz 2', date: null, week: null },
      { title: 'Lab report 2', date: '2027-01-28', weight: 20 },
      { title: 'Project', date: '2027-02-04', weight: 30 },
    ])
  })

  it('does not carry a date past a new weekday, dated row, or week-range heading', () => {
    expect(deadlines([
      'Week 2',
      'Monday, Jan 18',
      'Quiz 1',
      'Wednesday',
      'Project proposal',
      'Feb 2 - Midterm exam',
      'Project draft',
      'Feb 4:',
      'Homework 2',
      'Weeks 5–6: Independent work',
      'Final project',
    ].join('\n'))).toMatchObject([
      { title: 'Quiz 1', date: '2027-01-18' },
      { title: 'Project proposal', date: '2027-01-20' },
      { title: 'Midterm exam', date: '2027-02-02' },
      { title: 'Project draft', date: null, week: null },
      { title: 'Homework 2', date: '2027-02-04' },
      { title: 'Final project', date: null, week: null },
    ])
  })

  it('uses the due weekday and lets an explicit weekday narrow a course week range', () => {
    expect(deadlines([
      'Week of Jan 18',
      'Monday session reflection due Friday (20%)',
      'Week 2 | Jan 18–Jan 24 | Fri | Lab report (20%)',
    ].join('\n'))).toMatchObject([
      { title: 'Monday session reflection', date: '2027-01-22', week: 2, weight: 20 },
      { title: 'Lab report', date: '2027-01-22', week: 2, weight: 20 },
    ])
  })

  it('keeps an assessment beside an informational table cell and ignores grading headers', () => {
    expect(deadlines([
      'Week | Date | Topic | Assignments',
      'Week 2 | Jan 21 | Exam review | Lab report 1 (20%)',
      'Jan 22 | Project launch | Bring notes',
      'Grading and policies',
      'Quizzes 20%',
      'Project (30% of your final grade)',
      'Jan 28 | Project',
    ].join('\n'))).toMatchObject([
      { title: 'Lab report 1', date: '2027-01-21', weight: 20 },
      { title: 'Project', date: '2027-01-28', weight: 30 },
    ])
  })

  it('recognizes a grade-weight separator and a date heading with a topic', () => {
    expect(deadlines([
      'Jan 21 - 20% | Lab report 1',
      'Wed Jan 27 | Design patterns',
      'Quiz 2 (10%)',
    ].join('\n'))).toMatchObject([
      { title: 'Lab report 1', date: '2027-01-21', weight: 20 },
      { title: 'Quiz 2', date: '2027-01-27', weight: 10 },
    ])
  })

  it('selects a due date over an opening date and skips opening-only rows', () => {
    expect(deadlines([
      'Field project opens Jan 11',
      'Field project released Jan 11, due Jan 25 (20%)',
    ].join('\n'))).toEqual([
      { title: 'Field project', kind: 'project', date: '2027-01-25', week: 3, weight: 20 },
    ])
  })

  it('resolves title-only custom deliverables when explicitly due', () => {
    expect(deadlines('Reading log due Jan 21\nSubmit comparison matrix by Feb 1')).toEqual([
      { title: 'Reading log', kind: 'assignment', date: '2027-01-21', week: 2, weight: null },
      { title: 'comparison matrix', kind: 'assignment', date: '2027-02-01', week: 4, weight: null },
    ])
  })

  it('uses the closest year across a term that crosses New Year', () => {
    expect(deadlines('Project outline due Dec 18\nProject presentation due Jan 19', '2026-12-14')
      .map(({ date }) => date)).toEqual(['2026-12-18', '2027-01-19'])
  })

  it('ignores impossible manual term starts and handles calendar bounds', () => {
    expect(parse('Essay 1 due Jan 18', '2027-02-30')).toMatchObject({
      termStart: null,
      items: [{ date: null, week: null }],
    })
    expect(parse('Week 9 | Friday | Exam 1', '9999-12-30')).toMatchObject({
      items: [{ date: null, week: 9 }],
    })
  })

  it('learns a term start from a dated header when no optional start is supplied', () => {
    const result = parse('Intensive term: January 11 through February 19, 2027\nWeek 2\nFriday | Quiz 1', '')
    expect(result.termStart).toBe('2027-01-11')
    expect(result.items[0]).toMatchObject({ date: '2027-01-22', week: 2 })
    expect(result.warnings).toEqual([])
  })

  it('uses a season header to infer years while keeping week-only dates unresolved', () => {
    const result = parse('Fall 2027\nQuiz 1 due Sep 15\nWeek 2 | Methods worksheet', '')
    expect(result.termStart).toBeNull()
    expect(result.items).toMatchObject([
      { date: '2027-09-15', week: null },
      { date: null, week: 2 },
    ])
  })

  it('keeps yearless, invalid, and ambiguous dates unresolved without guessing', () => {
    const result = parse([
      'Homework 1 due Jan 18',
      'Quiz 1 due 2027-02-29',
      'Project due March 1-5, 2027',
      'Quiz 2 due Feb 29, 2028',
    ].join('\n'), '')
    expect(result.items.map(({ date }) => date)).toEqual([null, null, null, '2028-02-29'])
    expect(result.items[2].title).toBe('Project')
    expect(result.warnings).toEqual(['3 items have no resolved date or week. Check the syllabus and term start.'])
  })

  it('merges an undated weight row and duplicate schedule items without collapsing repeats', () => {
    const text = [
      'Grading weights',
      'Midterm exam (20%)',
      'Assessment schedule',
      'Week 2 | Midterm exam due Jan 22',
      'Week 3 | MIDTERM EXAM (20%) due Jan 22, 2027',
      'Quiz due Jan 16',
      'Quiz due Jan 23',
    ].join('\n')
    const result = parse(text)
    expect(result.items).toMatchObject([
      { title: 'Midterm exam', date: '2027-01-22', week: 2, weight: 20 },
      { title: 'Quiz', date: '2027-01-16', weight: null },
      { title: 'Quiz', date: '2027-01-23', weight: null },
    ])
    expect(new Set(result.items.map(({ id }) => id)).size).toBe(3)
    expect(parse(text)).toEqual(result)
  })

  it('ignores policy text, category weights, test preparation, and empty dates', () => {
    const result = parse([
      'Course overview',
      'Studio Methods',
      'Short assignments build toward a portfolio that shows how evidence changed the draft.',
      'Submission guidelines',
      'Include a short methods note with each assignment. For the final project, submit the finished visualization.',
      'Late assignments lose 10% per day.',
      'Quizzes (25%)',
      'No quiz on Jan 18',
      'Exam review Jan 23',
      'Jan 24',
      'Course policies',
      'Quiz 1 (120%) Feb 12',
    ].join('\n'))
    expect(result.items).toMatchObject([
      { title: 'Quiz 1', kind: 'quiz', date: '2027-02-12', weight: null },
    ])
  })

  it('retains likely missing-date work and reports text with no schedule entries', () => {
    expect(parse('Reflection 1 due date pending').items).toMatchObject([{ title: 'Reflection 1', date: null, week: null }])
    expect(parse('Course schedule\nCalendar will be announced.').warnings)
      .toEqual(['No assignments, exams, quizzes, or projects could be identified.'])
  })
})
