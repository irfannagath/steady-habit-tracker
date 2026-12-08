# Steady — Project Plan (seed document for a coding agent)

A single-user, self-hosted habit tracker that encourages consistency without making habits feel like a competition. It has a Python backend, a React frontend and a SQLite database. Its main value is **insights**: heatmaps, trends and time-of-day patterns for habits that are logged once or many times per day.

## 0. How to use this document (rules for the agent)

- Work **phase by phase** (Section 9), keeping the app usable as it grows.
- **Ask the user before making any huge assumption.** Stop and ask (one concise message, with your recommended default for each question) whenever a decision would:
  - change the data model or the shape of the public API after Phase 2;
  - affect deployment, hosting, security or privacy (e.g. auth, exposing the app to the internet);
  - delete, migrate or overwrite user data;
  - deviate from the stack in Section 2 or add a major dependency;
  - add or drop a feature from the must-have list in Section 6, or change what a metric means;
  - rest on a guess about how the user actually tracks or uses a habit.
- For small decisions (naming, folder structure, minor UI details), pick the simplest option and note it briefly when useful. Do not interrupt the user for these.
- Section 10 lists the working assumptions for this plan. Use them as defaults.
- Keep dependencies minimal. Do not add auth, multi-user support, cloud sync or a native mobile app (see Non-goals).
- Add focused checks for important behavior, especially statistics and date handling, as needed. Keep verification lightweight and practical.

- Use stable library versions and commit lockfiles where the package manager creates them.

## 1. Goals and non-goals

**Goals**
1. Track **positive** habits (e.g. gym) and **negative** habits (e.g. things to reduce or avoid).
2. Support habits logged **once per day** (check or uncheck) and habits logged **multiple times per day** (each occurrence is a timestamped event).
3. Show rich insights: averages, time-of-day patterns, heatmaps, bar and line charts, and calendar views over 30 days, 3 months, 6 months, 365 days and by calendar year.
4. Work well on a phone browser (mobile-first UI), because logging happens throughout the day.
5. Everything stored in a single SQLite file, easy to back up.

**Non-goals (v1)**
- Multi-user accounts, sign-up flows, social or gamification features, native mobile apps, cloud sync, push notifications. An optional single shared API token is allowed in Phase 6.

## 2. Tech stack (decided)

| Layer | Choice | Notes |
|---|---|---|
| Backend | Python 3.12+, **FastAPI**, Pydantic v2, pydantic-settings | Sync endpoints are fine (single user). |
| ORM / migrations | **SQLAlchemy 2.0** (typed models), **Alembic** | |
| DB | **SQLite** | Enable `PRAGMA foreign_keys=ON` and `journal_mode=WAL` on every connection. |
| Python tooling | **uv**, ruff, pytest, mypy (lenient) | |
| Frontend | **React + TypeScript + Vite** | |
| UI | Tailwind CSS + shadcn/ui | Mobile-first, dark mode supported. |
| Data fetching | TanStack Query | |
| Routing | React Router | |
| Typed API client | `openapi-typescript` + `openapi-fetch`, generated from FastAPI's OpenAPI schema | Add `make api-types`. |
| Charts | **Recharts** for bar, line, area, radar; **custom SVG components** for calendar heatmap and hour×weekday heatmap | Do not add a second charting library. |
| Dates (frontend) | date-fns | |
| Tests | pytest (backend), Vitest + Testing Library (frontend) | Playwright smoke test is a stretch goal. |

**Dev:** backend on `:8000`, Vite on `:5173` with a proxy for `/api`.
**Run:** `vite build`, then FastAPI can serve `frontend/dist` with SPA fallback. DB path comes from env `HABIT_DB_PATH` (default `./data/habits.db`). A simple local run is the initial target; container packaging can be added later if useful.

## 3. Repository layout

