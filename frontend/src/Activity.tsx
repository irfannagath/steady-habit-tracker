import { useEffect, useState } from 'react'
import { api, type Habit } from './api'

import { checkInLabel, heatLevel, weekdays } from './insightData'

type Day = { date: string; count: number }
type EntryPage = { items: { local_date: string; quantity: number }[]; total: number }
const dateLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })

function daysEnding(date: string): Day[] {
  const last = Date.parse(date + 'T00:00:00Z')
  return Array.from({ length: 28 }, (_, index) => ({
    date: new Date(last - (27 - index) * 86_400_000).toISOString().slice(0, 10),
    count: 0,
  }))
}

export function Activity({ habits, date, revision }: { habits: Habit[]; date: string; revision: number }) {
  const [selected, setSelected] = useState<number>()
  const [inspection, setInspection] = useState<string>()
  const [result, setResult] = useState<{ key: string; days: Day[] | null }>()
  const habit = habits.find(habit => habit.id === selected) ?? habits[0]
  const id = habit?.id
  const once = habit?.mode === 'once'
  const dayStatus = (count: number) => once ? checkInLabel(count) : count + ' logged'
  const key = [id, date, revision].join(':')

  useEffect(() => {
    if (id === undefined) return
    const controller = new AbortController()
    async function load() {
      const days = daysEnding(date)
      const byDate = new Map(days.map(day => [day.date, day]))
      let offset = 0
      let total: number
      do {
        const page = await api<EntryPage>(
          '/habits/' + id + '/entries?from=' + days[0].date + '&to=' + date + '&limit=100&offset=' + offset,
          { signal: controller.signal },
        )
        for (const entry of page.items) {
          const day = byDate.get(entry.local_date)
          if (day) day.count += entry.quantity
        }
        offset += page.items.length
        total = page.total
        if (!page.items.length) break
      } while (offset < total)
      if (!controller.signal.aborted) setResult({ key, days })
    }
    load().catch(() => {
      if (!controller.signal.aborted) setResult({ key, days: null })
    })
    return () => controller.abort()
  }, [id, date, key])

  const days = result?.key === key ? result.days : undefined
  const inspected = days?.find(day => day.date === (inspection ?? date))
  const recent = days?.slice(-7) ?? []
  const peak = Math.max(1, ...recent.map(day => day.count))
  const start = days ? (new Date(days[0].date).getUTCDay() + 6) % 7 : 0
  return (
    <aside className="activity" aria-labelledby="activity-title">
      <div className="activity-heading">
        <h2 id="activity-title">Activity</h2>
        <span>Last 28 days</span>
      </div>
      {id === undefined ? <p>Start a habit to see its activity here.</p> : <>
        <label className="sr-only" htmlFor="activity-habit">Habit to chart</label>
        <select id="activity-habit" value={id} onChange={event => {
          setSelected(Number(event.target.value))
          setInspection(undefined)
        }}>
          {habits.map(habit => <option key={habit.id} value={habit.id}>{habit.name}{habit.archived_at ? ' (archived)' : ''}</option>)}
        </select>
        <div className="activity-body" aria-busy={days === undefined}>
          {days === undefined ? <p role="status">Loading activity…</p> : days === null ? <p role="status">Activity could not load. Use Refresh to try again.</p> : <>
            {!once && <><div className="plot-heading"><h3>Last 7 days</h3><span>{recent.reduce((sum, day) => sum + day.count, 0)} logged</span></div>
            <ol className="plot" aria-label="Daily counts over the last seven days">
              {recent.map(day => <li key={day.date} className={day.date === date ? 'current' : ''}>
                <span className="sr-only">{dateLabel.format(new Date(day.date))}, {day.count} logged</span>
                <span className="bar-track" aria-hidden="true"><span className="bar-number">{day.count}</span><span className="bar" style={{ height: day.count / peak * 66 + 'px' }} /></span>
                <span aria-hidden="true">{weekdays[(new Date(day.date).getUTCDay() + 6) % 7].slice(0, 1)}</span>
              </li>)}
            </ol></>}
            <section className="activity-calendar" aria-labelledby="activity-calendar-title" data-polarity={habit?.polarity}>
              <div className="calendar-heading">
                <h3 id="activity-calendar-title">Calendar</h3>
                <span>{dateLabel.formatRange(new Date(days[0].date), new Date(date))}</span>
              </div>
              <div className="calendar">
                {weekdays.map(day => <span className="day-name" key={day} aria-hidden="true">{day}</span>)}
                {Array.from({ length: start }, (_, index) => <span key={index} aria-hidden="true" />)}
                {days.map(day => <button type="button" className="day" key={day.date} data-stamp={heatLevel(day.count)}
                  aria-current={day.date === date ? 'date' : undefined} aria-pressed={day.date === (inspection ?? date)}
                  aria-label={dateLabel.format(new Date(day.date)) + ', ' + dayStatus(day.count)}
                  onClick={() => setInspection(day.date)}><span className="calendar-date" aria-hidden="true">{new Date(day.date).getUTCDate()}</span></button>)}
              </div>
              <div className="activity-calendar-status" role="status">
                {inspected && <><strong>{inspected.date === date && 'Today · '}{dateLabel.format(new Date(inspected.date))}</strong><span>{dayStatus(inspected.count)}</span></>}
              </div>
              <div className="heat-legend activity-calendar-key" role="group" aria-label={once ? 'Check-in status' : 'Entries logged per day'}>
                {(once ? [checkInLabel(0), checkInLabel(1)] : ['0', '1', '2', '3', '4+']).map((label, index) => <span key={label}><i data-stamp={index} />{label}</span>)}
              </div>
            </section>
          </>}
        </div>
      </>}
    </aside>
  )
}
