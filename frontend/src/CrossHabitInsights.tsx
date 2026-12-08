import { DataState, RangeSelector } from './InsightControls'
import { number, percent, rangeQuery, useData } from './insightData'
import type { Dashboard, Habit } from './api'

type Overview = { habits: { habit: Habit; total: number; avg_per_day: number | null; success_rate: number | null; current_streak: number }[] }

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
        <ul className="ledger overview-ledger">{data.habits.map(item => <li key={item.habit.id}>
          <h3><a href={'#habits/' + item.habit.id + '?' + query}>{item.habit.name}</a>{item.habit.archived_at && <small>Archived</small>}</h3>
          <dl><div><dt>{item.habit.mode === 'once' ? 'Days logged' : 'Total'}</dt><dd>{number(item.total)}</dd></div>
            {item.habit.mode === 'multiple' && <div><dt>Daily average</dt><dd>{number(item.avg_per_day)}</dd></div>}
            <div><dt>Success rate</dt><dd>{percent(item.success_rate)}</dd></div>
            <div><dt>Current streak</dt><dd>{item.current_streak} days</dd></div>
          </dl>
        </li>)}</ul>}</DataState>
    </section>
  </div>
}
