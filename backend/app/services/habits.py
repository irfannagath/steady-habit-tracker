from datetime import date, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import clock
from app.errors import BadRequest, Conflict, NotFound
from app.models import Entry, Habit
from app.schemas import HabitCreate, HabitOut, HabitUpdate

DEFAULT_COLOR = "#0f766e"


def effective_target(habit: Habit) -> int:
    if habit.target is not None:
        return habit.target
    return 1 if habit.polarity == "positive" else 0


def to_habit_out(habit: Habit) -> HabitOut:
    return HabitOut(
        id=habit.id,
        name=habit.name,
        description=habit.description,
        polarity=habit.polarity,  # type: ignore[arg-type]
        mode=habit.mode,  # type: ignore[arg-type]
        target=habit.target,
        effective_target=effective_target(habit),
        unit_label=habit.unit_label,
        color=habit.color,
        icon=habit.icon,
        tracking_start=habit.tracking_start,
        sort_order=habit.sort_order,
        archived_at=habit.archived_at,
        created_at=habit.created_at,
    )


def get_habit(db: Session, habit_id: int) -> Habit:
    habit = db.get(Habit, habit_id)
    if habit is None:
        raise NotFound("Habit not found")
    return habit


def list_habits(db: Session, include_archived: bool) -> list[Habit]:
    stmt = select(Habit).order_by(Habit.sort_order, Habit.id)
    if not include_archived:
        stmt = stmt.where(Habit.archived_at.is_(None))
    return list(db.scalars(stmt).all())


def create_habit(db: Session, payload: HabitCreate, today: date) -> Habit:
    tracking_start = payload.tracking_start or today
    if tracking_start > today:
        raise BadRequest("tracking_start cannot be in the future")
    max_order = db.scalar(select(func.max(Habit.sort_order)))
    icon = payload.icon or ("✨" if payload.polarity == "positive" else "🚫")
    habit = Habit(
        name=payload.name,
        description=payload.description,
        polarity=payload.polarity,
        mode=payload.mode,
        target=payload.target,
        unit_label=payload.unit_label,
        color=payload.color or DEFAULT_COLOR,
        icon=icon,
        tracking_start=tracking_start,
        sort_order=0 if max_order is None else max_order + 1,
        created_at=clock.now_utc(),
    )
    db.add(habit)
    db.commit()
    db.refresh(habit)
    return habit


def update_habit(db: Session, habit: Habit, payload: HabitUpdate, today: date) -> Habit:
    data = payload.model_dump(exclude_unset=True)
    if "tracking_start" in data and data["tracking_start"] is not None:
        if data["tracking_start"] > today:
            raise BadRequest("tracking_start cannot be in the future")
    new_mode = data.get("mode", habit.mode)
    if new_mode == "once" and habit.mode != "once":
        duplicate = db.execute(
            select(Entry.local_date)
            .where(Entry.habit_id == habit.id)
            .group_by(Entry.local_date)
            .having(func.count(Entry.id) > 1)
        ).first()
        uneven = db.scalar(
            select(Entry.id).where(Entry.habit_id == habit.id, Entry.quantity != 1).limit(1)
        )
        if duplicate is not None or uneven is not None:
            raise Conflict("Cannot switch to once-per-day while days have multiple units")
    for key, value in data.items():
        setattr(habit, key, value)
    db.commit()
    db.refresh(habit)
    return habit


def archive_habit(db: Session, habit: Habit, archived: bool) -> Habit:
    habit.archived_at = clock.now_utc() if archived else None
    db.commit()
    db.refresh(habit)
    return habit


def delete_habit(db: Session, habit: Habit) -> None:
    db.delete(habit)
    db.commit()


def reorder_habits(db: Session, ids: list[int]) -> list[Habit]:
    habits = list(db.scalars(select(Habit)).all())
    existing = {habit.id for habit in habits}
    if len(ids) != len(set(ids)) or set(ids) != existing:
        raise BadRequest("ids must list every habit exactly once")
    by_id = {habit.id: habit for habit in habits}
    for index, habit_id in enumerate(ids):
        by_id[habit_id].sort_order = index
    db.commit()
    return list_habits(db, include_archived=True)


def as_date(value: date | datetime) -> date:
    if isinstance(value, datetime):
        return value.date()
    return value
