import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { parseCalendarDate } from './lib/calendar'
import type { Deadline } from './lib/parser'
import type { DeadlineChanges } from './lib/planner'

interface DeadlineEditorProps {
  item: Deadline
  course: string
  onSave: (changes: DeadlineChanges) => Promise<void>
  onRemove: () => Promise<void>
  onClose: () => void
}

export default function DeadlineEditor({ item, course, onSave, onRemove, onClose }: DeadlineEditorProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [date, setDate] = useState(item.date ?? '')
  const [weight, setWeight] = useState(item.weight?.toString() ?? '')
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState('')
  const busy = saving || removing

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return

    const nextDate = date || null
    const nextWeight = weight === '' ? null : Number(weight)
    if (nextDate && !parseCalendarDate(nextDate)) {
      setError('Enter a valid due date.')
      return
    }
    if (nextWeight !== null && (!Number.isFinite(nextWeight) || nextWeight < 0 || nextWeight > 100)) {
      setError('Enter a grade weight from 0 to 100.')
      return
    }

    const changes: DeadlineChanges = {}
    if (nextDate !== item.date) changes.date = nextDate
    if (nextWeight !== item.weight) changes.weight = nextWeight

    setSaving(true)
    setError('')
    try {
      if (Object.keys(changes).length) await onSave(changes)
      dialog.current?.close()
    } catch {
      setError('The deadline could not be updated. Try again.')
      setSaving(false)
    }
  }

  async function remove() {
    setRemoving(true)
    setError('')
    try {
      await onRemove()
      dialog.current?.close()
    } catch {
      setError('The deadline could not be removed. Try again.')
      setRemoving(false)
    }
  }

  return (
    <dialog
      className="deadline-editor"
      ref={dialog}
      aria-labelledby="deadline-edit-title"
      aria-describedby="deadline-edit-item"
      onClose={onClose}
      onCancel={(event) => { if (busy) event.preventDefault() }}
    >
      <h2 id="deadline-edit-title">Edit deadline</h2>
      <p id="deadline-edit-item"><strong>{item.title}</strong> · {course}</p>
      <form onSubmit={submit}>
        <div className="field-grid">
          <label className="field">
            <span>Due date</span>
            <input type="date" min="0001-01-01" max="9999-12-31" value={date} onChange={(event) => setDate(event.target.value)} readOnly={busy} />
          </label>
          <label className="field">
            <span>Grade weight (%)</span>
            <input type="number" min="0" max="100" step="any" value={weight} onChange={(event) => setWeight(event.target.value)} readOnly={busy} />
          </label>
        </div>
        <p className="field-hint">Leave a field blank if it’s unknown.</p>
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="quiet-button remove-button" type="button" disabled={busy} onClick={remove}>{removing ? 'Removing…' : 'Remove deadline'}</button>
          <div className="editor-actions">
            <button className="quiet-button" type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
            <button className="button button-primary" type="submit" disabled={busy}>{saving ? 'Saving…' : 'Save changes'}</button>
          </div>
        </div>
      </form>
    </dialog>
  )
}
