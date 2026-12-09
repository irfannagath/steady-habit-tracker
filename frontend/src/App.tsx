import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent } from 'react'
import { CrossHabitInsights } from './CrossHabitInsights'
import { TrackerSettings } from './TrackerSettings'
import { Activity } from './Activity'
import { api, write, type Card, type Dashboard, type Habit } from './api'
import './App.css'
import './Insights.css'

const HabitInsights = lazy(() => import('./HabitInsights').then(module => ({ default: module.HabitInsights })))

const paths = {
  brand: 'M4 20V4h14v16H4Zm4-11h6m-6 4h6m-6 4h3m7-10h2m-2 5h2m-2 5h2',
  today: 'M4 6h16v14H4zM8 3v6m8-6v6M4 11h16m-11 4 2 2 4-4',
  habits: 'M5 6h14M5 12h14M5 18h14M3 6h.01M3 12h.01M3 18h.01',
  insights: 'M4 19h16M6 15v-3m6 3V6m6 9V9',
  settings: 'M4 7h16M4 17h16M9 4v6m6 4v6',
  sun: 'M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  moon: 'M20.5 15A9 9 0 0 1 9 3.5 9 9 0 1 0 20.5 15Z',
  add: 'M12 5v14M5 12h14',
  check: 'm5 12 4 4L19 6',
  build: 'M4 16l5-5 4 3 7-8m-6 0h6v6',
  reduce: 'm4 8 5 5 4-3 7 8m-6 0h6v-6',
  close: 'm6 6 12 12M18 6 6 18',
  refresh: 'M20 10a8 8 0 1 0-2 8m2-14v6h-6',
} as const

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

const headlineDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
const habitPath = (id: number) => '/habits/' + id
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.'


