import { useState } from 'react'
import { DataState, RangeSelector } from './InsightControls'
import { dayLabel, dayOutcome, meetsTarget, number, percent, rangeQuery, useData } from './insightData'
import type { Dashboard, Habit } from './api'
import type { DailyPoint } from './HabitCalendar'

type Overview = {
  range: { from: string; to: string }
  habits: { habit: Habit; total: number; avg_per_day: number | null; success_rate: number | null; current_streak: number }[]
}
type Bucket = { start: string; end: string; success_rate: number }
const dayMs = 86400000
const shortDate = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' })
const dateRange = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', dateStyle: 'medium' })
const periodLabel = (start: string, end: string) => dateRange.formatRange(new Date(start), new Date(end))
const barSize = (rate: number) => `${rate * 100}%`
const habitLink = (habit: Habit, query: string) => '#habits/' + habit.id + (query ? '?' + query : '')
const statsPath = (habit: Habit) => '/habits/' + habit.id + '/stats/'
const datesQuery = (from: string, to: string) => new URLSearchParams({ from, to }).toString()

function completedDates(range: Overview['range'], today: string) {
  const end = Math.min(Date.parse(range.to), Date.parse(today) - dayMs)
  const start = Math.max(Date.parse(range.from), end - 29 * dayMs)
  return Array.from({ length: Math.max(0, (end - start) / dayMs + 1) },
    (_, index) => new Date(start + index * dayMs).toISOString().slice(0, 10))
}

function TrendBars({ buckets, label }: { buckets: Bucket[]; label: string }) {
  const [selected, setSelected] = useState(0)
  const current = Math.min(selected, buckets.length - 1)
  const selectedBucket = buckets[current]
  return <>
    <div className="overview-trend-bars" role="group" aria-label={label + '. Use arrow keys to move between periods.'}>
      {buckets.map((bucket, index) => <button key={bucket.start} type="button" tabIndex={index === current ? 0 : -1}
        aria-label={`${periodLabel(bucket.start, bucket.end)}: ${percent(bucket.success_rate)}`} aria-pressed={index === current}
        onFocus={() => setSelected(index)} onClick={() => setSelected(index)}
        onKeyDown={event => {
          const buttons = event.currentTarget.parentElement?.querySelectorAll('button')
          const next = {
            ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buckets.length - 1,
          }[event.key]
          if (next === undefined) return
          event.preventDefault()
          buttons?.[Math.max(0, Math.min(buckets.length - 1, next))]?.focus()
        }}>
        <span className="overview-trend-fill" aria-hidden="true" style={{ height: barSize(bucket.success_rate) }} />
      </button>)}
    </div>
    <p className="overview-trend-value"><strong>{percent(selectedBucket.success_rate)}</strong> · {periodLabel(selectedBucket.start, selectedBucket.end)}</p>
  </>
}

function HabitTrend({ habit, range, monthly, revision }: {
  habit: Habit; range: Overview['range']; monthly: boolean; revision: number
}) {
  const label = monthly ? 'Monthly success rate' : 'Weekly success rate'
  const path = statsPath(habit) + (monthly ? 'monthly?' : 'weekly?') + datesQuery(range.from, range.to)
  const result = useData<{ buckets: Bucket[] }>(path, revision)
  return <div className="overview-trend">
    <h4>{label}</h4>
    <DataState result={result}>{({ buckets }) => buckets.length
      ? <TrendBars key={path} buckets={buckets} label={`${habit.name}: ${label.toLowerCase()}`} />
      : <p className="chart-note">No completed days</p>}</DataState>
  </div>
}

function ConsistencyCells({ habit, dates, revision }: { habit: Habit; dates: string[]; revision: number }) {
  const result = useData<{ points: DailyPoint[] }>(statsPath(habit) + 'daily?' + datesQuery(dates[0], dates[dates.length - 1]), revision)
  if (result.error) return <td colSpan={dates.length}><p className="error" role="alert">
    {result.error} <button type="button" onClick={result.retry}>Retry</button>
  </p></td>
  if (!result.data) return <td colSpan={dates.length}><span role="status">Loading…</span></td>
  const counts = new Map(result.data.points.map(point => [point.date, point.count]))
  const positive = habit.polarity === 'positive'
  return dates.map(date => {
    const count = counts.get(date)
    const outcome = count === undefined ? 'untracked' : meetsTarget(count, habit.effective_target, positive) ? 'met' : 'missed'
    const label = count === undefined ? 'Not tracked' : dayOutcome(count, habit.effective_target, positive)
    return <td key={date} title={`${dayLabel(date)}: ${label}`}>
      <span className="consistency-mark" data-outcome={outcome} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </td>
  })
}

