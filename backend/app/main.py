from contextlib import asynccontextmanager
from datetime import date
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import clock
from app.config import REPO_ROOT, get_settings, sqlite_url
from app.db import make_engine, make_session_factory
from app.errors import BadRequest, Conflict, NotFound
from app.migrate import upgrade_database
from app.models import Entry
from app.schemas import (
    BundleIn,
    EntryCreate,
    EntryUpdate,
    HabitCreate,
    HabitUpdate,
    OverviewOut,
    ReorderIn,
    SettingsUpdate,
)
from app.services import data_io, entries, habits
from app.services import settings as setting_service
from app.services.statistics import HabitStats
from app.stat_routes import stats_router
from app.stats.ranges import parse_range
from app.stats.streaks import current_streak, is_success


def create_app() -> FastAPI:
    config = get_settings()
    path = config.resolved_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    url = sqlite_url(path)
    engine = make_engine(url)
    factory = make_session_factory(engine)

    @asynccontextmanager
    async def lifespan(app):
        upgrade_database(url)
        with factory() as db:
            setting_service.ensure_defaults(db, config.tz)
        yield
        engine.dispose()

    app = FastAPI(title="Habit Tracker", version="0.1.0", lifespan=lifespan)
    app.state.engine = engine
    app.state.sessionmaker = factory
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    for error, status in ((BadRequest, 422), (Conflict, 409), (NotFound, 404)):

        def handler(request, exc, status=status):
            return JSONResponse(status_code=status, content={"detail": exc.message})

        app.add_exception_handler(error, handler)

    def session():
        with factory() as db:
            yield db

    Db = Annotated[Session, Depends(session)]

    def today(db):
        return clock.now_utc().astimezone(setting_service.get_zoneinfo(db)).date()

    @app.get("/api/v1/health")
    def health():
        return {"status": "ok"}

    dist = REPO_ROOT / "frontend" / "dist"
    if (dist / "index.html").is_file():
        for name in ("assets", "fonts"):
            if (dist / name).is_dir():
                app.mount("/" + name, StaticFiles(directory=dist / name), name=name)

    @app.get("/favicon.svg", include_in_schema=False)
    def favicon():
        icon = dist / "favicon.svg"
        if not icon.is_file():
            raise NotFound("Favicon not found")
        return FileResponse(icon)

    @app.get("/")
    def hello():
        index = dist / "index.html"
        if index.is_file():
            return FileResponse(index)
        return {"message": "Habit Tracker"}

    @app.get("/api/v1/habits")
    def list_habits(include_archived: bool = False, *, db: Db):
        return [habits.to_habit_out(h) for h in habits.list_habits(db, include_archived)]

    @app.post("/api/v1/habits", status_code=201)
    def create_habit(payload: HabitCreate, *, db: Db):
        return habits.to_habit_out(habits.create_habit(db, payload, today(db)))

    @app.put("/api/v1/habits/reorder")
    def reorder(payload: ReorderIn, *, db: Db):
        return [habits.to_habit_out(h) for h in habits.reorder_habits(db, payload.ids)]

    @app.get("/api/v1/habits/{habit_id}")
    def get_habit(habit_id: int, *, db: Db):
        return habits.to_habit_out(habits.get_habit(db, habit_id))

    @app.patch("/api/v1/habits/{habit_id}")
    def update_habit(habit_id: int, payload: HabitUpdate, *, db: Db):
        return habits.to_habit_out(
            habits.update_habit(db, habits.get_habit(db, habit_id), payload, today(db))
        )

    @app.delete("/api/v1/habits/{habit_id}", status_code=204)
    def delete_habit(habit_id: int, *, db: Db):
        habits.delete_habit(db, habits.get_habit(db, habit_id))

    @app.post("/api/v1/habits/{habit_id}/archive")
    def archive_habit(habit_id: int, *, db: Db):
        return habits.to_habit_out(habits.archive_habit(db, habits.get_habit(db, habit_id), True))

    @app.post("/api/v1/habits/{habit_id}/unarchive")
    def unarchive_habit(habit_id: int, *, db: Db):
        return habits.to_habit_out(habits.archive_habit(db, habits.get_habit(db, habit_id), False))

    @app.post("/api/v1/habits/{habit_id}/toggle")
    def toggle_habit(habit_id: int, date: date | None = None, *, db: Db):
        entry = entries.toggle_entry(
            db, habits.get_habit(db, habit_id), date, setting_service.get_zoneinfo(db)
        )
        return {"deleted": entry is None, "entry": entries.to_entry_out(entry) if entry else None}

    @app.get("/api/v1/habits/{habit_id}/entries")
    def list_entries(
        habit_id: int,
        limit: int = 50,
        offset: int = 0,
        from_date: Annotated[date | None, Query(alias="from")] = None,
        to_date: Annotated[date | None, Query(alias="to")] = None,
        *,
        db: Db,
    ):
        limit = min(max(limit, 1), 100)
        offset = max(offset, 0)
        items, total = entries.list_entries(
            db,
            habits.get_habit(db, habit_id),
            from_date=from_date,
            to_date=to_date,
            limit=limit,
            offset=offset,
        )
        return {
            "items": [entries.to_entry_out(entry) for entry in items],
            "total": total,
            "limit": limit,
            "offset": offset,
        }

    @app.post("/api/v1/habits/{habit_id}/entries", status_code=201)
    def create_entry(habit_id: int, payload: EntryCreate, *, db: Db):
        return entries.to_entry_out(
            entries.create_entry(
                db, habits.get_habit(db, habit_id), payload, setting_service.get_zoneinfo(db)
            )
        )

    @app.delete("/api/v1/entries/{entry_id}", status_code=204)
    def delete_entry(entry_id: int, *, db: Db):
        entries.delete_entry(db, entries.get_entry(db, entry_id))

    @app.get("/api/v1/dashboard/today")
    def dashboard(db: Db):
        day = today(db)
        result = []
        for habit in habits.list_habits(db, False):
            rows = list(db.scalars(select(Entry).where(Entry.habit_id == habit.id)).all())
            counts: dict[date, int] = {}
            for entry in rows:
                counts[entry.local_date] = counts.get(entry.local_date, 0) + entry.quantity
            target = habits.effective_target(habit)
            last = max((e.occurred_at for e in rows), default=None)
            result.append(
                {
                    "habit": habits.to_habit_out(habit),
                    "today_count": counts.get(day, 0),
                    "target": target,
                    "success": is_success(counts.get(day, 0), habit.polarity, target),
                    "last_entry_at": last,
                    "current_streak": current_streak(
                        counts, habit.tracking_start, day, habit.polarity, target
                    ),
                }
            )
        return {
            "date": day,
            "timezone": setting_service.get_timezone_name(db),
            "week_start": setting_service.get_week_start(db),
            "habits": result,
        }

    @app.get("/api/v1/settings")
    def get_settings_route(db: Db):
        return setting_service.read_settings(db)

    @app.put("/api/v1/settings")
    def put_settings(payload: SettingsUpdate, *, db: Db):
        return setting_service.update_settings(db, payload)

    @app.patch("/api/v1/entries/{entry_id}")
    def update_entry(entry_id: int, payload: EntryUpdate, *, db: Db):
        entry = entries.get_entry(db, entry_id)
        return entries.to_entry_out(
            entries.update_entry(
                db,
                entry,
                habits.get_habit(db, entry.habit_id),
                payload,
                setting_service.get_zoneinfo(db),
            )
        )

    app.include_router(stats_router(session))

    @app.get("/api/v1/stats/overview", response_model=OverviewOut)
    def overview(
        range_key: Annotated[str, Query(alias="range")] = "30d",
        from_date: Annotated[date | None, Query(alias="from")] = None,
        to_date: Annotated[date | None, Query(alias="to")] = None,
        *,
        db: Db,
    ):
        all_habits = habits.list_habits(db, True)
        day = today(db)
        span = parse_range(
            today=day,
            range_key=range_key,
            from_date=from_date,
            to_date=to_date,
            tracking_start=min((habit.tracking_start for habit in all_habits), default=day),
        )
        items = []
        for habit in all_habits:
            stats = HabitStats.load(
                db,
                habit,
                range_key,
                span.start if from_date or to_date else None,
                span.end if from_date or to_date else None,
            ).summary()
            items.append(
                {
                    "habit": habits.to_habit_out(habit),
                    "total": stats["total"],
                    "avg_per_day": stats["avg_per_day"],
                    "success_rate": stats["success_rate"],
                    "current_streak": stats["current_streak"],
                    "sentences": [],
                }
            )
        return {"range": {"from": span.start, "to": span.end}, "habits": items}

    @app.get("/api/v1/export")
    def export_data(format: Literal["json", "csv"] = "json", *, db: Db):
        bundle = data_io.snapshot(db)
        headers = {"Content-Disposition": f'attachment; filename="habit-tracker.{format}"'}
        if format == "csv":
            return Response(data_io.csv_text(bundle), media_type="text/csv", headers=headers)
        return Response(bundle.model_dump_json(), media_type="application/json", headers=headers)

    @app.post("/api/v1/import")
    def import_data(bundle: BundleIn, *, db: Db):
        return data_io.restore(db, bundle)

    return app


app = create_app()
