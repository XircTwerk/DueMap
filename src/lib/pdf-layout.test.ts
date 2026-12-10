import { describe, expect, it } from 'vitest'
import { parseSyllabus } from './parser'
import { pageText } from './pdf-layout'

function cell(str: string, x: number, y: number) {
  return { str, dir: 'ltr', transform: [11, 0, 0, 11, x, y], height: 11, width: str.length * 6, fontName: 'test', hasEOL: true }
}

describe('PDF syllabus layout', () => {
  it('restores the row associations when the PDF stores its schedule column by column', () => {
    const text = pageText([
      cell('Workshop schedule', 52, 747),
      cell('Date', 52, 700),
      cell('Jan 21, 2027', 52, 679),
      cell('Feb 4, 2027', 52, 658),
      cell('Feb 18, 2027', 52, 637),
      cell('Assessment', 205, 700),
      cell('Methods quiz', 205, 679),
      cell('Midterm exam', 205, 658),
      cell('Design project', 205, 637),
      cell('Weight', 447, 700),
      cell('5%', 447, 679),
      cell('25%', 447, 658),
      cell('35%', 447, 637),
    ])
    const result = parseSyllabus(text, { courseId: 'test', courseName: 'Workshop Methods', termStart: '' })
    expect(result.items).toMatchObject([
      { title: 'Methods quiz', date: '2027-01-21', weight: 5 },
      { title: 'Midterm exam', date: '2027-02-04', weight: 25 },
      { title: 'Design project', date: '2027-02-18', weight: 35 },
    ])
  })

  it('preserves the source reading order for ordinary multi-column prose', () => {
    const text = pageText([
      cell('Overview', 52, 700),
      cell('Read the rubric.', 52, 679),
      cell('Schedule', 300, 700),
      cell('Midterm exam February 4, 2027.', 300, 679),
    ])
    expect(text).toBe('Overview\nRead the rubric.\nSchedule\nMidterm exam February 4, 2027.')
  })
})
