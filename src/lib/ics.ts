import { addCalendarDays, calendarKey, parseCalendarDate } from './calendar'
import type { Deadline } from './parser'

const utf8 = new TextEncoder()

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/\t/g, ' ')
    .replace(/\p{Cc}/gu, '')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

function foldLine(value: string): string {
  if (utf8.encode(value).length <= 75) return value

  let foldedLine = ''
  let lineBytes = 0
  for (const character of value) {
    const characterBytes = utf8.encode(character).length
    if (lineBytes + characterBytes > 75) {
      foldedLine += '\r\n '
      lineBytes = 1
    }
    foldedLine += character
    lineBytes += characterBytes
  }
  return foldedLine
}

function eventUid(item: Deadline): string {
  // FNV-1a gives each planner ID a short, stable calendar UID without embedding its title.
  const identity = JSON.stringify([item.courseId, item.id])
  let hash = 0xcbf29ce484222325n
  for (const byte of utf8.encode(identity)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n)
  }

  return `duemap-${hash.toString(16).padStart(16, '0')}@duemap.vercel.app`
}

function compactDate(date: Date): string {
  return calendarKey(date).replaceAll('-', '')
}

export function createCalendar(
  items: readonly Deadline[],
  courseNames: ReadonlyMap<string, string>,
  now = new Date(),
): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DueMap//Weekly Planner//EN', 'CALSCALE:GREGORIAN']
  const exported = new Set<string>()

  for (const item of items) {
    if (item.date === null) continue
    const dueDate = parseCalendarDate(item.date)
    if (!dueDate) continue
    const uid = eventUid(item)
    if (exported.has(uid)) continue
    exported.add(uid)

    const course = courseNames.get(item.courseId)
    const title = course ? `${item.title} · ${course}` : item.title
    const description = [item.kind, item.weight === null ? null : `${item.weight}% of course grade`]
      .filter(Boolean).join(' · ')
    const nextDate = addCalendarDays(dueDate, 1)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compactDate(dueDate)}`,
    )
    // An event with an all-day start and no end lasts one day by default.
    if (nextDate.getUTCFullYear() <= 9999) {
      lines.push(`DTEND;VALUE=DATE:${compactDate(nextDate)}`)
    }
    lines.push(
      `SUMMARY:${escapeText(title)}`,
      `DESCRIPTION:${escapeText(description)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    )
  }

  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}
