import { calendarKey } from './calendar'

export const weekday = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' })
export const monthDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const weekRange = new Intl.DateTimeFormat('en', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
})

export function calendarDate(date: string) {
  return new Date(date + 'T00:00:00Z')
}

export function localCalendarDay(now = new Date()) {
  return calendarKey(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())))
}
