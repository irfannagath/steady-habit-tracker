from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import clock
from app.errors import BadRequest, Conflict, NotFound
from app.models import Entry, Habit
from app.schemas import EntryCreate, EntryOut, EntryUpdate
from app.services.habits import as_date

FUTURE_SKEW = timedelta(seconds=5)


def to_entry_out(entry: Entry) -> EntryOut:
    return EntryOut(
        id=entry.id,
        habit_id=entry.habit_id,
        occurred_at=entry.occurred_at,
        local_date=as_date(entry.local_date),
        local_minute=entry.local_minute,
        quantity=entry.quantity,
        note=entry.note,
        created_at=entry.created_at,
    )


def local_parts(occurred_at: datetime, tz: ZoneInfo) -> tuple[date, int]:
    local = occurred_at.astimezone(tz)
    return local.date(), local.hour * 60 + local.minute


def coerce_occurred_at(value: datetime | None, now: datetime) -> datetime:
    if value is None:
        return now.astimezone(UTC)
    if value.tzinfo is None:
        raise BadRequest("occurred_at must include a timezone offset")
    utc = value.astimezone(UTC)
    if utc - now > FUTURE_SKEW:
        raise BadRequest("occurred_at cannot be in the future")
    return utc


def _find_on_day(db: Session, habit_id: int, local_date: date) -> Entry | None:
    return db.scalar(
        select(Entry).where(Entry.habit_id == habit_id, Entry.local_date == local_date)
    )


def create_entry(
    db: Session,
    habit: Habit,
    payload: EntryCreate,
    tz: ZoneInfo,
) -> Entry:
    now = clock.now_utc()
    occurred_at = coerce_occurred_at(payload.occurred_at, now)
    local_date, local_minute = local_parts(occurred_at, tz)
    quantity = payload.quantity
    if habit.mode == "once":
        if payload.quantity != 1:
            raise BadRequest("once-per-day habits only accept quantity 1")
        quantity = 1
        if _find_on_day(db, habit.id, local_date) is not None:
            raise Conflict("This habit already has an entry on that day")
    entry = Entry(
        habit_id=habit.id,
        occurred_at=occurred_at,
        local_date=local_date,
        local_minute=local_minute,
        quantity=quantity,
        note=payload.note,
        created_at=now,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


def toggle_entry(
    db: Session,
    habit: Habit,
    day: date | None,
    tz: ZoneInfo,
) -> Entry | None:
    if habit.mode != "once":
        raise Conflict("Toggle is only available for once-per-day habits")
    now = clock.now_utc()
    today = now.astimezone(tz).date()
    target_day = day or today
    if target_day > today:
        raise BadRequest("Cannot log a future day")
    existing = _find_on_day(db, habit.id, target_day)
    if existing is not None:
        db.delete(existing)
        db.commit()
        return None
    if target_day == today:
        occurred_at = now
    else:
        local = datetime(
            target_day.year,
            target_day.month,
            target_day.day,
            12,
            0,
            tzinfo=tz,
        )
        occurred_at = local.astimezone(UTC)
    return create_entry(
        db,
        habit,
        EntryCreate(occurred_at=occurred_at, quantity=1),
        tz,
    )


def list_entries(
    db: Session,
    habit: Habit,
    *,
    from_date: date | None,
    to_date: date | None,
    limit: int,
    offset: int,
    q: str | None = None,
) -> tuple[list[Entry], int]:
    filters = [Entry.habit_id == habit.id]
    if from_date is not None:
        filters.append(Entry.local_date >= from_date)
    if to_date is not None:
        filters.append(Entry.local_date <= to_date)
    if q:
        filters.append(Entry.note.is_not(None))
        filters.append(Entry.note.contains(q))
    total = db.scalar(select(func.count()).select_from(Entry).where(*filters)) or 0
    items = list(
        db.scalars(
            select(Entry)
            .where(*filters)
            .order_by(Entry.occurred_at.desc(), Entry.id.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )
    return items, int(total)


def get_entry(db: Session, entry_id: int) -> Entry:
    entry = db.get(Entry, entry_id)
    if entry is None:
        raise NotFound("Entry not found")
    return entry


def update_entry(
    db: Session, entry: Entry, habit: Habit, payload: EntryUpdate, tz: ZoneInfo
) -> Entry:
    now = clock.now_utc()
    data = payload.model_dump(exclude_unset=True)
    occurred_at = entry.occurred_at
    if "occurred_at" in data:
        occurred_at = coerce_occurred_at(data["occurred_at"], now)
        local_date, local_minute = local_parts(occurred_at, tz)
        if habit.mode == "once":
            other = _find_on_day(db, habit.id, local_date)
            if other is not None and other.id != entry.id:
                raise Conflict("This habit already has an entry on that day")
        entry.occurred_at = occurred_at
        entry.local_date = local_date
        entry.local_minute = local_minute
    if "quantity" in data and data["quantity"] is not None:
        if habit.mode == "once" and data["quantity"] != 1:
            raise BadRequest("once-per-day habits only accept quantity 1")
        entry.quantity = data["quantity"]
    if "note" in data:
        entry.note = data["note"]
    db.commit()
    db.refresh(entry)
    return entry


def delete_entry(db: Session, entry: Entry) -> None:
    db.delete(entry)
    db.commit()
