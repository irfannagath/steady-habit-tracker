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

The root `.env` file selects the database used by both the app and demo seeder. It starts with `HABIT_DB_PATH=./data/habits.db`. Change that path to switch databases, then restart the app. `.env` is local and ignored by Git; if it is missing, copy `.env.example` to `.env`. You can also set `HABIT_TZ` there (an IANA name such as `Asia/Kolkata`); it defaults to UTC.

## Develop

```bash
npm run dev
```

Run this command from the project root after installing the dependencies above. On PowerShell, use `npm.cmd run dev` if script execution is disabled. The API listens on [http://127.0.0.1:8000](http://127.0.0.1:8000) and Vite on [http://127.0.0.1:5173](http://127.0.0.1:5173). The dev server proxies `/api` to the API. Press Ctrl+C to stop both servers.

### Use Steady on your phone

Connect your phone and computer to the same trusted Wi-Fi network. If the dev servers are already running, stop them with Ctrl+C. From the project root, run:

```powershell
npm.cmd run dev -- --lan
```

On your phone, open the `Network` URL printed by Vite. On Windows, `ipconfig` shows the IPv4 address under the Wi-Fi adapter. For example, if the address is `192.168.1.105`, open `http://192.168.1.105:5173`. Keep the computer awake and the servers running. Both browsers use the same SQLite data on the computer.

If the page times out, check that both devices are on the same Wi-Fi and that Windows Firewall allows Node.js on private networks. Anyone who can reach the site can edit your habits, so use this mode only on a trusted network.

## Habit insights

Open a habit from Today or Habits to see Overview, Calendar, Patterns, Trends, and Log. Use the date range control to share or bookmark a view. In the calendar, select a day to add, edit, or delete entries. The Insights page compares active and archived habits using target-success bars, weekly or monthly trends, and a grid of up to 30 completed dates in the selected range. Focus or tap a trend bar to see its exact dates and success rate.

## Demo data

Demo data is synthetic and generated locally by `backend/scripts/seed_demo.py`; it is not downloaded. To switch to it, change the database path in `.env` to `HABIT_DB_PATH=./data/demo.db`, then seed that database from PowerShell at the project root:

```powershell
Push-Location backend
uv run --locked python scripts/seed_demo.py
Pop-Location
```

Then restart the app. To switch back to your personal data, set `.env` to `HABIT_DB_PATH=./data/habits.db` and restart. The seeder refuses to seed a database that already contains habits. `make seed-reset` replaces habits and entries in the selected database; use it only for disposable demo data.

Personal data comes from habits and entries you create in the app, or from a JSON backup you restore in Settings. It is stored in whichever SQLite file `.env` selects. Keep the personal and demo paths different so their data stays separate.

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
