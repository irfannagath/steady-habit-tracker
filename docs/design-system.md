# Design system

[DESIGN.md](../DESIGN.md) defines the visual direction. [PRODUCT.md](../PRODUCT.md) describes the audience and the core logging workflow. The rules below document how that direction is implemented.

## Tokens and typography

Use the semantic CSS variables in [frontend/src/index.css](../frontend/src/index.css). Change token values there and check both themes together.

| Role | Tokens |
| --- | --- |
| Page, panels and dividers | `--canvas`, `--paper`, `--line` |
| Text and navigation | `--ink`, `--muted`, `--rail`, `--rail-ink`, `--rail-active` |
| Actions, selected states and destructive actions | `--accent`, `--action`, `--on-action`, `--tint`, `--soft`, `--danger` |
| Activity intensity | `--heat-0` through `--heat-4` |

Use Fraunces at weight 500 for page and section headings and the system sans for controls and body text. Use tabular numerals for aligned counts. Fraunces is served locally under the [SIL Open Font License](../frontend/public/fonts/OFL.txt). The theme follows the system until the user chooses a preference. The app saves the override as `habit-theme` and sets `data-theme` on the root element.

## Layout and controls

- Keep the log action easy to find on each Today row. Use a check-in toggle for once-daily habits and a +1 action for multiple-entry habits. Show today's count only for multiple-entry habits. Once-daily calendars show logged and unlogged days, and their overview emphasizes streaks and success rates.
- The Daily check-in header counts daily goals met for build habits. Each reduce habit shows whether its current count is within or over its daily limit, using the dashboard's success state.
- The current desktop shell pairs a navigation rail and ruled habit list with a compact activity panel. In [App.css](../frontend/src/App.css), the panel stacks after the list at 880 px and navigation becomes a sticky top bar at 600 px.
- Use a 44 px target for primary controls and visible keyboard focus. Name icon-only actions, preserve the skip link and active navigation state, and announce logging and undo feedback. Respect reduced-motion preferences.
- Use native control semantics and the existing styles for current UI. Follow [the planned UI stack](../plan.md#2-tech-stack-decided) for extensions and map component styles to these tokens.

## Activity and charts

- [Activity.tsx](../frontend/src/Activity.tsx) shows a seven-day count plot and a 28-day calendar. The calendar uses the habit's stamp palette, with two levels for once-daily habits and five levels from 0 to 4+ for multiple-entry habits. A filled date circle identifies today and a separate border identifies the selected day. The status strip shows the selected date and the exact count or check-in status.
- Preserve distinct loading, empty, and error states. Give charts a text summary or accessible data and keep the displayed date and count available by keyboard and touch.
- For new insight views, use Recharts for standard plots and the custom SVG approach for heatmaps. Follow [plan.md §6](../plan.md#6-insights-catalogue-the-products-core) for polarity-aware colors and pair color with text or a distinct marker. Keep the backend authoritative for habit dates, targets, and success.

For UI changes, check Today and Habits at phone and desktop widths in both themes. Exercise keyboard focus, logging and undo, long habit names, and the activity panel with and without data.

Habit detail extends the journal with ruled metric strips, responsive plots with accessible data tables, and a URL-backed range control. The calendar groups the view switch and daily goal or limit in one panel. Short heatmaps fit the available width, while longer ranges scroll inside the panel. A dot marks today and a dashed outline marks a day below its goal or over its limit. Use arrow keys to move across the heatmap and Enter to open a day. The month grid shows exact counts or check-in marks beneath each date, uses the same date and selection treatments as Today, and keeps future dates disabled. Today and habit detail calendars both respect the colorblind palette setting.

Insights uses a ruled scorecard with 0–100% target-success bars and compact period bars. The period bars share a fixed scale and expose exact dates and percentages on focus or tap; use arrow keys to move between bars. The daily consistency grid shows up to the last 30 completed dates in the selected range. It keeps habit names visible while scrolling and uses filled, dashed, and dash-shaped marks to distinguish meeting a target, missing it, and not tracking yet without relying on color.

Settings groups date controls, appearance, and backups in separate sections. Theme and chart palette controls apply immediately; date settings and restore report the result of each submission.
