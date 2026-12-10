import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { parseCalendarDate } from './lib/calendar'
import { kindLabels } from './lib/plan-filters'
import type { Deadline } from './lib/parser'
import type { Course, DeadlineFields, DeadlineChanges } from './lib/planner'

type DeadlineEditorProps = { onClose: () => void } & (
  | {
    mode: 'edit'
    item: Deadline
    course: string
    onSave: (changes: DeadlineChanges) => Promise<void>
    onRemove: () => Promise<void>
  }
  | {
    mode: 'add'
    courses: readonly Course[]
    activeCourse: string | null
    onAdd: (fields: DeadlineFields, courseId: string, courseName: string) => Promise<boolean>
  }
)

export default function DeadlineEditor(props: DeadlineEditorProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const item = props.mode === 'edit' ? props.item : null
  const [title, setTitle] = useState(item?.title ?? '')
  const [kind, setKind] = useState<Deadline['kind']>(item?.kind ?? 'assignment')
  const [date, setDate] = useState(item?.date ?? '')
  const [weight, setWeight] = useState(item?.weight?.toString() ?? '')
  const [course, setCourse] = useState(props.mode === 'add' ? props.activeCourse ?? props.courses[0]?.id ?? '' : '')
  const [newCourse, setNewCourse] = useState('')
  const [pending, setPending] = useState<'save' | 'remove' | null>(null)
  const [error, setError] = useState('')
  const selectedCourse = props.mode === 'add' && props.courses.some(({ id }) => id === course) ? course : ''

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const fields: DeadlineFields = {
      title: title.trim(),
      kind,
      date: date || null,
      weight: weight === '' ? null : Number(weight),
    }
    if (!fields.title) {
      setError('Enter a deadline title.')
      return
    }
    if (fields.date && !parseCalendarDate(fields.date)) {
      setError('Enter a valid due date.')
      return
    }
    if (fields.weight !== null && (!Number.isFinite(fields.weight) || fields.weight < 0 || fields.weight > 100)) {
      setError('Enter a grade weight from 0 to 100.')
      return
    }
    if (props.mode === 'add' && !selectedCourse && !newCourse.trim()) {
      setError('Enter a name for the new course.')
      return
    }

    setPending('save')
    setError('')
    try {
      if (props.mode === 'edit') {
        const changes: DeadlineChanges = {}
        if (fields.title !== props.item.title) changes.title = fields.title
        if (fields.kind !== props.item.kind) changes.kind = fields.kind
        if (fields.date !== props.item.date) changes.date = fields.date
        if (fields.weight !== props.item.weight) changes.weight = fields.weight
        if (Object.keys(changes).length) await props.onSave(changes)
      } else if (!await props.onAdd(fields, selectedCourse, newCourse.trim())) {
        setCourse('')
        setError('That course was removed. Choose another course or create one.')
        setPending(null)
        return
      }
      dialog.current?.close()
    } catch {
      setError('The deadline could not be saved. Try again.')
      setPending(null)
    }
  }

  async function remove() {
    if (props.mode !== 'edit') return
    setPending('remove')
    setError('')
    try {
      await props.onRemove()
      dialog.current?.close()
    } catch {
      setError('The deadline could not be removed. Try again.')
      setPending(null)
    }
  }

  return (
    <dialog
      className="deadline-editor"
      ref={dialog}
      aria-labelledby="deadline-edit-title"
      aria-describedby={item ? 'deadline-edit-course' : undefined}
      onClose={props.onClose}
      onCancel={(event) => { if (pending) event.preventDefault() }}
    >
      <h2 id="deadline-edit-title">{item ? 'Edit deadline' : 'Add a deadline'}</h2>
      {props.mode === 'edit' && <p id="deadline-edit-course">{props.course}</p>}
      <form onSubmit={submit}>
        <label className="field">
          <span>Deadline title</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={Math.max(item?.title.length ?? 0, 180)} readOnly={pending !== null} />
        </label>
        <div className="field-grid">
          {props.mode === 'add' && props.courses.length > 0 && (
            <label className="field">
              <span>Course</span>
              <select value={selectedCourse} onChange={(event) => setCourse(event.target.value)} disabled={pending !== null}>
                {props.courses.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                <option value="">New course</option>
              </select>
            </label>
          )}
          <label className="field">
            <span>Assessment type</span>
            <select value={kind} onChange={(event) => setKind(event.target.value as Deadline['kind'])} disabled={pending !== null}>
              {Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        {props.mode === 'add' && !selectedCourse && (
          <label className="field">
            <span>New course name</span>
            <input value={newCourse} onChange={(event) => setNewCourse(event.target.value)} required maxLength={90} readOnly={pending !== null} />
          </label>
        )}
        <div className="field-grid">
          <label className="field">
            <span>Due date</span>
            <input type="date" min="0001-01-01" max="9999-12-31" value={date} onChange={(event) => setDate(event.target.value)} readOnly={pending !== null} />
          </label>
          <label className="field">
            <span>Grade weight (%)</span>
            <input type="number" min="0" max="100" step="any" value={weight} onChange={(event) => setWeight(event.target.value)} readOnly={pending !== null} />
          </label>
        </div>
        <p className="field-hint">Leave the date or grade weight blank if it’s unknown.</p>
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <div className="form-actions">
          {item && <button className="quiet-button remove-button" type="button" disabled={pending !== null} onClick={remove}>{pending === 'remove' ? 'Removing…' : 'Remove deadline'}</button>}
          <div className="editor-actions">
            <button className="quiet-button" type="button" disabled={pending !== null} onClick={() => dialog.current?.close()}>Cancel</button>
            <button className="button button-primary" type="submit" disabled={pending !== null}>{pending === 'save' ? 'Saving…' : item ? 'Save changes' : 'Add deadline'}</button>
          </div>
        </div>
      </form>
    </dialog>
  )
}
