import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import DeadlineEditor from './DeadlineEditor'
import DeadlineFilters from './DeadlineFilters'
import PlanInsights from './PlanInsights'
import { MAX_AI_CHARACTERS } from './lib/ai-contract'
import { addCalendarDays, calendarKey, mondayOf } from './lib/calendar'
import { calendarDate, localCalendarDay, monthDay, weekday, weekRange } from './lib/format-date'
import { createCalendar } from './lib/ics'
import {
  MAX_SYLLABUS_CHARACTERS,
  readSyllabusFile,
  SAMPLE_COURSES,
  SAMPLE_TERM_START,
} from './lib/import-syllabus'
import { mergeDeadlines } from './lib/merge-deadlines'
import { checkAiAvailability, extractWithAi } from './lib/optional-ai'
import { parseSyllabus } from './lib/parser'
import type { Deadline } from './lib/parser'
import { emptyPlanFilters, filterPlanDeadlines, kindLabels } from './lib/plan-filters'
import { addPlanDeadline, editStoredPlan, groupByWeek, loadPlan, removePlanEntries, restorePlanEntries, reviseDeadline, subscribeToPlan } from './lib/planner'
import type { Course, DeadlineChanges, DeadlineFields, PlanRemoval, PlanState } from './lib/planner'

const sampleCourseIds = new Set(SAMPLE_COURSES.map(({ name }) => `sample:${name}`))

function extractCourse(id: string, name: string, text: string, termStart: string): Course {
  const parsed = parseSyllabus(text, { courseId: id, courseName: name, termStart })
  return { id, name, termStart: parsed.termStart ?? '', items: parsed.items, warnings: parsed.warnings }
}

