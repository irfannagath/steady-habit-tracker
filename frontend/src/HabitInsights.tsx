import { useState, type ReactNode } from 'react'
import { Bar, CartesianGrid, ComposedChart, Line, PolarAngleAxis, PolarGrid, Radar, RadarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { DataState, RangeSelector } from './InsightControls'
import { dayLabel, heatLevel, hourLabel, number, percent, rangeQuery, useData, weekdays } from './insightData'
import { HabitCalendar, type DailyPoint } from './HabitCalendar'
import { EntryLog } from './EntryLog'
import type { Dashboard, Habit } from './api'

type Daily = { range: { to: string }; points: DailyPoint[] }
type Summary = { total: number; days_counted: number; avg_per_day: number | null; avg_per_week: number | null
  avg_per_active_day: number | null; current_streak: number; longest_streak: number; success_rates: Record<string, number | null> }
type Bucket = { label: string; total: number; avg_per_day: number | null; success_rate: number | null; days_counted: number }
type Buckets = { buckets: Bucket[] }
type Hours = { bucket_minutes: number; buckets: { start_minute: number; count: number }[]
  peak: { start_minute: number; share: number } | null; day_parts: { name: string; count: number; share: number }[] }

export function Metrics({ items }: { items: [string, ReactNode][] }) {
  return <dl className="metric-strip">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}

function Values({ headings, rows }: { headings: string[]; rows: ReactNode[][] }) {
  return <details className="chart-values"><summary>View chart data</summary>
    <div className="chart-scroll"><table><thead><tr>{headings.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows.map(([label, ...values], index) => <tr key={index}><th scope="row">{label}</th>{values.map((value, i) => <td key={i}>{value}</td>)}</tr>)}</tbody>
    </table></div>
  </details>
}

function Plot({ title, data, bars, line, average, headings, rows }: {
  title: string; data: object[]; bars?: string; line?: string; average?: number | null
  headings: string[]; rows: ReactNode[][]
}) {
  return <section className="insight-section">
    <h2>{title}</h2>
    {data.length === 0 ? <p className="empty">No tracked days for this chart.</p> : <>
      <ResponsiveContainer width="100%" height={240} minWidth={0}>
        <ComposedChart data={data} accessibilityLayer margin={{ right: 16 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="label" minTickGap={24} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
          <YAxis width={44} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
          <Tooltip contentStyle={{ background: 'var(--paper)', borderColor: 'var(--line)', color: 'var(--ink)' }} itemStyle={{ color: 'var(--ink)' }} />
          {bars && <Bar dataKey={bars} fill="var(--chart-fill)" isAnimationActive={false} />}
          {line && <Line dataKey={line} stroke="var(--action)" strokeWidth={2} dot={data.length === 1} activeDot={{ r: 4 }} isAnimationActive={false} />}
          {average != null && <ReferenceLine y={average} stroke="var(--muted)" strokeDasharray="5 4" />}
        </ComposedChart>
      </ResponsiveContainer>
      {average != null && <p className="chart-note">Dashed line: overall average {number(average)} per day.</p>}
      <Values headings={headings} rows={rows} />
    </>}
  </section>
}

function CountCharts({ base, query, revision, average }: StatsProps & { average?: number | null }) {
  const days = useData<Daily>(base + '/daily?' + query, revision)
  const weeks = useData<Buckets>(base + '/weekly?' + query, revision)
  return <>
    <DataState result={days}>{({ points }) => <Plot title="Daily counts and 7-day moving average" bars="Count" line="7-day average"
      data={points.map(point => ({ label: point.date, Count: point.count, '7-day average': point.moving_avg }))}
      headings={['Date', 'Count', '7-day average']} rows={points.map(point => [dayLabel(point.date), point.count, number(point.moving_avg)])} />}</DataState>
    <DataState result={weeks}>{({ buckets }) => <Plot title="Average per day by week" line="Daily average" average={average}
      data={buckets.map(bucket => ({ label: bucket.label, 'Daily average': bucket.avg_per_day }))}
      headings={['Week', 'Completed days', 'Daily average']} rows={buckets.map(bucket => [bucket.label, bucket.days_counted, number(bucket.avg_per_day)])} />}</DataState>
  </>
}

function Overview({ base, query, revision, once }: StatsProps & { once: boolean }) {
  const summaries = useData<Summary>(base + '/summary?' + query, revision)
  return <>
    <DataState result={summaries}>{summary => <section className="insight-section">
      <h2>At a glance</h2>
      <p className="chart-note">{summary.days_counted ? 'Averages and success rates exclude today.' : 'No completed days in this range yet.'}</p>
      <Metrics items={[
        ...(once ? [['Days logged (excluding today)', number(summary.total)]] : [
          ['Total · completed days', number(summary.total)], ['Average per day', number(summary.avg_per_day)],
        ['Average per week', number(summary.avg_per_week)], ['Average per active day', number(summary.avg_per_active_day)],
        ]) as [string, string][],
        ['Current streak', summary.current_streak + ' days'], ['Longest streak', summary.longest_streak + ' days'],
        ...(['7d', '30d', '90d', 'all'] as const).map((key): [string, string] => [
          key === 'all' ? 'All-time success' : key.slice(0, -1) + '-day success', percent(summary.success_rates[key]),
        ]),
      ]} />
    </section>}</DataState>
    {!once && <CountCharts base={base} query={query} revision={revision} average={summaries.data?.avg_per_day} />}
  </>
}

type StatsProps = { base: string; query: string; revision: number }

function Patterns({ base, query, revision, once }: StatsProps & { once: boolean }) {
  const [bucket, setBucket] = useState('60m')
  const hours = useData<Hours>(base + '/by-hour?' + query + '&bucket=' + bucket, revision)
  const weekdaysData = useData<{ days: { weekday: number; total: number; avg: number | null; days_counted: number }[] }>(base + '/by-weekday?' + query, revision)
  const weekdayMetric = once ? 'Days logged' : 'Daily average'
  const grid = useData<{ matrix: number[][] }>(base + '/hour-weekday?' + query, revision)
  return <>
    <div className="insight-controls"><label>Time buckets <select value={bucket} onChange={event => setBucket(event.target.value)}>
      <option value="60m">1 hour</option><option value="30m">30 minutes</option>
    </select></label></div>
    <DataState result={hours}>{data => !data.peak ? <p className="empty">No entries in this range to show time-of-day patterns.</p> : <>
      <p className="chart-note">Peak: {hourLabel(data.peak.start_minute)}–{hourLabel(data.peak.start_minute + data.bucket_minutes)} · {percent(data.peak.share)} of counts</p>
      <Plot title="Counts by time of day" bars="Count"
        data={data.buckets.map(item => ({ label: hourLabel(item.start_minute), Count: item.count }))}
        headings={['Local time', 'Count']} rows={data.buckets.map(item => [hourLabel(item.start_minute), item.count])} />
      <section className="insight-section"><h2>Day-part clock</h2>
        <ResponsiveContainer width="100%" height={230} minWidth={0}>
          <RadarChart data={data.day_parts}>
            <PolarGrid stroke="var(--line)" /><PolarAngleAxis dataKey="name" tick={{ fill: 'var(--ink)', fontSize: 12 }} />
            <Radar dataKey="count" stroke="var(--action)" fill="var(--chart-fill)" fillOpacity={0.45} isAnimationActive={false} />
          </RadarChart>
        </ResponsiveContainer>
        <Values headings={['Day part', 'Count', 'Share']} rows={data.day_parts.map(part => [part.name, part.count, percent(part.share)])} />
      </section>
    </>}</DataState>
    <DataState result={weekdaysData}>{({ days }) => <Plot title={once ? 'Check-ins by weekday' : 'Average by weekday'} bars={weekdayMetric}
      data={days.some(day => day.days_counted) ? days.map(day => ({ label: weekdays[day.weekday], [weekdayMetric]: once ? day.total : day.avg })) : []}
      headings={['Weekday', 'Completed days', weekdayMetric]} rows={days.map(day => [weekdays[day.weekday], day.days_counted, once ? day.total : number(day.avg)])} />}</DataState>
    <DataState result={grid}>{({ matrix }) => <section className="insight-section">
      <h2>Hour × weekday</h2>
      {!matrix.some(row => row.some(Boolean)) ? <p className="empty">No entries in this range.</p> : <>
        <div className="chart-scroll"><svg role="img" aria-label="Counts by local hour and weekday. Exact counts follow in the data table." width="620" height="166">
          {Array.from({ length: 24 }, (_, hour) => hour % 3 === 0 && <text key={hour} x={42 + hour * 24} y="13">{hourLabel(hour * 60)}</text>)}
          {matrix.map((row, day) => <g key={day}><text x="0" y={35 + day * 19}>{weekdays[day]}</text>
            {row.map((count, hour) => <rect key={hour} x={42 + hour * 24} y={22 + day * 19} width="21" height="15" rx="2" fill={'var(--stamp-' + heatLevel(count) + ')'}>
              <title>{weekdays[day]} {hourLabel(hour * 60)}: {count}</title>
            </rect>)}</g>)}
        </svg></div>
        <div className="heat-legend" aria-label="Count scale">{['0', '1', '2', '3', '4+'].map((label, index) => <span key={label}><i style={{ background: 'var(--stamp-' + index + ')' }} />{label}</span>)}</div>
        <Values headings={['Weekday', ...Array.from({ length: 24 }, (_, hour) => hourLabel(hour * 60))]}
          rows={matrix.map((row, day) => [weekdays[day], ...row])} />
      </>}
    </section>}</DataState>
  </>
}

function Trends({ base, query, revision, habit }: StatsProps & { habit: Habit }) {
  const once = habit.mode === 'once'
  const totalLabel = once ? 'Days logged' : 'Total'
  const [group, setGroup] = useState('weekly')
  const [period, setPeriod] = useState('week')
  const totals = useData<Buckets>(base + '/' + group + '?' + query, revision)
  const comparison = useData<{ current: Bucket; previous: Bucket; delta_total: number }>(base + '/compare?period=' + period, revision)
  return <>
    <div className="insight-controls"><label>Group totals <select value={group} onChange={event => setGroup(event.target.value)}>
      <option value="weekly">By week</option><option value="monthly">By month</option><option value="yearly">By year</option>
    </select></label></div>
    <DataState result={totals}>{({ buckets }) => <Plot title={once ? 'Days logged by period' : 'Totals by period'} bars={totalLabel}
      data={buckets.map(item => ({ label: item.label, [totalLabel]: item.total }))}
      headings={['Period', totalLabel, ...(once ? [] : ['Average per day']), 'Success rate']}
      rows={buckets.map(item => [item.label, item.total, ...(once ? [] : [number(item.avg_per_day)]), percent(item.success_rate)])} />}</DataState>
    <section className="insight-section"><h2>Period comparison</h2>
      <p className="chart-note">Compares the same elapsed part of this and the previous period, including today, independent of the selected range.</p>
      <div className="insight-controls"><label>Compare <select value={period} onChange={event => setPeriod(event.target.value)}>
        <option value="week">This week and last week</option><option value="month">This month and last month</option>
      </select></label></div>
      <DataState result={comparison}>{({ current, previous, delta_total: delta }) => current.days_counted && previous.days_counted ?
        <Metrics items={[[ 'This ' + period, current.total], ['Previous ' + period, previous.total],
          ['Change', <span key="delta" data-favorable={delta === 0 ? undefined : (delta > 0) === (habit.polarity === 'positive')}>{delta > 0 ? '+' : ''}{delta} {previous.total ? '(' + percent(delta / previous.total) + ')' : ''}</span>]]} /> :
        <p className="empty">Not enough tracked days to compare these periods.</p>}</DataState>
    </section>
  </>
}

const tabs = ['Overview', 'Calendar', 'Patterns', 'Trends', 'Log']

export function HabitInsights({ habit, dashboard, params, revision, onChange }: {
  habit: Habit; dashboard: Dashboard; params: URLSearchParams; revision: number; onChange: () => Promise<unknown>
}) {
  const route = '#habits/' + habit.id
  const base = '/habits/' + habit.id + '/stats'
  const query = rangeQuery(params)
  const years = useData<Buckets>(base + '/yearly?range=all', revision)
  const tab = tabs.find(item => item.toLowerCase() === params.get('tab')) ?? 'Overview'
  const stats = { base, query, revision }
  return <div className="insight-page" data-polarity={habit.polarity}>
    <a href="#habits">All habits</a>
    <div className="page-heading"><div><h1>{habit.name}</h1><p>{habit.archived_at ? 'Archived · ' : ''}{habit.polarity === 'positive' ? 'Build' : 'Reduce'} · {habit.mode === 'once' ? 'Once daily' : 'Multiple daily'}</p></div></div>
    <nav className="insight-tabs" aria-label="Habit views">{tabs.map(item => {
      const next = new URLSearchParams(params)
      next.set('tab', item.toLowerCase())
      return <a key={item} href={route + '?' + next} aria-current={item === tab ? 'page' : undefined}>{item}</a>
    })}</nav>
    {tab !== 'Log' && <RangeSelector params={params} years={[...(years.data?.buckets.map(item => item.label) ?? []), ...(habit.tracking_start <= dashboard.date ? [dashboard.date.slice(0, 4)] : [])]} onChange={next => {
      next.set('tab', tab.toLowerCase())
      window.location.hash = route + '?' + next
    }} />}
    {tab === 'Overview' && <Overview {...stats} once={habit.mode === 'once'} />}
    {tab === 'Calendar' && <Calendar {...stats} habit={habit} dashboard={dashboard} allYears={params.get('range') === 'all' && !params.has('from') && !params.has('to')} onChange={onChange} />}
    {tab === 'Patterns' && <Patterns {...stats} once={habit.mode === 'once'} />}
    {tab === 'Trends' && <Trends {...stats} habit={habit} />}
    {tab === 'Log' && <EntryLog habit={habit} today={dashboard.date} zone={dashboard.timezone} revision={revision} onChange={onChange} />}
  </div>
}

function Calendar({ base, query, revision, habit, dashboard, allYears, onChange }: StatsProps & {
  habit: Habit; dashboard: Dashboard; allYears: boolean; onChange: () => Promise<unknown>
}) {
  const days = useData<Daily>(base + '/daily?' + query, revision)
  return <DataState result={days}>{data => <HabitCalendar key={query} habit={habit} points={data.points} end={data.range.to}
    today={dashboard.date} zone={dashboard.timezone} weekStart={dashboard.week_start ?? 'monday'} allYears={allYears}
    revision={revision} onChange={onChange} />}</DataState>
}
