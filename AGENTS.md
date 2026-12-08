# Agent guide

- Keep this single-user portfolio app simple. Make focused changes, reuse existing components and helpers, and avoid adding dependencies or parallel agent workflows for routine work.
- Follow [plan.md §0](plan.md#0-how-to-use-this-document-rules-for-the-agent) for when to ask and [§9–10](plan.md#9-phased-delivery-each-phase-leaves-a-usable-working-state) for phase scope and settled defaults. Check [docs/decisions.md](docs/decisions.md) for implementation details.
- Follow the [stack in §2](plan.md#2-tech-stack-decided). Keep React, TypeScript and Vite for the UI, Tailwind and shadcn/ui for new UI work where appropriate, Recharts for standard charts, and FastAPI, SQLAlchemy, Alembic and SQLite for the backend. Preserve the existing CSS and fetch client unless the task calls for changing them.
- For dates and metrics, consult [§4](plan.md#4-domain-model), [§5](plan.md#5-api-rest-prefix-apiv1) and [§6](plan.md#6-insights-catalogue-the-products-core). Keep statistics pure in `backend/app/stats/` and use disposable SQLite data for tests and demos.
- For UI changes, consult [§7](plan.md#7-frontend) and the [design system](docs/design-system.md). Check a phone and desktop viewport, both themes, and the relevant keyboard and async states.
- With every code change, update the relevant Markdown files in the same change.
- Whenever [plan.md](plan.md) changes, update the affected skills under `.agents/skills/` to match.

## Verification

Use [README.md](README.md) for setup and the root dev command. Run the checks relevant to your change.

| Directory | Command |
| --- | --- |
| `backend/` | `uv run --locked pytest` |
| `backend/` | `uv run --locked ruff check .` and `uv run --locked ruff format --check .` |
| `backend/` | `uv run --locked mypy app` |
| `frontend/` | `npm run lint` and `npm run build` |

On PowerShell, use `npm.cmd` if execution policy blocks `npm.ps1`. The production build checks both TypeScript projects. The current checkout has no frontend `test` script or a backend OpenAPI export helper. Consult [§8](plan.md#8-demo-data-and-practical-checks) for targeted behavior checks.
