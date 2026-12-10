import { describe, expect, it } from 'vitest'
import { createCalendar } from './ics'
import type { Deadline } from './parser'

const due: Deadline = {
  id: 'project',
  courseId: 'studio',
  title: 'Design project',
  date: '2027-12-31',
  kind: 'project',
  week: null,
  weight: 25,
}
const courseNames = new Map([['studio', 'Design Studio']])
const exportTime = new Date('2027-10-16T05:04:03.900Z')

describe('createCalendar', () => {
  it('exports all-day events and skips entries with no exact date', () => {
    const noDate = { ...due, id: 'no-date', date: null, week: 4 }
    const invalid = { ...due, id: 'invalid', date: '2027-02-29' }
    const calendar = createCalendar([due, noDate, invalid], courseNames, exportTime)

    expect(calendar.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true)
    expect(calendar.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(calendar).toContain('DTSTAMP:20271016T050403Z\r\n')
    expect(calendar).toContain('DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101\r\n')
    expect(calendar).toContain('SUMMARY:Design project · Design Studio\r\n')
    expect(calendar).toContain('DESCRIPTION:project · 25% of course grade\r\n')
  })

  it('escapes text and folds long lines by their UTF-8 size', () => {
    const name = 'Critique, draft; notes \\ handout\r\n' + '📚'.repeat(28)
    const calendar = createCalendar([{ ...due, title: name }], courseNames, exportTime)
    const unfolded = calendar.replace(/\r\n /g, '')

    expect(unfolded).toContain('SUMMARY:Critique\\, draft\\; notes \\\\ handout\\n' + '📚'.repeat(28) + ' · Design Studio\r\n')
    expect(calendar).toContain('\r\n ')
    expect(calendar).not.toMatch(/(?<!\r)\n/)
    expect(calendar.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true)
  })

  it('keeps event identity stable across exports and distinct across courses', () => {
    const sameTitleDifferentCourse = { ...due, courseId: 'writing' }
    const first = createCalendar([due, due, sameTitleDifferentCourse], courseNames, exportTime)
    const later = createCalendar([due], courseNames, new Date('2027-10-17T05:04:03.900Z'))
    const uids = first.match(/^UID:.+$/gm)

    expect(uids).toHaveLength(2)
    expect(uids?.[0]).not.toEqual(uids?.[1])
    expect(later.match(/^UID:.+$/gm)?.[0]).toBe(uids?.[0])
  })
})
