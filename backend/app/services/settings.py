from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy.orm import Session

from app.errors import BadRequest
from app.models import Setting
from app.schemas import SettingsOut, SettingsUpdate


def ensure_defaults(db: Session, fallback_timezone: str) -> None:
    if db.get(Setting, "timezone") is None:
        db.add(Setting(key="timezone", value=fallback_timezone))
    if db.get(Setting, "week_start") is None:
        db.add(Setting(key="week_start", value="monday"))
    db.commit()


def get_timezone_name(db: Session) -> str:
    row = db.get(Setting, "timezone")
    return row.value if row is not None else "UTC"


def get_zoneinfo(db: Session) -> ZoneInfo:
    name = get_timezone_name(db)
    try:
        return ZoneInfo(name)
    except (ValueError, ZoneInfoNotFoundError) as exc:
        raise BadRequest(f"Unknown timezone: {name}") from exc


def get_week_start(db: Session) -> str:
    row = db.get(Setting, "week_start")
    value = row.value if row is not None else "monday"
    if value not in ("monday", "sunday"):
        return "monday"
    return value


def read_settings(db: Session) -> SettingsOut:
    week_start = get_week_start(db)
    return SettingsOut(timezone=get_timezone_name(db), week_start=week_start)  # type: ignore[arg-type]


def update_settings(db: Session, payload: SettingsUpdate) -> SettingsOut:
    if payload.timezone is not None:
        try:
            ZoneInfo(payload.timezone)
        except (ValueError, ZoneInfoNotFoundError) as exc:
            raise BadRequest(f"Unknown timezone: {payload.timezone}") from exc
        row = db.get(Setting, "timezone")
        if row is None:
            db.add(Setting(key="timezone", value=payload.timezone))
        else:
            row.value = payload.timezone
    if payload.week_start is not None:
        row = db.get(Setting, "week_start")
        if row is None:
            db.add(Setting(key="week_start", value=payload.week_start))
        else:
            row.value = payload.week_start
    db.commit()
    return read_settings(db)
