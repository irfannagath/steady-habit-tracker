import type { ReactNode } from 'react'
import type { useData } from './insightData'

export function DataState<T>({ result, children }: {
  result: ReturnType<typeof useData<T>>
  children: (data: T) => ReactNode
}) {
  if (result.error) return <p className="error" role="alert">{result.error} <button onClick={result.retry}>Retry</button></p>
  if (!result.data) return <p className="empty" role="status">Loading…</p>
  return children(result.data)
}

const presets = [
  ['30d', 'Last 30 days'], ['3m', 'Last 3 months'], ['6m', 'Last 6 months'],
  ['365d', 'Last 365 days'], ['ytd', 'Year to date'], ['all', 'All years'],
]

export function RangeSelector({ params, years, onChange }: {
  params: URLSearchParams; years: string[]; onChange: (next: URLSearchParams) => void
}) {
  const range = params.get('range') ?? '30d'
  const custom = params.has('from') || params.has('to')
  const availableYears = [...new Set([...years, ...(range.startsWith('year:') ? [range.slice(5)] : [])])]
  return <form className="insight-controls" key={params.toString()} onSubmit={event => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const next = new URLSearchParams()
    for (const name of ['from', 'to']) {
      const value = String(form.get(name) ?? '')
      if (value) next.set(name, value)
    }
    onChange(next)
  }}>
    <label>Date range <select value={custom ? 'custom' : range} onChange={event => {
      const value = event.target.value
      if (value === 'custom') onChange(new URLSearchParams({ from: '', to: '' }))
      else onChange(new URLSearchParams({ range: value }))
    }}>
      {presets.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      {!!availableYears.length && <optgroup label="Calendar year">
        {availableYears.sort().reverse().map(year => <option key={year} value={'year:' + year}>{year}</option>)}
      </optgroup>}
      <option value="custom">Custom dates</option>
    </select></label>
    {custom && <>
      <label>From <input type="date" name="from" defaultValue={params.get('from') ?? ''} /></label>
      <label>To <input type="date" name="to" defaultValue={params.get('to') ?? ''} /></label>
      <button className="primary" type="submit">Apply dates</button>
    </>}
  </form>
}

