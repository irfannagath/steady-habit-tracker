import { useState } from 'react'
import { write, type Habit } from './api'
import { DataState } from './InsightControls'
import { dayLabel, hourLabel, useData } from './insightData'

type Entry = { id: number; local_date: string; local_minute: number; quantity: number; note: string | null }
type Entries = { items: Entry[]; total: number }
const pageSize = 20

// Resolve a wall time in the tracker timezone, not the browser timezone.
// Try the offsets on both sides of a DST change and choose the earlier instant on a fold.
function wallTime(day: string, time: string, zone: string) {
  const wall = day + 'T' + time
  const utc = Date.parse(wall + 'Z')
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const format = (value: number) => formatter.format(value).replace(' ', 'T')
  for (const shift of [-86400000, 86400000]) {
    const sample = utc + shift
    const offset = Date.parse(format(sample) + 'Z') - sample
    const candidate = utc - offset
    if (format(candidate) === wall) return new Date(candidate).toISOString()
  }
  throw new Error('That local time does not exist. Choose a different time.')
}

export function EntryLog({ habit, day, today, zone, revision, onChange }: {
  habit: Habit; day?: string; today: string; zone: string; revision: number; onChange: () => Promise<unknown>
}) {
  const [offset, setOffset] = useState(0)
  const [editor, setEditor] = useState<Entry | 'new'>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const path = '/habits/' + habit.id + '/entries'
  const result = useData<Entries>(path + '?limit=' + pageSize + '&offset=' + offset + (day ? '&from=' + day + '&to=' + day : ''), revision)
  const entry = editor === 'new' ? undefined : editor

  async function mutate(action: () => Promise<unknown>, message: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      setEditor(undefined)
      setNotice(message)
      await onChange()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the change.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="insight-section">
    <div className="section-heading">
      <h2>{day ? dayLabel(day) : 'Entry log'}</h2>
      {!editor && (!day || day <= today) && <button disabled={busy} onClick={() => setEditor('new')}>Add entry</button>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {editor && <form className="insight-controls" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const date = String(form.get('date'))
      const time = String(form.get('time'))
      void mutate(() => {
        const changedTime = !entry || date !== entry.local_date || time !== hourLabel(entry.local_minute)
        return write(entry ? '/entries/' + entry.id : path, entry ? 'PATCH' : 'POST', {
          ...(changedTime ? { occurred_at: wallTime(date, time, zone) } : {}),
          quantity: habit.mode === 'once' ? 1 : Number(form.get('quantity')),
          note: form.get('note'),
        })
      }, entry ? 'Entry updated.' : 'Entry added.')
    }}>
      <label>Date <input name="date" type="date" required max={today} defaultValue={entry?.local_date ?? day ?? today} /></label>
      <label>Time ({zone}) <input name="time" type="time" required defaultValue={entry ? hourLabel(entry.local_minute) : '00:00'} /></label>
      {habit.mode === 'multiple' && <label>Quantity <input name="quantity" type="number" min="1" max="10000" required defaultValue={entry?.quantity ?? 1} /></label>}
      <label>Note <input name="note" maxLength={500} defaultValue={entry?.note ?? ''} /></label>
      <button className="primary" disabled={busy}>Save entry</button>
      <button type="button" disabled={busy} onClick={() => { setEditor(undefined); setError('') }}>Cancel</button>
    </form>}
    <DataState result={result}>{data => <>
      {data.items.length ? <ul className="ledger">{data.items.map(item => <li className="entry-row" key={item.id}>
        <span><strong>{day ? hourLabel(item.local_minute) : dayLabel(item.local_date) + ' · ' + hourLabel(item.local_minute)}</strong>{habit.mode === 'multiple' && ' · ' + item.quantity}{item.note && <small>{item.note}</small>}</span>
        <div className="row-actions">
          <button disabled={busy || !!editor} onClick={() => setEditor(item)}>Edit</button>
          <button className="danger" disabled={busy || !!editor} onClick={() => {
            if (!window.confirm('Delete this entry?')) return
            void mutate(async () => {
              await write('/entries/' + item.id, 'DELETE')
              if (data.items.length === 1) setOffset(Math.max(0, offset - pageSize))
            }, 'Entry deleted.')
          }}>Delete</button>
        </div>
      </li>)}</ul> : <p className="empty">No entries {day ? 'on this day' : 'yet'}.</p>}
      {(offset > 0 || data.total > pageSize) && <div className="insight-controls">
        <button disabled={!offset || busy || !!editor} onClick={() => setOffset(offset - pageSize)}>Previous</button>
        <span>{offset + 1}–{Math.min(offset + pageSize, data.total)} of {data.total}</span>
        <button disabled={offset + pageSize >= data.total || busy || !!editor} onClick={() => setOffset(offset + pageSize)}>Next</button>
      </div>}
    </>}</DataState>
  </section>
}
