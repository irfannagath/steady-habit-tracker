# Steady

An encouraging, single-user habit tracker that keeps the focus on consistency, not competition. Steady offers insights through heatmaps, trends, and time-of-day patterns. The API is FastAPI, the UI is React, and everything lives in one SQLite file.

## Setup

Requirements: Python 3.12+, [uv](https://docs.astral.sh/uv/), and Node.js. GNU make is optional.

```bash
cd backend
uv sync
cd ../frontend
npm install
```

Copy nothing to get started. The database file is `data/habits.db`. Set `HABIT_DB_PATH` to move it, and `HABIT_TZ` (an IANA name such as `Asia/Kolkata`) for the default timezone.

## Develop

```bash
npm run dev
```

Run this command from the project root after installing the dependencies above. On PowerShell, use `npm.cmd run dev` if script execution is disabled. The API listens on [http://127.0.0.1:8000](http://127.0.0.1:8000) and Vite on [http://127.0.0.1:5173](http://127.0.0.1:5173). The dev server proxies `/api` to the API. Press Ctrl+C to stop both servers.

## Habit insights

Open a habit from Today or Habits to see Overview, Calendar, Patterns, Trends, and Log. Use the date range control to share or bookmark a view. In the calendar, select a day to add, edit, or delete entries. The Insights page summarizes active and archived habits across a shared range.

## Demo data

Use a separate SQLite path so demo habits never mix with personal data. For example, in PowerShell from the project root:

```powershell
$env:HABIT_DB_PATH = Join-Path $env:TEMP ("habit-demo-" + [guid]::NewGuid() + ".db")
Push-Location backend
uv run --locked python scripts/seed_demo.py
Pop-Location
npm.cmd run dev
```

`make seed` is equivalent to running the seeder directly. It refuses a nonempty tracker. `make seed-reset` replaces habits and entries in the selected database; use it only for disposable demo data.

## Run the production build locally

```bash
cd frontend
npm run build
cd ../backend
uv run --locked uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). This is a local single-user app without authentication.

## Back up and restore

- In **Settings → Backup and restore**, download **JSON** for a full backup. It preserves IDs, archived habits, settings, and the local dates and times stored with each entry. Theme and chart palette are browser preferences and are not in the backup.
- Restore the JSON into an **empty** tracker. To restore beside your existing database, stop the app, set `HABIT_DB_PATH` to a new file, restart it, then select the JSON backup in Settings. The restore is atomic and rejects pre-existing habits, including archived ones.
- Download **CSV** as an entry ledger for spreadsheets. It is not a restore format.
- For a file-level backup, stop the app before copying the SQLite file. If SQLite sidecar files are still present, use the SQLite online backup command instead of copying the main file alone.

## Checks

From `backend`: `uv run --locked pytest`, `uv run --locked ruff check .`, `uv run --locked ruff format --check .`, and `uv run --locked mypy app`. From `frontend`: `npm run lint` and `npm run build`.

### Troubleshooting a local API 404

If a new API endpoint returns 404 but the health endpoint works, stop the old dev processes and restart from the project root with the current checkout. Vite requires port 5173 rather than silently serving on a different port. The API must be running on port 8000 for the dev proxy.
