# Decisions

Settled product assumptions (plan section 10 — do not revisit):

- Single user, no auth by default. The app is for one person on their own machine.
- One `entry` row per occurrence. `quantity` defaults to 1 and is summed in every aggregation and in the day-success count.
- Averages and rates use completed days only: from `max(range start, tracking_start)` through yesterday. Today is excluded and shown separately.
- Default timezone comes from `HABIT_TZ`, otherwise UTC, and can be changed later without rewriting stored `local_date` / `local_minute`. Week starts on Monday unless the setting says Sunday.
- SQLite is the source of truth.

Small choices made while building (phases 0–5):

- Negative habits with a null target default to 0, including `multiple` mode. Positive habits with a null target default to 1.
- `30d` and `365d` are inclusive windows ending today (30 and 365 calendar days). `3m` and `6m` subtract that many calendar months from today and clamp the day to the target month’s length.
- A `to` date after today is clamped to today. A `from` date after today is HTTP 422. When `from`/`to` and `range` are both sent, `from`/`to` win. Omitted range defaults to `30d`. `all` starts at `tracking_start`. `year:YYYY` for a past year is 1 Jan–31 Dec; the current year ends today.
- Streaks, success rates over 7/30/90/all, and last-entry fields ignore the selected range. They run from `tracking_start`.
- Daily series, by-hour, and hour×weekday include today. Weekly, monthly, and yearly buckets, weekday averages, best/worst day, and the summary averages do not.
- The 7-day moving average stays null until seven daily points exist, then it is a trailing mean.
- Peak hour and heatmaps sum `quantity`. Ties pick the earlier hour. Best day is the highest count for a positive habit and the lowest for a negative habit; worst day is the opposite. Ties pick the earliest date.
- Summary adds `success_rates` (`7d`, `30d`, `90d`, `all`) and by-hour adds `day_parts` (night 00–06, morning 06–12, afternoon 12–18, evening 18–24) so the must-have cards can be drawn from those payloads.
- The dashboard adds `recent_counts` (14 days, oldest first, null before `tracking_start`) and `today_last_entry_at` for the sparkline and the once-habit timestamp.
- Entry lists include `total` for pagination.
- `occurred_at` must include an offset. Naive datetimes are 422. Times more than 5 seconds in the future are 422.
- Toggle on a `multiple` habit is 409. A backdated toggle is stored at 12:00 in the user’s timezone; toggling today uses the current time.
- Switching a habit to `once` is 409 when any local day already has more than one entry. `tracking_start` in the future is 422. `once` entries always store quantity 1.
- `PUT /habits/reorder` requires every habit id exactly once.
- The app runs Alembic upgrade on startup. `tzdata` is a dependency because Windows Python has no IANA database.
- `make seed` loads the demo only into an empty database. `make seed-reset` deletes habits and entries first.
- Root `.env` is loaded by backend settings for both the app and demo seeder. `HABIT_DB_PATH` selects the active SQLite file; `.env.example` documents the default personal path.
- Period comparison (Trends tab) lines up the previous week or month to the same number of elapsed days and includes today on both sides. Days before `tracking_start` are dropped.
- Habit reorder in the UI is up/down buttons. The colorblind palette and the light/dark theme live in `localStorage` until the Phase 6 settings page exists.
- Weekday numbers in the API are Monday = 0 through Sunday = 6. Monday week-start buckets are labelled as ISO weeks; Sunday week-start buckets are labelled by their Sunday date.
- Insight reads wait one microtask so React Strict Mode can discard its first effect before it sends a request. Changing a tab or range still cancels in-flight reads that the view no longer needs.

Phase 6 keeps theme (including system mode) and the colorblind palette in browser storage; timezone and week start stay in SQLite. JSON import restores into an empty database in one transaction and retains stored local dates and minutes. CSV is an entry ledger for spreadsheets, not an import format. Insights includes archived habits and omits the generated sentences reserved for Phase 7.