function shiftSample(course: Course, termStart: string): Course {
  const days = (calendarDate(termStart).getTime() - calendarDate(SAMPLE_TERM_START).getTime()) / 86_400_000
  const items = course.items.map((item) => ({
    ...item,
    date: item.date ? calendarKey(addCalendarDays(calendarDate(item.date), days)) : null,
  }))
  return { ...course, termStart, items }
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

function withCompletionIntents(plan: PlanState, intents: ReadonlyMap<string, { checked: boolean }>): PlanState {
  if (!intents.size) return plan

  const completed = new Set(plan.completed)
  for (const [id, { checked }] of intents) {
    if (!plan.courses.some((course) => course.items.some((item) => item.id === id))) continue
    if (checked) completed.add(id)
    else completed.delete(id)
  }
  return { ...plan, completed: [...completed] }
}

function CourseDot({ index }: { index: number }) {
  return <span aria-hidden="true" className={`course-dot course-dot--${index % 5}`} />
}

function DeadlineRow({
  item,
  course,
  courseIndex,
  anchorId,
  completed,
  onToggle,
  onEdit,
}: {
  item: Deadline
  course: Course
  courseIndex: number
  anchorId: string
  completed: boolean
  onToggle: (checked: boolean) => void
  onEdit: () => void
}) {
  const date = item.date ? calendarDate(item.date) : null

  return (
    <li id={anchorId} tabIndex={-1} className={`deadline-row${completed ? ' is-complete' : ''}`}>
      <div className="deadline-date">
        {date ? (
          <time dateTime={item.date ?? undefined}>
            <span>{weekday.format(date)}</span>
            <strong>{monthDay.format(date)}</strong>
          </time>
        ) : (
          <span>{item.week ? `Course week ${item.week}` : 'Date TBD'}</span>
        )}
      </div>
      <label className="deadline-check">
        <input
          type="checkbox"
          checked={completed}
          onChange={(event) => onToggle(event.currentTarget.checked)}
          aria-label={`${item.title}, ${course.name}${date ? `, ${monthDay.format(date)}` : ''}`}
        />
        <span className="deadline-detail">
          <strong className="deadline-title">{item.title}</strong>
          <span className="deadline-course"><CourseDot index={courseIndex} />{course.name}</span>
        </span>
      </label>
      <div className="deadline-meta">
        <span className={`kind kind--${item.kind}`}>{kindLabels[item.kind]}</span>
        {item.weight !== null && <span className="weight" title="Share of the course grade">{item.weight}%</span>}
        <button className="quiet-button deadline-edit" type="button" id={`${anchorId}-edit`} aria-label={`Edit ${item.title}, ${course.name}`} onClick={onEdit}>Edit</button>
      </div>
    </li>
  )
}

export default function App() {
  const [plan, setPlan] = useState(loadPlan)
  const currentPlan = useRef(plan)
  const pendingChecks = useRef(new Map<string, { checked: boolean }>())
  const [activeCourse, setActiveCourse] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(plan.courses.length === 0)
  const [courseName, setCourseName] = useState('')
  const [termStart, setTermStart] = useState('')
  const [source, setSource] = useState('')
  const [fileName, setFileName] = useState('')
  const [pending, setPending] = useState<'file' | 'sample' | 'ai' | null>(null)
  const [aiAvailable, setAiAvailable] = useState(false)
  const [useAi, setUseAi] = useState(false)
  const [formError, setFormError] = useState('')
  const [sampleError, setSampleError] = useState('')
  const [storageError, setStorageError] = useState(false)
  const [pendingWrites, setPendingWrites] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const [exportNotice, setExportNotice] = useState('')
  const [today, setToday] = useState(localCalendarDay)
  const [editor, setEditor] = useState<{ mode: 'edit'; item: Deadline; course: string } | { mode: 'add' } | null>(null)
  const [filters, setFilters] = useState(emptyPlanFilters)
  const [lastRemoval, setLastRemoval] = useState<{ before: PlanState; selection: PlanRemoval; message: string } | null>(null)
  const importHeading = useRef<HTMLHeadingElement>(null)
  const planHeading = useRef<HTMLHeadingElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const completedFilter = useRef<HTMLInputElement>(null)
  const undoButton = useRef<HTMLButtonElement>(null)
  const addDeadlineButton = useRef<HTMLButtonElement>(null)

  const courseById = new Map(plan.courses.map((course) => [course.id, course]))
  const courseNames = new Map(plan.courses.map((course) => [course.id, course.name]))
  const courseIndexes = new Map(plan.courses.map((course, index) => [course.id, index]))
  const visibleCourses = activeCourse ? plan.courses.filter((course) => course.id === activeCourse) : plan.courses
  const items = visibleCourses.flatMap((course) => course.items)
  const completed = new Set(plan.completed)
  const hasFilters = Boolean(filters.search.trim() || filters.kind !== 'all' || filters.dateRange !== 'all' || filters.hideCompleted)
  const shownItems = hasFilters ? filterPlanDeadlines(items, filters, courseNames, completed, today) : items
  const termStarts = new Map(visibleCourses.map((course) => [course.id, course.termStart]))
  const weeks = groupByWeek(shownItems, termStarts)
  const datedIds = new Set(weeks.flatMap((week) => week.items.map((item) => item.id)))
  const itemIndices = new Map(items.map((item, index) => [item.id, index]))
  const unscheduled = shownItems.filter((item) => !datedIds.has(item.id))
  const done = items.filter((item) => completed.has(item.id)).length
  const currentMonday = mondayOf(calendarDate(today))
  const currentWeek = calendarKey(currentMonday)
  const sampleLoaded = plan.courses.some(({ id }) => sampleCourseIds.has(id))

  useEffect(() => {
    if (!exportNotice) return
    const timer = window.setTimeout(() => setExportNotice(''), 5000)
    return () => window.clearTimeout(timer)
  }, [exportNotice])

  useEffect(() => {
    const refreshDay = () => setToday(localCalendarDay())
    const timer = window.setInterval(refreshDay, 60_000)
    window.addEventListener('focus', refreshDay)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshDay)
    }
  }, [])

  useEffect(() => {
    if (!importOpen) return
    const controller = new AbortController()
    void checkAiAvailability(controller.signal).then((available) => {
      if (!controller.signal.aborted) setAiAvailable(available)
    })
    return () => controller.abort()
  }, [importOpen])

  useEffect(() => subscribeToPlan((latest) => {
    currentPlan.current = latest
    setPlan(withCompletionIntents(latest, pendingChecks.current))
    setActiveCourse((selected) => latest.courses.some((course) => course.id === selected) ? selected : null)
  }), [])

  function deadlineId(id: string) {
    return `deadline-${itemIndices.get(id)}`
  }

  async function updatePlan(edit: (latest: PlanState) => PlanState) {
    setPendingWrites((count) => count + 1)
    try {
      const result = await editStoredPlan(() => currentPlan.current, edit)
      const { plan: updated, saved } = result
      currentPlan.current = updated
      setPlan(withCompletionIntents(updated, pendingChecks.current))
      setStorageError(!saved)
      return result
    } finally {
      setPendingWrites((count) => count - 1)
    }
  }

  function showImport() {
    setImportOpen(true)
    requestAnimationFrame(() => importHeading.current?.focus())
  }

  function closeImport() {
    setImportOpen(false)
    addButton.current?.focus()
  }

  async function loadSamples() {
    setPending('sample')
    setSampleError('')
    try {
      const courses = await Promise.all(SAMPLE_COURSES.map(async ({ name, path }) => {
        const response = await fetch(path)
        if (!response.ok) throw new Error('The sample could not be loaded. Please try again.')
        const course = extractCourse(`sample:${name}`, name, await response.text(), SAMPLE_TERM_START)
        if (!course.items.length) throw new Error('The sample could not be read. Please try again.')
        return course
      }))
      const sampleWeek = calendarKey(mondayOf(calendarDate(localCalendarDay())))
      await updatePlan((latest) => {
        const existingIds = new Set(latest.courses.map((course) => course.id))
        const existingSample = latest.courses.find((course) => course.id.startsWith('sample:'))
        const firstMonday = existingSample?.termStart || sampleWeek
        const additions = courses.filter((course) => !existingIds.has(course.id))
          .map((course) => shiftSample(course, firstMonday))
        return { ...latest, courses: [...latest.courses, ...additions] }
      })
      setActiveCourse(null)
      if (!source.trim() && !courseName.trim()) setImportOpen(false)
      setAnnouncement('Sample plan loaded with three courses.')
      requestAnimationFrame(() => planHeading.current?.focus())
    } catch {
      setSampleError('The sample could not be loaded. Please try again.')
    } finally {
      setPending(null)
    }
  }

  async function uploadFile(event: ChangeEvent<HTMLInputElement>) {
    const { files } = event.currentTarget
    const file = files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    setPending('file')
    setFormError('')
    try {
      setSource(await readSyllabusFile(file))
      setFileName(file.name)
      setAnnouncement('File loaded. Choose Add to plan to extract deadlines.')
    } catch (error) {
      setFormError(errorMessage(error, 'This file could not be read. Try pasting the syllabus text.'))
    } finally {
      setPending(null)
    }
  }

  async function addCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = courseName.trim()
    if (!name || !source.trim()) {
      setFormError('Enter a course name and paste or upload a syllabus.')
      return
    }
    if (source.length > MAX_SYLLABUS_CHARACTERS) {
      setFormError('Keep each syllabus at 250,000 characters or fewer.')
      return
    }

    const id = crypto.randomUUID()
    let course = extractCourse(id, name, source, termStart)
    if (aiAvailable && useAi && source.length <= MAX_AI_CHARACTERS) {
      setFormError('')
      setPending('ai')
      const inferred = await extractWithAi(source, course.termStart)
      setPending(null)
      if (inferred) {
        course = {
          ...course,
          items: mergeDeadlines(course.items, inferred, id, course.termStart),
          warnings: ['AI helped review this syllabus. Verify suggested deadlines against the source.'],
        }
      }
    }
    if (!course.items.length) {
      setFormError('No deadlines found. Try pasting the schedule section with assignment or exam names and their dates or week numbers.')
      return
    }

    await updatePlan((latest) => ({ ...latest, courses: [...latest.courses, course] }))
    setActiveCourse(null)
    setCourseName('')
    setTermStart('')
    setSource('')
    setFileName('')
    setUseAi(false)
    setFormError('')
    setImportOpen(false)
    setAnnouncement(`${course.items.length} deadlines added for ${course.name}.`)
    requestAnimationFrame(() => planHeading.current?.focus())
  }

  function exportCalendar() {
    const count = shownItems.filter((item) => item.date !== null).length
    const file = new Blob([createCalendar(shownItems, courseNames)], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = 'duemap.ics'
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setExportNotice(`Exported ${count} dated ${count === 1 ? 'item' : 'items'} from this view.`)
  }

  function setItemCompletion(id: string, checked: boolean) {
    const intent = { checked }
    const edit = new Map([[id, intent]])
    pendingChecks.current.set(id, intent)
    setPlan(withCompletionIntents(currentPlan.current, pendingChecks.current))
    if (checked && (filters.hideCompleted || filters.dateRange === 'overdue') && document.getElementById(deadlineId(id))?.contains(document.activeElement)) {
      completedFilter.current?.focus()
    }

    void updatePlan((latest) => withCompletionIntents(latest, edit)).finally(() => {
      if (pendingChecks.current.get(id) === intent) {
        pendingChecks.current.delete(id)
        setPlan(withCompletionIntents(currentPlan.current, pendingChecks.current))
      }
    })
  }

  async function removeEntries(selection: PlanRemoval, message: string) {
    const { before, plan: updated } = await updatePlan((latest) => removePlanEntries(latest, selection))
    if (before === updated) {
      setAnnouncement('This item has already been removed.')
      return
    }
    setLastRemoval({ before, selection, message })
    setActiveCourse((selected) => updated.courses.some(({ id }) => id === selected) ? selected : null)
    if (!updated.courses.length) setImportOpen(true)
    setAnnouncement(message + ' Undo is available.')
    if ('courseIds' in selection) requestAnimationFrame(() => undoButton.current?.focus())
  }

  async function undoRemove() {
    if (!lastRemoval) return
    const { before, selection } = lastRemoval
    const result = await updatePlan((latest) => restorePlanEntries(latest, before, selection))
    if (!result.before.courses.length && result.plan.courses.length && !source.trim() && !courseName.trim()) setImportOpen(false)
    setLastRemoval(null)
    setAnnouncement(result.before === result.plan ? 'There is nothing to restore.' : 'Removal undone.')
    requestAnimationFrame(() => planHeading.current?.focus())
  }

  async function saveDeadline(item: Deadline, changes: DeadlineChanges) {
    await updatePlan((latest) => reviseDeadline(latest, item, changes))
    const updated = currentPlan.current.courses.some((course) => course.items.some(({ id }) => id === item.id))
    setAnnouncement(updated ? `${changes.title ?? item.title} updated.` : `${item.title} is no longer in the plan.`)
  }

  async function saveNewDeadline(fields: DeadlineFields, courseId: string, name: string) {
    const newCourse = courseId ? null : { id: crypto.randomUUID(), name, termStart: '', items: [], warnings: [] }
    const item = { ...fields, id: crypto.randomUUID(), courseId: newCourse?.id ?? courseId }
    const result = await updatePlan((latest) => {
      const plan = newCourse && !latest.courses.some(({ id }) => id === newCourse.id)
        ? { ...latest, courses: [...latest.courses, newCourse] }
        : latest
      return addPlanDeadline(plan, item)
    })
    if (result.before === result.plan) return false

    setActiveCourse((selected) => selected ? item.courseId : null)
    if (!result.before.courses.length && !source.trim() && !courseName.trim()) setImportOpen(false)
    setAnnouncement(`${fields.title} added.`)
    return true
  }

  function closeDeadlineEditor(item?: Deadline) {
    setEditor(null)
    requestAnimationFrame(() => {
      if (!item) {
        (addDeadlineButton.current ?? planHeading.current)?.focus()
        return
      }
      const exists = currentPlan.current.courses.some((course) => course.items.some(({ id }) => id === item.id))
      const editButton = exists ? document.getElementById(`${deadlineId(item.id)}-edit`) : null
      const target = editButton ?? (exists ? null : undoButton.current) ?? planHeading.current
      target?.focus()
    })
  }

  function renderDeadline(item: Deadline) {
    const course = courseById.get(item.courseId)
    if (!course) return null
    return (
      <DeadlineRow
        key={item.id}
        item={item}
        course={course}
        courseIndex={courseIndexes.get(course.id) ?? 0}
        anchorId={deadlineId(item.id)}
        completed={completed.has(item.id)}
        onToggle={(checked) => setItemCompletion(item.id, checked)}
        onEdit={() => setEditor({ mode: 'edit', item, course: course.name })}
      />
    )
  }

  return (
    <div className="app">
      <a href="#main" className="skip-link">Skip to weekly plan</a>
      <aside className="sidebar" aria-label="Course navigation">
        <div className="sidebar-top">
          <div className="brand">
            <img src={`${import.meta.env.BASE_URL}duemap.svg`} alt="" width="38" height="38" />
            <span>DueMap</span>
          </div>
          <button
            className="button add-button"
            type="button"
            onClick={showImport}
            aria-expanded={importOpen}
            aria-controls="syllabus-import"
            ref={addButton}
          >
            <span aria-hidden="true" className="add-sign">+</span> Add a syllabus
          </button>
        </div>
        {!!plan.courses.length && (
          <nav aria-label="Filter by course" className="course-nav">
            <p className="course-nav-label">Courses</p>
            <ul>
              <li>
                <button type="button" aria-pressed={activeCourse === null} onClick={() => setActiveCourse(null)}>
                  <span className="all-courses" aria-hidden="true" />
                  <span>All courses</span>
                  <span className="course-count">{plan.courses.length}</span>
                </button>
              </li>
              {plan.courses.map((course, index) => (
                <li key={course.id}>
                  <button type="button" aria-pressed={activeCourse === course.id} onClick={() => setActiveCourse(course.id)}>
                    <CourseDot index={index} />
                    <span>{course.name}</span>
                    <span className="course-count">{course.items.length}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {!!plan.courses.length && !storageError && (
          <p className="device-note" data-saving={pendingWrites > 0}>
            <span aria-hidden="true" />{pendingWrites > 0 ? 'Saving…' : 'Saved in this browser'}
          </p>
        )}
      </aside>

      <main className="main" id="main">
        <div className="main-inner">
          <header className="page-head">
            <div>
              <p className="week-stamp"><time dateTime={currentWeek}>{weekRange.formatRange(currentMonday, addCalendarDays(currentMonday, 6))}</time></p>
              <h1 ref={planHeading} tabIndex={-1}>Your weekly plan.</h1>
              {!plan.courses.length && <p>See deadlines across all your courses, week by week.</p>}
            </div>
            <button
              className={`button ${sampleLoaded ? 'export-button' : 'sample-button'}`}
              type="button"
              disabled={pending !== null || pendingWrites > 0}
              onClick={sampleLoaded
                ? () => void removeEntries({ courseIds: sampleCourseIds }, 'Sample courses removed.')
                : loadSamples}
            >
              {pending === 'sample' ? 'Loading sample…' : sampleLoaded ? 'Remove sample' : 'Try a sample'}
            </button>
          </header>

          <div className="screen-reader-only" role="status">{announcement}</div>
          {sampleError && <p className="notice notice--error" role="alert">{sampleError}</p>}
          {storageError && <p className="notice notice--error" role="alert">Browser storage is unavailable. Changes will last until you close or reload this page.</p>}

          <section className="import-panel" aria-labelledby="import-title" id="syllabus-import" hidden={!importOpen}>
            <div className="import-head">
              <div>
                <h2 id="import-title" tabIndex={-1} ref={importHeading}>Add a syllabus</h2>
                <p>Paste the schedule or upload a PDF or text file. Add another syllabus for each course.</p>
              </div>
              {!!plan.courses.length && (
                <button className="quiet-button" type="button" onClick={closeImport}>Close</button>
              )}
            </div>
            <form onSubmit={addCourse}>
              <div className="field-grid">
                <label className="field">
                  <span>Course name</span>
                  <input value={courseName} onChange={(event) => setCourseName(event.target.value)} placeholder="e.g. Systems Design" maxLength={90} disabled={pending === 'ai'} required />
                </label>
                <label className="field">
                  <span>First day of term <small>Optional</small></span>
                  <input type="date" min="1900-01-01" max="2199-12-31" value={termStart} onChange={(event) => setTermStart(event.target.value)} aria-describedby="term-help" disabled={pending === 'ai'} />
                </label>
              </div>
              <p className="field-hint" id="term-help">A term start helps place week numbers and dates without a year.</p>
              <label className="field syllabus-field">
                <span>Syllabus text</span>
                <textarea
                  value={source}
                  onChange={(event) => setSource(event.target.value)}
                  placeholder={'Week 1\nJan 15: Assignment 1 due (10%)\nJan 22: Quiz 1'}
                  maxLength={MAX_SYLLABUS_CHARACTERS}
                  rows={5}
                  readOnly={pending === 'file' || pending === 'ai'}
                />
              </label>
              {aiAvailable && (
                <div className="ai-option">
                  <label>
                    <input
                      type="checkbox"
                      checked={useAi && source.length <= MAX_AI_CHARACTERS}
                      disabled={pending !== null || source.length > MAX_AI_CHARACTERS}
                      onChange={(event) => setUseAi(event.target.checked)}
                      aria-describedby="ai-help"
                    />
                    Use AI extraction for this syllabus
                  </label>
                  <p id="ai-help">
                    {source.length > MAX_AI_CHARACTERS
                      ? 'AI extraction supports up to 20,000 characters. This syllabus will be processed locally.'
                      : 'This sends the syllabus text to the AI provider. Remove personal details before continuing.'}
                  </p>
                </div>
              )}
              {formError && <p className="notice notice--error" role="alert">{formError}</p>}
              <div className="form-actions">
                <div className="upload">
                  <label className="button upload-button">
                    <input type="file" accept=".pdf,.txt,.text,.md,application/pdf,text/plain,text/markdown" disabled={pending !== null} onChange={uploadFile} />
                    {pending === 'file' ? 'Reading file…' : 'Upload PDF or text'}
                  </label>
                  {fileName && <span className="file-name" title={fileName}>{fileName}</span>}
                </div>
                <button className="button button-primary" type="submit" disabled={pending !== null}>
                  {pending === 'ai' ? 'Extracting…' : 'Add to plan'}
                </button>
              </div>
            </form>
          </section>

          {!plan.courses.length ? (
            <div className="empty-plan">
              <div className="calendar-mark" aria-hidden="true"><span /><span /><span /><span /><span /></div>
              <div>
                <strong>Your deadlines will appear here</strong>
                <p>Import a syllabus or try the sample to see a week with overlapping deadlines.</p>
                <button className="quiet-button empty-add" ref={addDeadlineButton} type="button" onClick={() => setEditor({ mode: 'add' })}>Add a deadline</button>
              </div>
            </div>
          ) : (
            <section aria-labelledby="deadlines-title" className="plan">
              <PlanInsights items={shownItems} weeks={weeks} completed={completed} courseNames={courseNames} today={today} deadlineId={deadlineId} />
              <div className="plan-head">
                <div>
                  <h2 id="deadlines-title">{activeCourse ? courseById.get(activeCourse)?.name : 'All deadlines'}</h2>
                  <p>{hasFilters
                    ? `Showing ${shownItems.length} of ${items.length} deadlines`
                    : `${items.length} ${items.length === 1 ? 'item' : 'items'}${activeCourse === null ? ` across ${visibleCourses.length} ${visibleCourses.length === 1 ? 'course' : 'courses'}` : ''}`}</p>
                </div>
                <div className="progress">
                  <label htmlFor="completion-progress">{done} of {items.length} done</label>
                  <progress id="completion-progress" max={items.length || 1} value={done} />
                </div>
                <div className="plan-actions">
                  <button className="button add-deadline-button" ref={addDeadlineButton} type="button" onClick={() => setEditor({ mode: 'add' })}>Add a deadline</button>
                  <button className="button export-button" type="button" disabled={!shownItems.some((item) => item.date !== null)} onClick={exportCalendar}>
                    <span className="download-icon" aria-hidden="true">↓</span> Export calendar
                  </button>
                  {activeCourse && (
                    <button className="quiet-button remove-button" type="button" disabled={pendingWrites > 0} onClick={() => {
                      const course = courseById.get(activeCourse)
                      if (course) void removeEntries({ courseIds: new Set([course.id]) }, `${course.name} removed.`)
                    }}>Remove course</button>
                  )}
                </div>
              </div>
              <DeadlineFilters
                filters={filters}
                hasFilters={hasFilters}
                currentWeekId={weeks.some(({ start }) => start === currentWeek) ? `week-${currentWeek}` : null}
                completedFilter={completedFilter}
                onChange={setFilters}
              />
              <div className="export-feedback" role="status">{exportNotice && <p>{exportNotice}</p>}</div>
              {visibleCourses.some(({ warnings }) => warnings.length > 0) && (
                <details className="review-notes">
                  <summary>Original extraction notes</summary>
                  <ul>
                    {visibleCourses.filter(({ warnings }) => warnings.length > 0).map((course) => (
                      <li key={course.id}><strong>{course.name}</strong>
                        <ul>{course.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              <div className="week-list">
                {shownItems.length === 0 && (
                  <p className="empty-week">{items.length ? 'No deadlines match these filters.' : 'There are no deadlines in this view.'}</p>
                )}
                {weeks.map((week) => (
                  <section className={`week${week.start === currentWeek ? ' week--current' : ''}`} key={week.start} id={`week-${week.start}`} tabIndex={-1}>
                    <div className="week-head">
                      <h3>{weekRange.formatRange(calendarDate(week.start), calendarDate(week.end))}{week.start === currentWeek && <span>This week</span>}</h3>
                      <span>{week.items.length} {week.items.length === 1 ? 'item' : 'items'}</span>
                    </div>
                    <ul className="deadline-list">{week.items.map(renderDeadline)}</ul>
                  </section>
                ))}
                {unscheduled.length > 0 && (
                  <section className="week unscheduled">
                    <div className="week-head"><h3>Needs a date</h3><span>{unscheduled.length} {unscheduled.length === 1 ? 'item' : 'items'}</span></div>
                    <ul className="deadline-list">{unscheduled.map(renderDeadline)}</ul>
                  </section>
                )}
              </div>
            </section>
          )}
        </div>
      </main>
      {lastRemoval && (
        <div className="undo-banner">
          <p>{lastRemoval.message}</p>
          <button className="quiet-button" type="button" ref={undoButton} disabled={pendingWrites > 0} onClick={undoRemove}>Undo</button>
          <button className="quiet-button undo-dismiss" type="button" aria-label="Dismiss removal message" onClick={() => {
            setLastRemoval(null)
            planHeading.current?.focus()
          }}>×</button>
        </div>
      )}
      {editor?.mode === 'edit' && (
        <DeadlineEditor
          mode="edit"
          item={editor.item}
          course={editor.course}
          onSave={(changes) => saveDeadline(editor.item, changes)}
          onRemove={() => removeEntries({ courseId: editor.item.courseId, deadlineId: editor.item.id }, `${editor.item.title} removed.`)}
          onClose={() => closeDeadlineEditor(editor.item)}
        />
      )}
      {editor?.mode === 'add' && (
        <DeadlineEditor mode="add" courses={plan.courses} activeCourse={activeCourse} onAdd={saveNewDeadline} onClose={() => closeDeadlineEditor()} />
      )}
    </div>
  )
}
