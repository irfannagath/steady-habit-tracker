import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { EntryLog } from './EntryLog'
import { DataState } from './InsightControls'
import { checkInLabel, dayLabel, heatLevel, useData, weekdays } from './insightData'
import type { Habit } from './api'

export type DailyPoint = { date: string; count: number; moving_avg: number | null }
const dayMs = 86400000
const dateAt = (value: number) => new Date(value).toISOString().slice(0, 10)
const monthAt = (month: string, offset: number) => {
  const date = new Date(month + '-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}
const monthLabel = (month: string) => new Date(month + '-01T00:00:00Z').toLocaleDateString(undefined, { timeZone: 'UTC', month: 'long', year: 'numeric' })

function Heatmap({ points, weekOffset, selected, today, target, positive, once, onSelect }: {
  points: DailyPoint[]; weekOffset: number; selected: string; today: string; target: number
  once: boolean; positive: boolean; onSelect: (day: string) => void
}) {
  const first = Date.parse(points[0].date)
  const offset = (new Date(first).getUTCDay() + 7 - weekOffset) % 7
  const step = 16
  const [focus, setFocus] = useState(0)
  const labels = [...weekdays.slice(weekOffset === 0 ? 6 : 0), ...weekdays.slice(0, weekOffset === 0 ? 6 : 0)]
  function move(event: KeyboardEvent<SVGRectElement>, index: number) {
    const steps: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1, Home: -index, End: points.length - 1 - index }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      onSelect(points[index].date)
    } else if (event.key in steps) {
      event.preventDefault()
      const next = Math.max(0, Math.min(points.length - 1, index + steps[event.key]))
      event.currentTarget.ownerSVGElement?.querySelector<SVGRectElement>('[data-day="' + next + '"]')?.focus()
    }
  }

  return <div className="chart-scroll">
    <svg role="group" aria-label="Calendar activity; use arrow keys to move and Enter to select" width={44 + Math.ceil((points.length + offset) / 7) * step} height="136">
      {labels.map((label, index) => <text key={label} x="0" y={31 + index * step}>{label}</text>)}
      {points.map((point, index) => {
        const column = Math.floor((index + offset) / 7)
        const x = 40 + column * step
        const y = 20 + (index + offset) % 7 * step
        const hit = positive ? point.count >= target : point.count <= target
        const newMonth = index === 0 || (point.date.endsWith('-01') && column >= 2)
        const label = dayLabel(point.date) + ': ' + (once ? checkInLabel(point.count) : point.count) + (hit ? ', target met' : ', target missed') + (point.date === today ? ', today' : '')
        return <g key={point.date}>
          {newMonth && <text x={x} y="12">{monthLabel(point.date.slice(0, 7)).split(' ')[0].slice(0, 3)}</text>}
          <rect className="heat-cell" role="button" aria-label={label} aria-pressed={selected === point.date}
            data-day={index} tabIndex={focus === index ? 0 : -1} x={x} y={y} width="13" height="13" rx="2"
            fill={'var(--stamp-' + heatLevel(point.count) + ')'} data-missed={!hit} data-today={point.date === today}
            onFocus={() => setFocus(index)} onClick={() => onSelect(point.date)} onKeyDown={event => move(event, index)}>
            <title>{label}</title>
          </rect>
        </g>
      })}
    </svg>
  </div>
}

