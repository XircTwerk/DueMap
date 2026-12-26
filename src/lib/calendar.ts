const DAY_MS = 86_400_000

export function parseCalendarDate(value: string): Date | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!parts || parts[1] === '0000') return null

  const date = new Date(0)
  date.setUTCFullYear(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]))
  return calendarKey(date) === value ? date : null
}

export function calendarKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function addCalendarDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS)
}

export function mondayOf(date: Date): Date {
  return addCalendarDays(date, -((date.getUTCDay() + 6) % 7))
}

export function wholeWeeksFromMonday(date: Date, start: Date): number {
  return Math.floor((date.getTime() - mondayOf(start).getTime()) / (7 * DAY_MS))
}