```
habit-tracker/
├── plan.md
├── README.md
├── Makefile                  # dev, seed, build (plus convenient checks as useful)
├── docs/decisions.md
├── backend/
│   ├── pyproject.toml
│   ├── alembic.ini  alembic/
│   ├── app/
│   │   ├── main.py           # app factory, static serving, routers
│   │   ├── config.py         # pydantic-settings
│   │   ├── db.py             # engine, session, pragmas
│   │   ├── models.py         # Habit, Entry, Setting
│   │   ├── schemas.py        # Pydantic request/response models
│   │   ├── api/              # habits.py, entries.py, stats.py, dashboard.py, settings.py, data_io.py
│   │   ├── services/         # habits.py, entries.py (business rules, tz handling)
│   │   └── stats/            # pure functions: ranges.py, daily.py, streaks.py, patterns.py, trends.py
│   ├── scripts/seed_demo.py  # realistic synthetic data generator
│   └── tests/
├── frontend/
│   └── src/ (api/, components/, charts/, pages/, hooks/, lib/)
└── (optional later) Dockerfile / compose configuration
```

Keep `stats/` as **pure functions** (input: lists of rows or dates; output: plain data) so they are trivial to unit test without a DB.

## 4. Domain model

### Core concepts
- **Habit** has a `polarity` (`positive` or `negative`) and a `mode` (`once` or `multiple`).
- **Entry** is one logged occurrence of a habit with a timestamp. For `once` habits there is at most one entry per local day. For `multiple` habits there can be many.
- Every habit has an optional **target**:
  - positive: minimum per day (default 1)
  - negative: maximum per day (default 0 for `once`; user-defined for `multiple`, e.g. a daily limit)
- **Day success rule** (applies uniformly everywhere: streaks, completion rate, heatmap coloring):
  - positive: `count_that_day >= target`
  - negative: `count_that_day <= target`

### Tables

```
habit
  id            INTEGER PK
  name          TEXT NOT NULL
  description   TEXT
  polarity      TEXT NOT NULL CHECK (polarity IN ('positive','negative'))
  mode          TEXT NOT NULL CHECK (mode IN ('once','multiple'))
  target        INTEGER            -- see rule above; NULL -> default
  unit_label    TEXT               -- e.g. "times", "cups"; display only
  color         TEXT               -- hex
  icon          TEXT               -- emoji or icon name
  tracking_start DATE NOT NULL     -- first day that counts for averages/streaks (default: creation date)
  sort_order    INTEGER NOT NULL DEFAULT 0
  archived_at   DATETIME
  created_at    DATETIME NOT NULL

entry
  id                INTEGER PK
  habit_id          INTEGER NOT NULL REFERENCES habit(id) ON DELETE CASCADE
  occurred_at       DATETIME NOT NULL   -- UTC
  local_date        DATE NOT NULL       -- user's local calendar date at the time of logging
  local_minute      INTEGER NOT NULL    -- 0..1439, minutes since local midnight
  quantity          INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1)
  note              TEXT
  created_at        DATETIME NOT NULL

setting              -- key/value
  key TEXT PK, value TEXT NOT NULL
  -- keys: timezone (IANA, default from env HABIT_TZ else "UTC"), week_start ("monday"|"sunday", default monday)

INDEXES: entry(habit_id, local_date), entry(habit_id, occurred_at), entry(habit_id, local_minute)
```

### Timezone rule (important)
- Compute and **store** `local_date` and `local_minute` at write time using the configured timezone. All aggregations use these stored columns, never runtime tz conversion in SQL. Historical data then stays stable if the timezone setting changes later.
- API accepts `occurred_at` as an ISO-8601 datetime with offset (or omitted, meaning "now"). Backdating is allowed; future timestamps are rejected (HTTP 422).

