---
name: stats-validation
description: Validate Habit Tracker statistics and date behavior when changing or diagnosing streaks, averages, ranges, timezones, or habit counts shown in the UI.
---

# Validate habit statistics

Read [plan.md §4–6 and §8](../../../plan.md#4-domain-model) and the relevant entries in [docs/decisions.md](../../../docs/decisions.md). Trace the metric from `backend/app/stats/` or `backend/app/services/entries.py` through the FastAPI response and any changed React display. Confirm which routes exist in `backend/app/main.py`.

Start with a small, hand-calculated fixture. Pick the cases that could change the result.

- **Counts and success:** Use an entry with quantity greater than one and a tracked day with no entries. Test counts at and across the positive minimum or negative maximum. For once-daily writes, verify duplicate detection and toggle use the same local date.
- **Windows and streaks:** Pick a range that crosses `tracking_start` or a partial week. Show which dates contribute to the numerator, denominator, and streak. Include an unfinished today and an empty completed window where relevant. For calendar presets, check inclusive endpoints, month-end clamping, and leap or year boundaries.
- **Timezone:** Freeze `app.clock.now_utc()` when testing services or routes. Use an explicit offset on opposite sides of local midnight. Cover a DST transition when the change touches DST-sensitive behavior. Verify stored `local_date` and `local_minute` remain stable after a settings change.
- **Presentation:** Compare the UI counts and dates against the API or saved entry fields. Check the affected chart labels, zero values, and empty state.

Use pure pytest cases for calculations and a temporary SQLite database for API tests. Run the focused checks from `backend/` with `uv run --locked pytest`. Report any mismatch with the fixture, expected value and actual value, and note which layers you verified.