export function HabitCalendar({ habit, today, zone, points, end, allYears, weekStart, revision, onChange }: {
  habit: Habit; today: string; zone: string; points: DailyPoint[]; end: string; allYears: boolean
  weekStart: string; revision: number; onChange: () => Promise<unknown>
}) {
  const once = habit.mode === 'once'
  const [mode, setMode] = useState('heatmap')
  const [selected, setSelected] = useState('')
  const [month, setMonth] = useState(end.slice(0, 7))
  const weekOffset = weekStart === 'sunday' ? 0 : 1
  const years = new Map<string, DailyPoint[]>()
  for (const point of points) {
    const year = allYears ? point.date.slice(0, 4) : ''
    const group = years.get(year) ?? []
    group.push(point)
    years.set(year, group)
  }
  const start = Date.parse(month + '-01')
  const gap = (new Date(start).getUTCDay() + 7 - weekOffset) % 7
  const monthDays = (Date.parse(monthAt(month, 1) + '-01') - start) / dayMs

  return <div className="calendar-insight" data-polarity={habit.polarity}>
    <div className="insight-controls" role="group" aria-label="Calendar view">
      <button aria-pressed={mode === 'heatmap'} onClick={() => setMode('heatmap')}>Heatmap</button>
      <button aria-pressed={mode === 'month'} onClick={() => setMode('month')}>Month grid</button>
    </div>
    {mode === 'heatmap' ? <section className="insight-section">
      <h2>Calendar activity</h2>
      {points.length === 0 ? <p className="empty">No tracked days in this range.</p> : <>
        {[...years].reverse().map(([year, days]) => <div key={year}>
          {year && <h3>{year}</h3>}
          <Heatmap points={days} weekOffset={weekOffset} selected={selected} today={today} target={habit.effective_target ?? (habit.polarity === 'positive' ? 1 : 0)}
            once={once} positive={habit.polarity === 'positive'} onSelect={day => { setSelected(day); setMonth(day.slice(0, 7)) }} />
        </div>)}
        <div className="heat-legend" aria-label={once ? "Check-in status" : "Count scale"}>{(once ? [checkInLabel(0), checkInLabel(1)] : ['0', '1', '2', '3', '4+']).map((label, index) => <span key={label}><i style={{ background: 'var(--stamp-' + index + ')' }} />{label}</span>)} <span>Dashed outline: target missed</span></div>
      </>}
    </section> : <section className="insight-section">
      <div className="section-heading"><h2>{monthLabel(month)}</h2></div>
      <div className="insight-controls">
        <button disabled={month <= '0001-01'} onClick={() => setMonth(monthAt(month, -1))}>Previous month</button>
        <button disabled={month >= today.slice(0, 7)} onClick={() => setMonth(monthAt(month, 1))}>Next month</button>
      </div>
      <MonthDays habitId={habit.id} month={month} today={today} revision={revision}>
      {counts => <div className="edit-month">
        {Array.from({ length: 7 }, (_, index) => <span key={index}>{weekdays[(index + (weekOffset ? 0 : 6)) % 7]}</span>)}
        {Array.from({ length: gap }, (_, index) => <span key={'gap' + index} />)}
        {Array.from({ length: monthDays }, (_, index) => {
          const day = dateAt(start + index * dayMs)
          const count = counts.get(day)
          return <button key={day} disabled={day > today} aria-label={dayLabel(day) + (count === undefined ? '' : ': ' + (once ? checkInLabel(count) : count))}
            aria-pressed={selected === day} aria-current={day === today ? 'date' : undefined} onClick={() => setSelected(day)}>
            {index + 1}{count !== undefined && <small>{once ? (count ? '✓' : '–') : count}</small>}
          </button>
        })}
      </div>}
      </MonthDays>
    </section>}
    {selected && <EntryLog key={selected} habit={habit} day={selected} today={today} zone={zone} revision={revision} onChange={onChange} />}
  </div>
}

function MonthDays({ habitId, month, today, revision, children }: {
  habitId: number; month: string; today: string; revision: number
  children: (counts: Map<string, number>) => ReactNode
}) {
  const end = dateAt(Date.parse(monthAt(month, 1) + '-01') - dayMs)
  const result = useData<{ points: DailyPoint[] }>(
    '/habits/' + habitId + '/stats/daily?from=' + month + '-01&to=' + (end < today ? end : today), revision,
  )
  return <DataState result={result}>{data => children(new Map(data.points.map(point => [point.date, point.count])))}</DataState>
}