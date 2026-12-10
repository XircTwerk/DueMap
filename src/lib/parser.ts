import { addCalendarDays, calendarKey, mondayOf, parseCalendarDate, wholeWeeksFromMonday } from './calendar'

export interface Deadline {
  id: string
  courseId: string
  title: string
  kind: 'assignment' | 'exam' | 'quiz' | 'project'
  date: string | null
  week: number | null
  weight: number | null
}

interface ParseOptions {
  courseName: string
  courseId: string
  termStart: string
}

interface ParseResult {
  items: Deadline[]
  warnings: string[]
  termStart: string | null
}

interface DateMatch {
  text: string
  index: number
  month: number
  day: number
  year: number | null
}

interface ScheduleContext {
  date: string | null
  week: number | null
}

const months = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
]

const weekdays = [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]

const MONTH = months.map((name) => name + '|' + name.slice(0, 3)).join('|') + '|sept'
const DAY = '\\d{1,2}(?:st|nd|rd|th)?'
const YEAR = '(?:,?\\s+\\d{4})?'
const DATE = [
  '\\d{4}-\\d{1,2}-\\d{1,2}',
  '\\d{1,2}/\\d{1,2}(?:/(?:\\d{4}|\\d{2}))?(?![/\\d])',
  '(?:' + MONTH + ')\\.?\\s+' + DAY + YEAR,
  DAY + '\\s+(?:' + MONTH + ')(?!\\.?\\s+\\d{1,2}\\b)\\.?' + YEAR,
].join('|')