### Business rules
- `once` habits: logging a second entry on the same `local_date` returns 409. Provide a **toggle** endpoint that creates or deletes that day's entry. Enforce in the service layer with a test.
- Archiving hides a habit from the Today screen but keeps history and stats. Deleting a habit cascades to its entries (confirm in UI).
- **Averages and rates use "completed days" only:** days from `max(range_start, tracking_start)` to `yesterday`. Today is excluded from averages and shown separately as "so far". Days with zero entries inside that window count as zero (zero-fill).
- Week start follows the `week_start` setting. Use ISO weeks when it is Monday.
- Streak definitions:
  - **Current streak:** consecutive completed days ending yesterday (or today, if today's success rule is already satisfied) where the day-success rule holds.
  - **Longest streak:** the max such run since `tracking_start`.
  - For negative `multiple` habits also expose **time since last entry** (live, in hours) and **longest gap between entries**.

## 5. API (REST, prefix `/api/v1`)

Habits and entries
- `GET /habits?include_archived=false` · `POST /habits` · `GET|PATCH|DELETE /habits/{id}` · `POST /habits/{id}/archive` · `POST /habits/{id}/unarchive` · `PUT /habits/reorder`
- `GET /habits/{id}/entries?from=&to=&limit=&offset=` · `POST /habits/{id}/entries` (`occurred_at?`, `quantity?`, `note?`)
- `POST /habits/{id}/toggle?date=YYYY-MM-DD` (once-habits; default today)
- `PATCH /entries/{id}` · `DELETE /entries/{id}` (supports an Undo toast in the UI)

Dashboard
- `GET /dashboard/today` returns, for each active habit: today's count, target, success state, last entry time and current streak.

Stats (per habit; all accept a **range**, see below)
- `GET /habits/{id}/stats/summary`
- `GET /habits/{id}/stats/daily` — zero-filled series `[{date, count}]` plus a 7-day moving average
- `GET /habits/{id}/stats/weekly` and `/monthly` and `/yearly` — totals, avg per day, success rate per bucket
- `GET /habits/{id}/stats/by-hour` — 24 buckets (supports `bucket=30m`)
- `GET /habits/{id}/stats/by-weekday` — avg per weekday
- `GET /habits/{id}/stats/hour-weekday` — 7×24 matrix
- `GET /habits/{id}/stats/distribution` — number of days with 0, 1, 2, 3, 4+ entries
- `GET /habits/{id}/stats/intervals` — gaps between consecutive entries (mean, median, longest)
- `GET /habits/{id}/stats/compare?period=week|month` — this period vs previous, with delta

Cross-habit
- `GET /stats/overview?range=` — per-habit headline numbers for the Insights page
- `GET /stats/correlation?habit_a=&habit_b=&range=` — (Phase 7)

Settings and data
- `GET|PUT /settings` · `GET /export?format=json|csv` · `POST /import` (JSON)

### Range parameter (shared by all stats endpoints)
`range` accepts: `30d`, `3m`, `6m`, `365d`, `ytd`, `year:2025`, `all`, or explicit `from=YYYY-MM-DD&to=YYYY-MM-DD`. Implement once in `stats/ranges.py` (pure function, anchored to "today" in the user's timezone) with unit tests for month-length and leap-year edge cases. Rolling ranges end at **today**; `3m` and `6m` mean calendar-month subtraction from today.

### Example response shapes
```jsonc
// GET /habits/1/stats/summary?range=30d
{ "habit_id": 1, "range": {"from": "2026-10-11", "to": "2026-11-09"},
  "total": 87, "days_counted": 29, "avg_per_day": 3.0, "avg_per_week": 21.0,
  "avg_per_active_day": 3.4, "active_days": 26, "success_rate": 0.62,
  "current_streak": 4, "longest_streak": 9,
  "best_day": {"date": "2026-10-20", "count": 1}, "worst_day": {"date": "2026-10-17", "count": 8},
  "peak_hour": 21, "last_entry_at": "2026-11-09T14:05:00Z", "hours_since_last": 3.2 }

// GET /habits/1/stats/by-hour?range=90d
{ "bucket_minutes": 60, "buckets": [{"hour": 0, "count": 2}, ..., {"hour": 23, "count": 11}],
  "peak": {"hour": 21, "share": 0.18} }
```

## 6. Insights catalogue (the product's core)

Each item lists the chart type and the exact definition, so results are testable. The first block is **must-have (MVP)**.

### Must-have
| # | Insight | Definition | Visual |
|---|---|---|---|
| 1 | **Average per day, by week** | For each week in the range: `total_in_week / days_counted_in_week` (partial first/last weeks use their real day count). Also show the overall average. | Line chart with an overall average reference line |
| 2 | **Time of day with most entries** | Count of entries per local hour (24 buckets, optional 30-minute buckets). Peak hour and its % share. Plus 4 day-part buckets: night 00–06, morning 06–12, afternoon 12–18, evening 18–24. | Bar chart (24h) + radial/clock chart |
| 3 | **Calendar heatmap** | One cell per day, intensity by count. Rows are weekdays, columns are weeks (GitHub style), with month labels and a legend. | Custom SVG component |
| 4 | **Calendar range views** | Presets: Last 30 days, 3 months, 6 months, 365 days, and a **Year picker** (each calendar year with data). "All years" stacks one heatmap per year. Plus a month-grid view where clicking a day shows and edits that day's entries. | Range selector + heatmap / month grid |
| 5 | **Daily series + trend** | Zero-filled daily counts and a 7-day moving average. | Bar (daily) + line (moving avg) combo |
| 6 | **Weekly / monthly / yearly totals** | Sum and average per day per bucket, with success rate. | Bar charts |
| 7 | **Streaks and success rate** | Current and longest streak, % of days meeting the success rule over 7, 30, 90 days and all time. | Stat cards |
| 8 | **Average by weekday** | Mean count per weekday (Mon–Sun) using zero-filled days. | Bar chart |
| 9 | **Hour × weekday heatmap** | 7×24 grid of entry counts (e.g. "Friday evenings are worst"). | Custom SVG grid |

### Nice-to-have (Phase 5–7)
- **Period comparison:** this week vs last week, this month vs last month, with delta and % change (arrow colored by polarity).
- **Count distribution:** how many days had 0, 1, 2, 3, 4+ entries.
- **Gaps between entries:** mean, median and longest gap. Live "time since last entry" for negative habits.
- **Limit tracking** (negative or capped habits): days over the limit, a limit line on the daily chart, and a weekly budget bar.
- **Best and worst weeks/months**, personal records, milestone badges (e.g. 7/30/100-day streaks).
- **Cross-habit correlation:** compare two habits per day (e.g. "on gym days, count of X averages N vs M"). Show as a simple comparison table, not a statistical claim.
- **Auto-generated insight sentences** from the numbers above (e.g. "Most entries happen between 21:00–22:00", "Your weekly average fell 18% vs last month"). Compute these on the backend, deterministically, with no LLM.
- Cumulative total line; year-over-year comparison by month.

### Color semantics
- Positive habit: higher count = stronger green. Negative habit: higher count = stronger warm color (amber to red), 0 = neutral.
- If a target is set, mark days that miss it with a subtle outline. Always provide a colorblind-safe palette option, and don't rely on color alone for success or failure.

## 7. Frontend

Mobile-first, bottom navigation, with a sidebar on desktop.

**Pages**
1. **Today** — a card per active habit.
   - `once` habit: large check toggle, shows the time it was logged.
   - `multiple` habit: big **+1** button, today's count vs target, last-entry time ("3h ago"), long-press or secondary action to log at a custom time and add a note. Undo toast after each log.
   - Streak badge and a mini 14-day sparkline per card.
2. **Habits** — create and edit (name, polarity, mode, target, color, icon, unit, tracking start), reorder, archive.
3. **Habit detail** (tabs): *Overview* (stat cards, daily series, weekly averages) · *Calendar* (range presets, year picker, heatmap, month grid) · *Patterns* (hour bar, clock chart, hour×weekday heatmap, weekday bars) · *Trends* (weekly/monthly/yearly bars, comparison) · *Log* (paginated entries with edit and delete).
4. **Insights** — cross-habit overview, headline cards and auto-generated sentences.
5. **Settings** — timezone, week start, theme, export and import.

**Frontend rules**
- A single global **range selector** component with the presets from Section 5. The selected range lives in the URL query string (shareable and back-button friendly).
- Chart components are presentational: they take already-fetched data as props, plus loading, empty and error states.
- Empty states matter: a new habit with no data must render cleanly with hints, not broken charts.
- Optimistic updates for logging and undo; invalidate the relevant TanStack Query keys.
- Accessibility: charts get text summaries (`aria-label` or a visually hidden table); touch targets at least 44px.

## 8. Demo data and practical checks

- `scripts/seed_demo.py`: generates ~2 years of realistic data for ~5 habits so charts can be developed against real shapes. Example habits:
  - positive once-daily "Gym" (~4/week, weekday bias, a gap or two)
  - positive multiple "Water" (target 8, spread through the day)
  - negative multiple with limit 5 and an evening peak, with a gradual downward trend
  - negative once-daily
  - a habit created mid-way, to exercise the `tracking_start` rule
  The generator must be deterministic (seeded RNG) and exposed as `make seed`.
- **Focused backend checks (as useful, e.g. pytest with in-memory SQLite):**
  - range parsing (leap years, month ends, year boundaries);
  - the once-per-day constraint and toggle;
  - timezone handling (an entry at 23:30 local must land on the right `local_date`, and tz changes must not rewrite history);
  - zero-fill and denominators (`tracking_start`, partial weeks, today excluded);
  - streak logic for positive, negative, once and multiple habits;
  - by-hour, weekday and hour×weekday aggregations;
  - one golden-file test for the summary on a small hand-computed dataset.
- **Focused frontend checks (optional):** the range selector, heatmap color scale and legend, and Today page logging with undo.

## 9. Phased delivery (each phase leaves a usable working state)

**Phase 0 — Defaults.** Use the Section 10 working assumptions unless the user has already specified otherwise. Ask only about an unresolved choice that blocks implementation. At minimum settle:
1. **Where it will run:** only on the user's own machine or home network, or on a public server? (This decides whether auth, HTTPS and the optional API token are needed.)
2. **Timezone:** which IANA timezone to use as the default.
3. **Data model:** one timestamped row per occurrence (proposed), versus daily counts only. This is hard to change later because time-of-day insights depend on it.
4. **Day-success rule and targets:** the proposed positive minimum / negative maximum rule, and the "completed days only" rule for averages.
5. **Stack:** confirm FastAPI, SQLAlchemy and Recharts, or substitute.
6. **Anything the user wants to add or drop** in the Section 6 insights list.
Note any meaningful changes briefly, update this plan if needed, then start Phase 1.
*Done when:* any blocking choices are settled.

**Phase 1 — Scaffold.** Repo layout, uv project, FastAPI hello endpoint plus `/api/v1/health`, Vite React app with Tailwind and shadcn/ui, dev proxy, a convenient way to run both apps, and Alembic initialised.
*Done when:* the frontend can call the backend and both apps run locally.

**Phase 2 — Core backend.** Models, migrations, settings (timezone), habits and entries CRUD, toggle, tz-aware `local_date` and `local_minute`, business rules, dashboard/today endpoint, `seed_demo.py`.
*Done when:* core habit and entry flows work, and demo data can be generated.

**Phase 3 — Stats engine.** `stats/` pure functions, `ranges.py`, all MVP endpoints (summary, daily, weekly/monthly/yearly, by-hour, by-weekday, hour-weekday), with focused checks for calculations and date boundaries.
*Done when:* endpoints return sensible results against the demo data.

**Phase 4 — Frontend core.** API client, Today page (log, undo, toggle), Habits management page, app shell and navigation, theme.
*Done when:* you can create habits and log once/multiple entries from a phone-sized viewport.

**Phase 5 — Insight visuals.** Habit detail page: stat cards, daily bar + moving average, weekly average line, by-hour bar and clock chart, weekday bars, hour×weekday heatmap, calendar heatmap with all range presets and year picker, month grid with day editing, Log tab. Global range selector in the URL.
*Done when:* the selected MVP insights are visible, demo data can be used to review them, and empty states are handled.

**Phase 6 — Polish and ship.** Insights page, settings page, export/import (JSON and CSV), and a README with local setup and backup steps. Add PWA support, a SQLite backup script, or Docker packaging only if they help with the intended way of using the app. *Optional:* a shared bearer token if the app will be exposed beyond a trusted local network.
*Done when:* the app supports the chosen core workflows and its data can be backed up and restored.

**Phase 7 — Stretch.** Auto-generated insight sentences, correlation view, count distribution, intervals, weekly targets (e.g. gym 3×/week), milestone badges, notes search, Playwright smoke test.

## 10. Working assumptions

These are settled decisions.Use them. Dont confirm with user again.

- Single user, single device or browser at a time is fine; no auth by default.
- One `entry` row per occurrence; `quantity` defaults to 1 and is summed in aggregations.
- Averages exclude today and days before `tracking_start`.
- Default timezone comes from `HABIT_TZ` (else UTC) and is editable in Settings. Week starts on Monday.
- The source of truth is the SQLite file; export/import is JSON for full fidelity and CSV for spreadsheets.

## 11. Definition of done (whole project)

- All Section 6 must-have insights work for any habit and any range preset.
- Both `once` and `multiple` habits, positive and negative, behave per Section 4.
- Usable comfortably on a phone; installable as a PWA.
- Runs locally with the data stored in a SQLite file.
- README explains setup, seeding and basic data backup.