function ConsistencyGrid({ habits, dates, query, revision }: {
  habits: Habit[]; dates: string[]; query: string; revision: number
}) {
  return <section className="insight-section" aria-labelledby="overview-consistency">
    <h2 id="overview-consistency">Daily consistency</h2>
    {dates.length ? <>
      <p className="chart-note">{periodLabel(dates[0], dates[dates.length - 1])}</p>
      <ul className="consistency-key">
        <li><span className="consistency-mark" data-outcome="met" aria-hidden="true" />Goal met or within limit</li>
        <li><span className="consistency-mark" data-outcome="missed" aria-hidden="true" />Below goal or over limit</li>
        <li><span className="consistency-mark" data-outcome="untracked" aria-hidden="true" />Not tracked</li>
      </ul>
      <div className="consistency-scroll" role="region" aria-label="Daily consistency grid" tabIndex={0}>
        <table className="consistency-grid">
          <thead><tr><th scope="col">Habit</th>{dates.map((date, index) => <th scope="col" key={date}>
            <span className="sr-only">{dayLabel(date)}</span>
            <span aria-hidden="true">{index === 0 || date.endsWith('-01') ? shortDate.format(new Date(date)) : Number(date.slice(-2))}</span>
          </th>)}</tr></thead>
          <tbody>{habits.map(habit => <tr key={habit.id} data-polarity={habit.polarity}>
            <th scope="row"><a href={habitLink(habit, query)}>{habit.name}</a>{habit.archived_at && <small>Archived</small>}</th>
            <ConsistencyCells habit={habit} dates={dates} revision={revision} />
          </tr>)}</tbody>
        </table>
      </div>
    </> : <p className="chart-note">No completed days in this range.</p>}
  </section>
}

export function CrossHabitInsights({ params, dashboard, habits, revision }: {
  params: URLSearchParams; dashboard?: Dashboard; habits: Habit[]; revision: number
}) {
  const query = rangeQuery(params)
  const result = useData<Overview>('/stats/overview?' + query, revision)
  const startYear = Math.min(...habits.map(habit => Number(habit.tracking_start.slice(0, 4))))
  const endYear = Number(dashboard?.date.slice(0, 4))
  const years = Number.isFinite(startYear) && Number.isFinite(endYear)
    ? Array.from({ length: Math.max(0, endYear - startYear + 1) }, (_, index) => String(startYear + index))
    : []
  return <div className="insight-page">
    <div className="page-heading"><h1>Insights</h1></div>
    <RangeSelector params={params} years={years} onChange={next => { window.location.hash = '#insights?' + next }} />
    <section className="insight-section">
      <h2>Habit overview</h2>
      <p className="chart-note">Counts, averages and success rates use completed days in this range. Current streaks use all tracked days.</p>
      <DataState result={result}>{data => !data.habits.length ? <p className="empty">No habits yet. <a href="#new-habit">Create a habit</a> to see its stats here.</p> :
        <ul className="ledger overview-ledger">{data.habits.map(({ habit, total, avg_per_day, success_rate, current_streak }) =>
          <li key={habit.id} data-polarity={habit.polarity}>
            <div>
              <h3><a href={habitLink(habit, query)}>{habit.name}</a>{habit.archived_at && <small>Archived</small>}</h3>
              <div className="overview-rate">
                <span>{habit.polarity === 'positive' ? 'Days goal met' : 'Days within limit'}</span>
                <strong>{success_rate === null ? 'No completed days' : percent(success_rate)}</strong>
                {success_rate !== null && <div className="overview-rate-track" aria-hidden="true">
                  <span style={{ width: barSize(success_rate) }} />
                </div>}
              </div>
              <dl><div><dt>{habit.mode === 'once' ? 'Days logged' : 'Total'}</dt><dd>{number(total)}</dd></div>
                {habit.mode === 'multiple' && <div><dt>Daily average</dt><dd>{number(avg_per_day)}</dd></div>}
                <div><dt>Current streak</dt><dd>{current_streak} {current_streak === 1 ? 'day' : 'days'}</dd></div>
              </dl>
            </div>
            {success_rate !== null && <HabitTrend habit={habit} range={data.range} revision={revision}
              monthly={(Date.parse(data.range.to) - Date.parse(data.range.from)) / dayMs >= 92} />}
          </li>)}</ul>}</DataState>
    </section>
    {dashboard && !!result.data?.habits.length && <ConsistencyGrid habits={result.data.habits.map(item => item.habit)}
      dates={completedDates(result.data.range, dashboard.date)} query={query} revision={revision} />}
  </div>
}
