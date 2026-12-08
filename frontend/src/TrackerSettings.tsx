import { useState } from 'react'
import { write } from './api'
import { DataState } from './InsightControls'
import { useData } from './insightData'

type Settings = { timezone: string; week_start: 'monday' | 'sunday' }

export function TrackerSettings({ preference, onThemeChange, colorblind, onPaletteChange, revision, onChange }: {
  preference: string | null; onThemeChange: (value: string | null) => void
  colorblind: boolean; onPaletteChange: (enabled: boolean) => void
  revision: number; onChange: () => Promise<unknown>
}) {
  const settings = useData<Settings>('/settings', revision)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  async function perform(action: () => Promise<string>) {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const message = await action()
      await onChange()
      setStatus(message)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not complete the request.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="insight-page">
    <div className="page-heading"><h1>Settings</h1></div>
    {error && <p className="error" role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
    <section className="insight-section">
      <h2>Dates and weeks</h2>
      <p className="chart-note">Changing timezone affects new entries and the start of today. Saved entry dates and times stay as logged.</p>
      <DataState result={settings}>{data => <form className="insight-controls" key={data.timezone + data.week_start} onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        void perform(async () => {
          await write('/settings', 'PUT', { timezone: String(form.get('zone')).trim(), week_start: form.get('week') })
          return 'Date settings saved.'
        })
      }}>
        <label>Timezone (IANA name) <input name="zone" required placeholder="Asia/Kolkata" defaultValue={data.timezone} /></label>
        <label>Week starts on <select name="week" defaultValue={data.week_start}>
          <option value="monday">Monday</option><option value="sunday">Sunday</option>
        </select></label>
        <button className="primary" disabled={busy}>Save date settings</button>
      </form>}</DataState>
    </section>
    <section className="insight-section">
      <h2>Appearance</h2>
      <div className="insight-controls">
        <label>Theme <select value={preference ?? 'system'} onChange={event => onThemeChange(event.target.value === 'system' ? null : event.target.value)}>
          <option value="system">Use device setting</option><option value="light">Light</option><option value="dark">Dark</option>
        </select></label>
        <label>Chart palette <select value={colorblind ? 'colorblind' : 'default'} onChange={event => onPaletteChange(event.target.value === 'colorblind')}>
          <option value="default">Habit colors</option><option value="colorblind">Colorblind-safe</option>
        </select></label>
      </div>
    </section>
    <section className="insight-section">
      <h2>Backup and restore</h2>
      <p className="chart-note">JSON keeps habits, entries, and date settings. CSV exports entries for spreadsheets.</p>
      <div className="insight-controls">
        <a className="primary" href="/api/v1/export?format=json" download>Download JSON</a>
        <a className="primary" href="/api/v1/export?format=csv" download>Download CSV</a>
      </div>
      <p className="chart-note" id="restore-help">Restore a JSON backup into an empty tracker. Existing habits, including archived ones, are never overwritten.</p>
      <form className="insight-controls" aria-describedby="restore-help" onSubmit={event => {
        event.preventDefault()
        const form = event.currentTarget
        const file = new FormData(form).get('backup')
        if (!(file instanceof File) || !file.size) return
        void perform(async () => {
          let bundle: unknown
          try {
            bundle = JSON.parse(await file.text())
          } catch {
            throw new Error('This file is not valid JSON. Choose a Habit Tracker JSON backup.')
          }
          if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) throw new Error('Choose a Habit Tracker JSON backup.')
          const restored = await write<{ habits: number; entries: number }>('/import', 'POST', bundle)
          form.reset()
          return 'Restored ' + restored.habits + ' habits and ' + restored.entries + ' entries.'
        })
      }}>
        <label>JSON backup <input name="backup" type="file" accept=".json,application/json" required /></label>
        <button className="primary" disabled={busy}>Restore backup</button>
      </form>
    </section>
  </div>
}
