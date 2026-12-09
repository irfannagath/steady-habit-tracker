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
const shortMonth = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'short' })
const calendarRange = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', dateStyle: 'medium' })

function dayOutcome(count: number, target: number, positive: boolean) {
  if (positive) return count >= target ? 'Goal met' : 'Below goal'
  return count <= target ? 'Within limit' : 'Over limit'
}

function Heatmap({ points, weekOffset, selected, today, target, positive, once, onSelect }: {
  points: DailyPoint[]; weekOffset: number; selected: string; today: string; target: number
  once: boolean; positive: boolean; onSelect: (day: string) => void
}) {
  const first = Date.parse(points[0].date)
  const offset = (new Date(first).getUTCDay() + 7 - weekOffset) % 7
  const columns = Math.ceil((points.length + offset) / 7)
  const step = columns <= 6 ? 34 : columns <= 15 ? 24 : 19
  const size = step - 5
  const width = 40 + columns * step
  const height = 24 + 7 * step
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

  return <div className="chart-scroll calendar-scroll">
    <svg className="calendar-heatmap" role="group" aria-label="Calendar activity. Use arrow keys to move and Enter to select."
      data-compact={columns <= 6} viewBox={`0 0 ${width} ${height}`} style={{ width: columns <= 6 ? width * 1.25 : width }}>
      {labels.map((label, index) => <text key={label} x="0" y={22 + (index + .5) * step} dominantBaseline="middle">{label}</text>)}
      {points.map((point, index) => {
        const column = Math.floor((index + offset) / 7)
        const x = 40 + column * step
        const y = 24 + (index + offset) % 7 * step
        const hit = positive ? point.count >= target : point.count <= target
        const newMonth = index === 0 || (point.date.endsWith('-01') && column * step >= 40)
        const label = `${dayLabel(point.date)}, ${once ? checkInLabel(point.count) : `${point.count} logged`}, ${dayOutcome(point.count, target, positive)}${point.date === today ? ', today' : ''}`
        return <g key={point.date}>
          {newMonth && <text className="heat-month" x={x} y="13">{shortMonth.format(new Date(point.date))}</text>}
          <rect className="heat-cell" role="button" aria-label={label} aria-pressed={selected === point.date}
            data-day={index} tabIndex={focus === index ? 0 : -1} x={x} y={y} width={size} height={size} rx="4"
            fill={'var(--stamp-' + heatLevel(point.count) + ')'} data-missed={!hit}
            aria-current={point.date === today ? 'date' : undefined}
            onFocus={() => setFocus(index)} onClick={() => onSelect(point.date)} onKeyDown={event => move(event, index)}>
            <title>{label}</title>
          </rect>
          {point.date === today && <circle className="heat-today" cx={x + size / 2} cy={y + size / 2} r="2.5" aria-hidden="true" />}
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
  const positive = habit.polarity === 'positive'
  const target = habit.effective_target ?? (positive ? 1 : 0)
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
  const trackedDay = points.find(point => point.date === selected)
  const multipleYears = allYears && years.size > 1

  return <div className="calendar-insight">
    <section className="calendar-sheet" aria-labelledby="habit-calendar-title" data-view={mode} data-short={!allYears && points.length <= 35}>
      <div className="calendar-toolbar">
        <div>
          <h2 id="habit-calendar-title">Calendar</h2>
          <p>{positive ? 'Daily goal' : 'Daily limit'}: {target}</p>
        </div>
        <div className="calendar-switch" role="group" aria-label="Calendar view">
          <button type="button" aria-pressed={mode === 'heatmap'} onClick={() => setMode('heatmap')}>Heatmap</button>
          <button type="button" aria-pressed={mode === 'month'} onClick={() => setMode('month')}>Month grid</button>
        </div>
      </div>
      {mode === 'heatmap' ? points.length === 0 ? <p className="empty">No tracked days in this range.</p> : <>
        {[...years].reverse().map(([year, days]) => <div className="heat-period" key={year}>
          {year && <h3>{year}</h3>}
          {!multipleYears && <p className="calendar-range">{calendarRange.formatRange(new Date(days[0].date), new Date(days[days.length - 1].date))}</p>}
          <Heatmap points={days} weekOffset={weekOffset} selected={selected} today={today} target={target}
            once={once} positive={positive} onSelect={day => { setSelected(day); setMonth(day.slice(0, 7)) }} />
        </div>)}
        <div className="heat-legend calendar-key" role="group" aria-label={once ? 'Check-in status' : 'Entries logged per day'}>
          {(once ? [checkInLabel(0), checkInLabel(1)] : ['0', '1', '2', '3', '4+']).map((label, index) => <span key={label}><i data-stamp={index} />{label}</span>)}
          <span className="calendar-key-missed"><i />{positive ? 'Below goal' : 'Over limit'}</span>
          <span className="calendar-key-today"><i />Today</span>
        </div>
      </> : <div className="month-sheet">
        <div className="month-header">
          <h3 aria-live="polite">{monthLabel(month)}</h3>
          <div className="month-navigation">
            <button type="button" className="icon-button" aria-label="Previous month" title="Previous month" disabled={month <= '0001-01'} onClick={() => setMonth(monthAt(month, -1))}>
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m12 5-5 5 5 5" /></svg>
            </button>
            <button type="button" className="icon-button" aria-label="Next month" title="Next month" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(monthAt(month, 1))}>
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m8 5 5 5-5 5" /></svg>
            </button>
          </div>
        </div>
        <MonthDays habitId={habit.id} month={month} today={today} revision={revision}>
          {counts => <div className="edit-month">
            {Array.from({ length: 7 }, (_, index) => <span className="day-name" key={index} aria-hidden="true">{weekdays[(index + (weekOffset ? 0 : 6)) % 7]}</span>)}
            {Array.from({ length: gap }, (_, index) => <span key={'gap' + index} aria-hidden="true" />)}
            {Array.from({ length: monthDays }, (_, index) => {
              const day = dateAt(start + index * dayMs)
              const count = counts.get(day)
              const label = count === undefined ? dayLabel(day) : `${dayLabel(day)}, ${once ? checkInLabel(count) : `${count} logged`}, ${dayOutcome(count, target, positive)}`
              return <button type="button" key={day} disabled={day > today} aria-label={label}
                aria-pressed={selected === day} aria-current={day === today ? 'date' : undefined} onClick={() => setSelected(day)}>
                <span className="calendar-date">{index + 1}</span>
                {count !== undefined && <small className="month-count" data-stamp={heatLevel(count)} aria-hidden="true">
                  {once ? <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d={count ? 'm4 8 2.5 2.5 5-5' : 'M5 8h6'} /></svg> : count}
                </small>}
              </button>
            })}
          </div>}
        </MonthDays>
      </div>}
      <p className="calendar-status" role="status">
        {selected ? <><strong>{dayLabel(selected)}</strong>{trackedDay && <> · {once ? checkInLabel(trackedDay.count) : `${trackedDay.count} logged`} · {dayOutcome(trackedDay.count, target, positive)}</>}</> :
          (mode === 'month' || points.length > 0) && 'Select a day to view or edit its entries.'}
      </p>
    </section>
    {selected && <div className="calendar-entries"><EntryLog key={selected} habit={habit} day={selected} today={today} zone={zone} revision={revision} onChange={onChange} /></div>}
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