export default function App() {
  const [location, setLocation] = useState(() => window.location.hash)
  const route = location.split('?')[0] || '#today'
  const params = new URLSearchParams(location.split('?')[1])
  const detailId = route.match(/^#habits\/(\d+)$/)?.[1]
  const page = detailId || ['#habits', '#new-habit'].includes(route) ? 'habits' : route === '#insights' ? 'insights' : route === '#settings' ? 'settings' : 'today'
  const [dashboard, setDashboard] = useState<Dashboard>()
  const [habits, setHabits] = useState<Habit[]>([])
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [name, setName] = useState('')
  const [mode, setMode] = useState('once')
  const [polarity, setPolarity] = useState('positive')
  const [notice, setNotice] = useState<{ message: string; undo: () => Promise<unknown> }>()
  const [preference, setPreference] = useState(() => localStorage.getItem('habit-theme'))
  const [colorblind, setColorblind] = useState(() => localStorage.getItem('habit-colorblind') === 'true')
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const dark = preference ? preference === 'dark' : systemDark

  useEffect(() => {
    const change = () => setLocation(window.location.hash)
    window.addEventListener('hashchange', change)
    const query = matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemDark(query.matches)
    query.addEventListener('change', update)
    return () => {
      window.removeEventListener('hashchange', change)
      query.removeEventListener('change', update)
    }
  }, [])
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light' }, [dark])
  useEffect(() => {
    if (page === 'habits' && window.location.hash === '#new-habit') {
      document.getElementById('habit-name')?.focus()
    }
  }, [page])

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const [today, all] = await Promise.all([
      api<Dashboard>('/dashboard/today', { signal }),
      api<Habit[]>('/habits?include_archived=true', { signal }),
    ])
    if (signal?.aborted) return
    setDashboard(today)
    setHabits(all)
    setRevision(value => value + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => refresh(controller.signal)).catch(error => {
      if (!controller.signal.aborted) setError(errorText(error))
    })
    return () => controller.abort()
  }, [refresh])

  async function run(action?: () => Promise<unknown>) {
    setPending(true)
    setError('')
    try {
      await action?.()
      await refresh()
    } catch (error) {
      setError(errorText(error))
    } finally {
      setPending(false)
    }
  }

  function log(card: Card) {
    const path = habitPath(card.habit.id)
    void run(async () => {
      if (card.habit.mode === 'once') {
        const toggle = path + '/toggle?date=' + dashboard?.date
        const result = await write<{ deleted: boolean }>(toggle, 'POST')
        setNotice({ message: result.deleted ? 'Check-in removed' : 'Check-in saved', undo: () => write(toggle, 'POST') })
      } else {
        const entry = await write<{ id: number }>(path + '/entries', 'POST', {})
        setNotice({ message: 'Entry saved', undo: () => write('/entries/' + entry.id, 'DELETE') })
      }
    })
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      await write('/habits', 'POST', { name, mode, polarity })
      setName('')
    })
  }

  function changeTheme(value: string | null) {
    setPreference(value)
    if (value) localStorage.setItem('habit-theme', value)
    else localStorage.removeItem('habit-theme')
  }

  function switchTheme() {
    changeTheme(dark ? 'light' : 'dark')
  }

  const detail = habits.find(habit => String(habit.id) === detailId)
  const cards = dashboard?.habits ?? []
  const buildCards = cards.filter(card => card.habit.polarity === 'positive')
  const goalsMet = buildCards.filter(card => card.success).length
  const activeCount = habits.filter(habit => !habit.archived_at).length
  const archivedCount = habits.length - activeCount

  return (
    <div className="shell" data-colorblind={colorblind}>
      <a className="skip" href="#content" onClick={event => {
        event.preventDefault()
        document.getElementById('content')?.focus()
      }}>Skip to content</a>
      <header className="rail">
        <a href="#today" className="brand"><span className="brand-mark"><Icon name="brand" /></span> Steady</a>
        <nav aria-label="Main navigation">
          <a href="#today" aria-current={page === 'today' ? 'page' : undefined}><Icon name="today" /> Today</a>
          <a href="#habits" aria-current={page === 'habits' ? 'page' : undefined}><Icon name="habits" /> Habits</a>
          <a href="#insights" aria-current={page === 'insights' ? 'page' : undefined}><Icon name="insights" /> Insights</a>
          <a href="#settings" aria-current={page === 'settings' ? 'page' : undefined}><Icon name="settings" /> Settings</a>
        </nav>
        <button type="button" className="theme" onClick={switchTheme} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
          <Icon name={dark ? 'sun' : 'moon'} /><span>{dark ? 'Light mode' : 'Dark mode'}</span>
        </button>
      </header>

      <main id="content" tabIndex={-1}>
        {page === 'insights' ? <CrossHabitInsights params={params} dashboard={dashboard} habits={habits} revision={revision} /> :
        page === 'settings' ? <TrackerSettings preference={preference} onThemeChange={changeTheme} colorblind={colorblind}
          onPaletteChange={enabled => {
            setColorblind(enabled)
            localStorage.setItem('habit-colorblind', String(enabled))
          }} revision={revision} onChange={refresh} /> :
        detailId ? (
          detail && dashboard ? <Suspense fallback={<p className="empty" role="status">Loading habit views…</p>}><HabitInsights key={detail.id} habit={detail} dashboard={dashboard} params={params} revision={revision} onChange={refresh} /></Suspense> :
            <p className="empty" role="status">{error || (dashboard ? 'Habit not found.' : 'Loading habit…')} <a href="#habits">All habits</a></p>
        ) : <>
        <div className="page-heading">
          <div>
            <h1>{page === 'today' ? 'Today' : 'Habits'}</h1>
            {page === 'today' && dashboard ? <p>{headlineDate.format(new Date(dashboard.date))}</p> :
              page === 'habits' && dashboard ? <p>{activeCount} active · {archivedCount} archived</p> : null}
          </div>
          <div className="heading-actions">
            <button type="button" className="icon-button" aria-label="Refresh" title="Refresh" disabled={pending} onClick={() => void run()}><Icon name="refresh" /></button>
            <a className="primary" href="#new-habit" onClick={() => {
              requestAnimationFrame(() => document.getElementById('habit-name')?.focus())
            }}><Icon name="add" /> New habit</a>
          </div>
        </div>
        {error && <p className="error" role="alert">{error} <button type="button" onClick={() => void run()} disabled={pending}>Retry</button></p>}

        {page === 'today' ? (
          <div className="workspace">
            <section className="daily" aria-labelledby="daily-title">
              <div className="section-heading"><h2 id="daily-title">Daily check-in</h2>
                {buildCards.length > 0 && <span>{goalsMet} of {buildCards.length} build {buildCards.length === 1 ? 'goal' : 'goals'} met</span>}
              </div>
              {!dashboard ? <p className="empty" role="status">{error ? 'Your habits are unavailable.' : 'Loading your habits…'}</p> :
                cards.length === 0 ? <div className="empty"><p>No active habits yet.</p><a href="#habits">Add or restore a habit</a></div> :
                <ul className="ledger">{cards.map(card => (
                  <li className="habit-row" key={card.habit.id}>
                    <span className="habit-mark" data-polarity={card.habit.polarity}><Icon name={card.habit.polarity === 'positive' ? 'build' : 'reduce'} /></span>
                    <div className="habit-copy">
                      <h3><a href={'#habits/' + card.habit.id}>{card.habit.name}</a></h3>
                      <p>{card.habit.polarity === 'positive' ? `Goal ${card.target}` : `Limit ${card.target} · ${card.success ? 'Within limit' : 'Over limit'}`} · {card.current_streak}-day streak</p>
                    </div>
                    {card.habit.mode === 'multiple' && <div className="habit-count"><strong>{card.today_count}</strong><span>today</span></div>}
                    <button type="button" className="log" disabled={pending}
                      aria-pressed={card.habit.mode === 'once' ? card.today_count > 0 : undefined}
                      aria-label={card.habit.mode === 'once' ? 'Check in: ' + card.habit.name : 'Log one: ' + card.habit.name}
                      onClick={() => log(card)}>
                      {card.habit.mode === 'multiple' ? '+1' : <><Icon name={card.today_count ? 'check' : 'add'} /><span className="log-text">{card.today_count ? 'Logged' : 'Log'}</span></>}
                    </button>
                  </li>
                ))}</ul>}
            </section>
            {dashboard && <Activity habits={habits} date={dashboard.date} revision={revision} />}
          </div>
        ) : (
          <div className="workspace manage">
            <section aria-labelledby="manage-title">
              <div className="section-heading"><h2 id="manage-title">Your habits</h2></div>
              {!habits.length ? <p className="empty">{dashboard ? 'Your habits will appear here.' : 'Waiting for habits…'}</p> :
                <ul className="ledger">{habits.map(habit => (
                  <li className="habit-row manage-row" key={habit.id}>
                    <span className="habit-mark" data-polarity={habit.polarity}><Icon name={habit.polarity === 'positive' ? 'build' : 'reduce'} /></span>
                    <div className="habit-copy"><h3><a href={'#habits/' + habit.id}>{habit.name}</a></h3><p>{habit.polarity === 'positive' ? 'Build' : 'Reduce'} · {habit.mode === 'once' ? 'Once daily' : 'Multiple daily'}{habit.archived_at ? ' · Archived' : ''}</p></div>
                    <div className="row-actions">
                      <button type="button" disabled={pending} onClick={() => void run(() => write(habitPath(habit.id) + (habit.archived_at ? '/unarchive' : '/archive'), 'POST'))}>{habit.archived_at ? 'Restore' : 'Archive'}</button>
                      <button type="button" className="danger" disabled={pending} onClick={() => {
                        if (window.confirm('Delete ' + habit.name + ' and its entries?')) void run(() => write(habitPath(habit.id), 'DELETE'))
                      }}>Delete</button>
                    </div>
                  </li>
                ))}</ul>}
            </section>
            <form className="activity add-form" onSubmit={create}>
              <h2>New habit</h2>
              <label>Name<input id="habit-name" required maxLength={80} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Morning walk" /></label>
              <label>Direction<select value={polarity} onChange={event => setPolarity(event.target.value)}><option value="positive">Build a habit</option><option value="negative">Reduce a habit</option></select></label>
              <label>Frequency<select value={mode} onChange={event => setMode(event.target.value)}><option value="once">Once per day</option><option value="multiple">Multiple per day</option></select></label>
              <button className="primary" disabled={pending}><Icon name="add" /> Add habit</button>
            </form>
          </div>
        )}
        </>}
      </main>
      {notice && <div className="notice">
        <span role="status"><Icon name="check" /> {notice.message}</span>
        <button type="button" disabled={pending} onClick={() => void run(async () => {
          await notice.undo()
          setNotice(undefined)
        })}>Undo</button>
        <button type="button" aria-label="Dismiss notification" className="icon-button" onClick={() => setNotice(undefined)}><Icon name="close" /></button>
      </div>}
    </div>
  )
}
