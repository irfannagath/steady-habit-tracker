import csv
import io
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import BadRequest, Conflict
from app.models import Entry, Habit, Setting
from app.schemas import BundleIn, EntryExport, HabitExport
from app.services.settings import read_settings


def snapshot(db: Session) -> BundleIn:
    # Hold one SQLite read transaction across the tables.
    db.connection().exec_driver_sql("BEGIN")
    return BundleIn(
        habits=[
            HabitExport.model_validate(row, from_attributes=True)
            for row in db.scalars(select(Habit).order_by(Habit.id))
        ],
        entries=[
            EntryExport.model_validate(row, from_attributes=True)
            for row in db.scalars(select(Entry).order_by(Entry.id))
        ],
        settings=read_settings(db),
    )


def csv_text(bundle: BundleIn) -> str:
    stream = io.StringIO(newline="")
    writer = csv.writer(stream)
    writer.writerow(["habit_name", *EntryExport.model_fields])
    names = {habit.id: habit.name for habit in bundle.habits}

    def cell(value):
        if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
            return "'" + value
        return value

    for entry in bundle.entries:
        values = entry.model_dump(mode="json")
        writer.writerow([cell(names[entry.habit_id]), *(cell(value) for value in values.values())])
    return stream.getvalue()


def restore(db: Session, bundle: BundleIn) -> dict[str, int]:
    try:
        ZoneInfo(bundle.settings.timezone)
    except (ValueError, ZoneInfoNotFoundError) as exc:
        raise BadRequest("The backup contains an unknown timezone") from exc

    habits = {habit.id: habit for habit in bundle.habits}
    if len(habits) != len(bundle.habits) or len({e.id for e in bundle.entries}) != len(
        bundle.entries
    ):
        raise BadRequest("The backup contains duplicate IDs")
    for habit_row in bundle.habits:
        if (
            not habit_row.name.strip()
            or habit_row.id <= 0
            or habit_row.sort_order < 0
            or (habit_row.target is not None and habit_row.target < 0)
        ):
            raise BadRequest("The backup contains an invalid habit")
        if habit_row.created_at.tzinfo is None or (
            habit_row.archived_at and habit_row.archived_at.tzinfo is None
        ):
            raise BadRequest("Backup timestamps must include a timezone offset")

    once_days = set()
    for entry in bundle.entries:
        habit = habits.get(entry.habit_id)
        if habit is None or entry.id <= 0:
            raise BadRequest("The backup contains an invalid entry or habit reference")
        if entry.created_at.tzinfo is None or entry.occurred_at.tzinfo is None:
            raise BadRequest("Backup timestamps must include a timezone offset")
        if habit.mode == "once":
            key = (habit.id, entry.local_date)
            if key in once_days:
                raise BadRequest("The backup contains duplicate once-daily entries")
            once_days.add(key)

    # Serialize concurrent restores and ordinary writes before checking emptiness.
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    if db.scalar(select(Habit.id).limit(1)) is not None:
        raise Conflict(
            "Restore requires an empty tracker. Use a new database to keep your current data."
        )
    db.add_all(Habit(**habit.model_dump()) for habit in bundle.habits)
    db.flush()
    db.add_all(Entry(**entry.model_dump()) for entry in bundle.entries)
    for setting_key, value in bundle.settings.model_dump().items():
        db.merge(Setting(key=setting_key, value=value))
    db.commit()
    return {"habits": len(bundle.habits), "entries": len(bundle.entries)}
