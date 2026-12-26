import { describe, expect, it } from 'vitest'
import { parseSyllabus } from './parser'

// The expected rows are transcribed from these fictional schedules, separate from the public samples.
const fixtures = [
  {
    course: 'Material Studies',
    source: `Schedule
Week 1 | Jan 15 | Sample log assignment due (7.5%)
Week 2 | Wed | Lab quiz (5%)
Week 3 | Jan 29 | Midterm exam (20%)
Week 4 | Fri | Joint design project due (25%)
Week 5 | Portfolio assignment (10%)`,
    deadlines: [
      ['Sample log assignment', '2027-01-15', 7.5],
      ['Lab quiz', '2027-01-20', 5],
      ['Midterm exam', '2027-01-29', 20],
      ['Joint design project', '2027-02-05', 25],
      ['Portfolio assignment', null, 10],
    ],
  },
  {
    course: 'Observation Methods',
    source: `Course schedule
01/14/2027 | Quiz 1 (5%)
Jan 19, 2027 | Field worksheet due (10%)
Project: Observation plan due 25 Jan. 2027 (15%)
2027-02-02 | Midterm test (25%)
2027-02-09 | Lab report 2 (20%)`,
    deadlines: [
      ['Quiz 1', '2027-01-14', 5],
      ['Field worksheet', '2027-01-19', 10],
      ['Project: Observation plan', '2027-01-25', 15],
      ['Midterm test', '2027-02-02', 25],
      ['Lab report 2', '2027-02-09', 20],
    ],
  },
  {
    course: 'Media Workshop',
    source: `Assessment schedule
Sound editing assignment
Due: 01/15/2027 at 11:59 PM
Weight: 15%
Jan 21: Clip analysis quiz (8%) and Lab report 1 (12%)
Feb 2: Editing project due (25%)
Portfolio project due TBD (20%)`,
    deadlines: [
      ['Sound editing assignment', '2027-01-15', 15],
      ['Clip analysis quiz', '2027-01-21', 8],
      ['Lab report 1', '2027-01-21', 12],
      ['Editing project', '2027-02-02', 25],
      ['Portfolio project', null, 20],
    ],
  },
  {
    course: 'Writing Seminar',
    source: `Grading and policies
Quizzes 10%
Project (30% of your final grade)
Week | Date | Topic | Assignments
Week 2 | Jan 20 | Exam review | Draft essay due (15%)
Week 2 | Jan 22 | Project launch | Bring notes
Week 3 | Jan 27 | Quiz 1
Week 4 | Feb 4 | Project
Week 5 | Feb 11 | Final essay due (25%)`,
    deadlines: [
      ['Draft essay', '2027-01-20', 15],
      ['Quiz 1', '2027-01-27', null],
      ['Project', '2027-02-04', 30],
      ['Final essay', '2027-02-11', 25],
    ],
  },
]

describe('fictional extraction fixtures', () => {
  it.each(fixtures)('matches the transcribed deadlines for $course', ({ course, source, deadlines }) => {
    const result = parseSyllabus(source, { courseId: 'fixture', courseName: course, termStart: '2027-01-11' })

    expect(result.items.map(({ title, date, weight }) => [title, date, weight]).sort()).toEqual([...deadlines].sort())
  })
})