const DATE_PATTERN = new RegExp('\\b(?:' + DATE + ')\\b', 'gi')
const DATE_RANGE_PATTERN = new RegExp('\\b(?:' + DATE + ')\\s*(?:-|to\\b|through\\b)\\s*(?:' + DATE + '|' + DAY + YEAR + ')\\b(?!\\s*%)', 'gi')
const DATE_PREPOSITION = new RegExp('\\b(?:on|by)\\s+(?=(?:' + DATE + ')\\b)', 'gi')
const WEEK_PATTERN = /\b(?:week|wk\.?)\s*(?:#\s*)?(\d{1,2})\b(?!\s*(?:-|to\b|through\b)\s*\d)/i
const WEEK_HEADING = /^(?:weeks?\b|wk\b)/i
const WEEK_OF = /^week\s+(?:of|beginning|starting)\s*:?\s*/i
const DUE_PATTERN = /\b(?:due(?!\s+to\b)(?:\s+(?:date|on|by))?|deadline(?:\s+(?:on|of))?|submit(?:\s+by)?|turn\s+in|(?:submission\s+)?closes(?:\s+on)?)\b/i
const UNRESOLVED_DATE = /\b(?:due(?:\s+date)?|deadline)\s*[:=-]?\s*(?:TBD|TBA|pending|to be announced)\b/i
const START_PATTERN = /\b(?:assigned|released|available\s+from|opens)\b/i
const WEIGHT_PATTERN = /\b(\d+(?:\.\d+)?)\s*%(?:\s+of\s+(?:(?:the|your)\s+)?(?:final|course|overall)\s+grade)?/i
const COURSE_WORK = /\b(?:assignments?|homework|problem\s+sets?|quiz(?:zes)?|exams?|tests?|midterms?|projects?|capstones?|presentations?|portfolios?|proposals?|essays?|papers?|reports?|labs?|worksheets?|reflections?|discussion\s+posts?|reading\s+responses?|deliverables?|drafts?|peer\s+reviews?)\b/i
const EXAM = /\b(?:exams?|tests?|midterms?)\b/i
const QUIZ = /\bquiz(?:zes)?\b/i
const PROJECT = /\b(?:projects?|capstones?|portfolios?|presentations?)\b/i
const PLURAL_CATEGORY = /^(?:(?:weekly|daily|all)\s+)?(?:assignments|homework|problem sets|quizzes|exams|tests|projects|essays|reports|labs|worksheets|reflections|discussion posts|reading responses|drafts|deliverables|presentations|peer reviews)$/i
const REVIEW = /\b(?:exams?|tests?|midterms?|quizzes|quiz|projects?)\s+(?:review|prep(?:aration)?|practice|overview|polic(?:y|ies))\b|\bprojects?\s+(?:launch|kickoff|workshop|consultation)\b/i
const POLICY = /^(?:no\s+(?:class|assignments?|exams?|quiz(?:zes)?|homework|projects?)\b|late\s+(?:work|assignments?|submissions?|polic(?:y|ies)|penalt(?:y|ies))\b|(?:all|most)\s+\w+\s+(?:are|must)\b)|\b(?:per\s+day|attendance\s+polic(?:y|ies)|course\s+polic(?:y|ies))\b/i
const SECTION = /^(?:(?:grading|assessment|evaluation)(?:\s+(?:policy|policies|weights|breakdown|overview|schedule|summary))?|grading and policies|assessments|course policies|course description|course overview|submission guidelines|course schedule|schedule|important dates|tentative schedule)\s*:?\s*$/i
const TABLE_HEADING = /^(?:week|date|due(?:\s+date)?|deadline|topic|module|units?|readings?|(?:course\s+)?work|assignments?|assessments?|deliverables?|activities|(?:grade\s+)?weight|points)$/i
const WEEKDAY_PATTERN = new RegExp('\\b(?:' + weekdays.map((day) => day + '|' + day.slice(0, 3)).join('|') + '|tues|weds|thurs)\\b\\.?', 'i')
const TERM_START = /^(?:intensive\s+)?(?:(?:term|semester|course|classes?)(?:\s+(?:start(?:s| date)?|begins?|dates?)\b|\s*:)|first\s+day\s+of\s+(?:class|term)\b)/i

function readDateMatch(match: RegExpMatchArray): DateMatch {
  const text = match[0]
  const index = match.index ?? 0
  if (text.includes('-')) {
    const [year, month, day] = text.split('-').map(Number)
    return { text, index, month, day, year }
  }
  if (text.includes('/')) {
    const [month, day, year] = text.split('/').map(Number)
    return { text, index, month, day, year: year === undefined ? null : year < 100 ? 2000 + year : year }
  }

  const monthPrefix = /[a-z]{3}/i.exec(text)?.[0].toLowerCase()
  const [day, year] = (text.match(/\d+/g) ?? []).map(Number)
  const month = months.findIndex((name) => name.startsWith(monthPrefix ?? '?')) + 1
  return { text, index, month, day, year: year ?? null }
}

function candidatesIn(text: string): DateMatch[] {
  return [...text.matchAll(DATE_PATTERN)].map(readDateMatch)
}

function dateFromParts(year: number, month: number, day: number): Date | null {
  const key = [String(year).padStart(4, '0'), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-')
  return parseCalendarDate(key)
}

function resolveDate(match: DateMatch, reference: Date | null): string | null {
  if (match.year !== null) {
    const explicit = dateFromParts(match.year, match.month, match.day)
    return explicit ? calendarKey(explicit) : null
  }
  if (!reference) return null

  const year = reference.getUTCFullYear()
  const approximateDate = new Date(0)
  approximateDate.setUTCFullYear(year, match.month - 1, match.day)
  const sameYearDistance = approximateDate.getTime() - reference.getTime()
  const halfYearMs = 183 * 86_400_000
  const inferredYear = year + (sameYearDistance > halfYearMs ? -1 : sameYearDistance < -halfYearMs ? 1 : 0)
  const inferred = dateFromParts(inferredYear, match.month, match.day)
  return inferred ? calendarKey(inferred) : null
}

function stripMarkers(text: string): string {
  return text
    .replace(DATE_PREPOSITION, '')
    .replace(DATE_RANGE_PATTERN, '')
    .replace(DATE_PATTERN, '')
    .replace(WEEK_PATTERN, '')
    .replace(new RegExp(WEIGHT_PATTERN.source, 'gi'), '')
    .replace(/\b(?:at\s+)?\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?/gi, '')
    .replace(/\b(?:weight|worth)\s*[:=]?\s*(?=[,|)\s]|$)/gi, '')
    .replace(/\b(?:is|are)\s+(?=due\b)/gi, '')
    .replace(UNRESOLVED_DATE, '')
    .replace(new RegExp(DUE_PATTERN.source, 'gi'), '')
    .replace(/^(?:\s*[-*•·]+|\s*\d+[.)](?=\s))\s*/, '')
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/^[\s:;|,–—-]+|[\s:;|,–—-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function isMetadata(text: string): boolean {
  if (/^(?:due(?:\s+date)?|deadline|weight|date)\s*:?\s*$/i.test(text)) return true
  return stripMarkers(text.replace(WEEKDAY_PATTERN, '').replace(/^(?:date|week of)\s*:\s*/i, '')) === ''
}

function isAssessment(text: string): boolean {
  if (SECTION.test(text) || POLICY.test(text) || TERM_START.test(text) || !/[a-z]/i.test(text)) return false
  if (isMetadata(text)) return false
  const hasDueCue = DUE_PATTERN.test(text)
  if (REVIEW.test(text) && !hasDueCue && !WEIGHT_PATTERN.test(text)) return false
  return COURSE_WORK.test(text) || hasDueCue || /^final\b/i.test(stripMarkers(text))
    || (WEIGHT_PATTERN.test(text) && candidatesIn(text).length > 0)
}

function tableCells(row: string): string[] {
  const delimited = row.split(/\|+|\t+/).map((cell) => cell.trim()).filter(Boolean)
  if (delimited.length !== 1) return delimited

  const aligned = row.split(/ {3,}/).map((cell) => cell.trim()).filter(Boolean)
  return aligned.length > 1 && isMetadata(aligned[0]) ? aligned : delimited
}

function splitCells(row: string, cells: string[]): string[] {
  if (cells.length < 2) return [row]

  const leading: string[] = []
  const entries: string[] = []
  for (const cell of cells) {
    if (isAssessment(cell)) {
      entries.push([...leading, cell].join(' | '))
    } else if (isMetadata(cell)) {
      if (entries.length === 0) leading.push(cell)
      else entries[entries.length - 1] += ' | ' + cell
    }
  }
  return entries.length ? entries : [row]
}

function splitPhrases(text: string): string[] {
  const parts = text.split(/\s*[;•●]\s*|(?:,\s*(?:and\s+)?|\s+(?:and|&|\/)\s+)(?=\s*(?:quiz|exam|test|midterm|assignment|homework|problem set|project|lab|essay|report|final)\b)/i)
  const assessments: string[] = []
  for (const part of parts) {
    if (isAssessment(part)) assessments.push(part)
    else if (assessments.length && isMetadata(part) && DUE_PATTERN.test(part)) {
      assessments[assessments.length - 1] += ' | ' + part
    }
  }
  return assessments
}

function normalizeLines(text: string): string[] {
  const logical: string[] = []
  for (const line of text.normalize('NFKC').replace(/[\u2010-\u2014]/g, '-').split(/\r?\n/)) {
    const row = line.trim().replace(/^[-*•·]+\s*/, '')
    if (!row) continue
    const last = logical.at(-1)
    if (last && /^(?:due(?:\s+(?:date|on|by))?|deadline|weight)\s*(?::|\s)/i.test(row)
      && splitCells(last, tableCells(last)).some(isAssessment)) {
      logical[logical.length - 1] += ' | ' + row
    } else {
      logical.push(row)
    }
  }
  return logical
}

function termReference(rows: string[], suppliedStart: string): { start: Date | null; reference: Date | null } {
  const supplied = parseCalendarDate(suppliedStart)
  if (supplied) return { start: supplied, reference: supplied }

  let reference: Date | null = null
  for (const row of rows.slice(0, 20)) {
    const term = /\b(?:fall|autumn|winter|spring|summer)\s+(?:(?:term|session|semester)\s+)?(\d{4})\b/i.exec(row)
    if (!term) continue
    const month = { fall: 9, autumn: 9, winter: 1, spring: 2, summer: 6 }[term[0].split(/\s+/)[0].toLowerCase()]
    if (month) {
      reference = dateFromParts(Number(term[1]), month, 1)
      break
    }
  }

  for (const row of rows.slice(0, 20)) {
    if (!TERM_START.test(row)) continue
    const candidates = candidatesIn(row)
    if (!candidates.length) continue
    const lastExplicit = candidates.find((candidate) => candidate.year !== null)
    const dateKey = candidates[0].year === null && lastExplicit?.year != null
      ? resolveDate(candidates[0], dateFromParts(lastExplicit.year, lastExplicit.month, lastExplicit.day))
      : resolveDate(candidates[0], reference)
    const start = dateKey ? parseCalendarDate(dateKey) : null
    if (start) return { start, reference: start }
  }

  return { start: null, reference }
}

function readWeek(text: string): number | null {
  const week = Number(WEEK_PATTERN.exec(text)?.[1])
  return Number.isInteger(week) && week > 0 ? week : null
}

function weekForDate(value: string, start: Date | null): number | null {
  const date = parseCalendarDate(value)
  if (!date || !start || date < start) return null
  return wholeWeeksFromMonday(date, start) + 1
}

function weekdayMarker(text: string): { text: string; index: number } | null {
  const due = DUE_PATTERN.exec(text)
  if (due) {
    const afterCue = due.index + due[0].length
    const match = WEEKDAY_PATTERN.exec(text.slice(afterCue))
    if (match) return { text: match[0], index: afterCue + match.index }
  }

  const match = WEEKDAY_PATTERN.exec(text)
  return match ? { text: match[0], index: match.index } : null
}

function dateForWeekday(text: string, week: number | null, start: Date | null): string | null {
  if (!week || !start || /\b(?:every|each|weekly)\b/i.test(text)) return null
  const match = weekdayMarker(text)
  if (!match) return null

  const offset = weekdays.findIndex((day) => day.startsWith(match.text.slice(0, 3).toLowerCase()))
  const selected = addCalendarDays(mondayOf(start), (week - 1) * 7 + offset)
  return selected >= start && selected.getUTCFullYear() <= 9999 ? calendarKey(selected) : null
}

function dateForEntry(text: string, dates: DateMatch[], reference: Date | null): string | null {
  const dueCue = DUE_PATTERN.exec(text)
  if (!dueCue && START_PATTERN.test(text)) return null

  if (dueCue) {
    const nearby = dates.find((date) => date.index > dueCue.index) ?? dates.at(-1)
    if (nearby) return dateRangeFollows(text, nearby) ? null : resolveDate(nearby, reference)
  }

  if (dates.length !== 1 || dateRangeFollows(text, dates[0])) return null
  return resolveDate(dates[0], reference)
}

function dateRangeFollows(text: string, date: DateMatch): boolean {
  const remainder = text.slice(date.index + date.text.length)
  const range = /^\s*(?:-|to\b|through\b)\s*/i.exec(remainder)
  if (!range) return false
  const end = remainder.slice(range[0].length)
  return /^\d{1,2}\b(?!\s*%)/.test(end) || candidatesIn(end)[0]?.index === 0
}

function cleanTitle(text: string, dates: DateMatch[]): string {
  const dueCue = DUE_PATTERN.exec(text)
  const startCue = START_PATTERN.exec(text)
  if (startCue && dueCue && startCue.index < dueCue.index && dates.some((date) => date.index > dueCue.index)) {
    text = text.slice(0, startCue.index)
  } else if (dates.length > 1 && dueCue && dueCue.index > dates[0].index) {
    // Open dates in a schedule range describe availability, not the work's title.
    text = text.replace(/\b(?:opens?|available(?:\s+from)?|assigned|released)\b/gi, '')
  }
  const weekday = weekdayMarker(text)
  if (weekday) text = text.slice(0, weekday.index) + text.slice(weekday.index + weekday.text.length)
  return stripMarkers(text)
}

function classify(title: string): Deadline['kind'] {
  if (QUIZ.test(title)) return 'quiz'
  if (PROJECT.test(title)) return 'project'
  if (EXAM.test(title) || /^final$/i.test(title)) return 'exam'
  return 'assignment'
}

function addDeadline(byTitle: Map<string, Deadline[]>, items: Deadline[], deadline: Omit<Deadline, 'id'>): void {
  const key = deadline.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const matching = byTitle.get(key) ?? []
  const sameTime = matching.find((item) => item.date === deadline.date && (item.date || item.week === deadline.week))
  const canCombine = matching.length === 1 && (
    (!matching[0].date && !matching[0].week) || (!deadline.date && !deadline.week)
    || ((!matching[0].date || !deadline.date) && matching[0].week !== null && matching[0].week === deadline.week)
  )
  const existing = sameTime ?? (canCombine ? matching[0] : null)
  const date = existing?.date ?? deadline.date
  const week = existing?.week ?? deadline.week
  const when = date ?? (week ? 'w' + week : 'undated')
  const id = deadline.courseId + ':' + JSON.stringify(key) + ':' + when

  if (existing) {
    Object.assign(existing, { date, week, id, weight: existing.weight ?? deadline.weight })
  } else {
    const item = { ...deadline, id }
    items.push(item)
    matching.push(item)
    byTitle.set(key, matching)
  }
}

export function parseSyllabus(text: string, options: ParseOptions): ParseResult {
  const rows = normalizeLines(text)
  const { start, reference } = termReference(rows, options.termStart)
  const items: Deadline[] = []
  const byTitle = new Map<string, Deadline[]>()
  const context: ScheduleContext = { date: null, week: null }
  const courseName = options.courseName.trim().toLowerCase()

  for (const row of rows) {
    const cells = tableCells(row)
    const tableHeading = cells.length > 1 && cells.every((cell) => TABLE_HEADING.test(cell))
    if (row.toLowerCase() === courseName || SECTION.test(row) || tableHeading) {
      context.date = null
      context.week = null
      continue
    }

    const rowWeek = readWeek(row)
    const weekHeading = WEEK_HEADING.test(row)
    if (weekHeading) {
      context.week = rowWeek
      context.date = null
    }

    const rowDates = candidatesIn(row)
    const rowsForAssessments = splitCells(row, cells)
    const entries = rowsForAssessments.flatMap(splitPhrases)
    if (!entries.length) {
      const firstCell = cells[0] ?? ''
      const heading = isMetadata(row) ? row : isMetadata(firstCell) ? firstCell : ''
      const headingDates = candidatesIn(heading)
      if (WEEK_OF.test(row) && rowDates.length === 1) {
        const date = dateForEntry(row, rowDates, reference)
        context.week = date ? weekForDate(date, start) : null
      } else if (headingDates.length && (!weekHeading || WEEKDAY_PATTERN.test(heading))) {
        context.date = dateForEntry(heading, headingDates, reference)
        context.week = rowWeek ?? (context.date ? weekForDate(context.date, start) : null)
      } else if (heading && !rowDates.length && WEEKDAY_PATTERN.test(heading)) {
        context.date = dateForWeekday(heading, context.week, start)
      }
      continue
    }

    const leadingDate = rowDates.length > 0 && isMetadata(row.slice(0, rowDates[0].index))
    if (context.date && leadingDate && dateForEntry(row, rowDates, reference) !== context.date) {
      context.date = null
      context.week = rowWeek
    }

    const trailingListDate = rowsForAssessments.length === 1 && !/[;•●]/.test(row)
      && candidatesIn(entries[entries.length - 1]).length === 1
    const sharedDate = entries.length > 1 && rowDates.length === 1 && (leadingDate || trailingListDate)
      ? dateForEntry(row, rowDates, reference)
      : null
    const sharedWeek = sharedDate ? weekForDate(sharedDate, start) : null

    for (const entry of entries) {
      const dates = candidatesIn(entry)
      const title = cleanTitle(entry, dates)
      const week = readWeek(entry) ?? rowWeek
      if (!title || (!dates.length && !week && !DUE_PATTERN.test(entry) && PLURAL_CATEGORY.test(title)
        && (WEIGHT_PATTERN.test(entry) || (!context.week && !context.date)))) continue
      if (!DUE_PATTERN.test(entry) && START_PATTERN.test(entry) && dates.length) continue

      const hasScheduleSignal = dates.length || week || context.date || WEIGHT_PATTERN.test(entry)
      const looksLikeProse = /[.!?](?:\s|$)/.test(title) || title.split(/\s+/).length > 12
      if (!hasScheduleSignal && looksLikeProse) continue

      const relativeWeek = /\b(?:next|following|previous|last)\s+week\b/i.test(entry)
      const uncertain = relativeWeek || UNRESOLVED_DATE.test(entry)
      const inheritedWeek = uncertain ? context.week : sharedWeek ?? context.week
      const effectiveWeek = week ?? (relativeWeek ? null : inheritedWeek)
      let date = dateForEntry(entry, dates, reference)
      if (!date && !uncertain) {
        const weekdayDate = dateForWeekday(entry, effectiveWeek, start)
        if (!dates.length) date = weekdayDate ?? sharedDate ?? context.date
        else if (weekdayDate && !candidatesIn(entry.replace(DATE_RANGE_PATTERN, '')).length) date = weekdayDate
      }
      const weightCandidate = Number(WEIGHT_PATTERN.exec(entry)?.[1])
      const weight = weightCandidate >= 0 && weightCandidate <= 100 ? weightCandidate : null
      addDeadline(byTitle, items, {
        courseId: options.courseId,
        title,
        kind: classify(title),
        date,
        week: week ?? (date ? weekForDate(date, start) : null) ?? effectiveWeek,
        weight,
      })
    }
  }

  const undated = items.filter((item) => !item.date && !item.week).length
  const warnings: string[] = []
  if (!items.length) warnings.push('No assignments, exams, quizzes, or projects could be identified.')
  else if (undated) warnings.push(undated + (undated === 1
    ? ' item has no resolved date or week. Check the syllabus and term start.'
    : ' items have no resolved date or week. Check the syllabus and term start.'))

  return { items, warnings, termStart: start ? calendarKey(start) : null }
}
