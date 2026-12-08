"""Seed a local database with deterministic demo patterns."""

import argparse
import random
import sys
from datetime import UTC, datetime, time, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import clock  # noqa: E402
from app.config import get_settings, sqlite_url  # noqa: E402
from app.db import make_engine, make_session_factory  # noqa: E402
from app.migrate import upgrade_database  # noqa: E402
from app.models import Entry, Habit  # noqa: E402
from app.services.settings import ensure_defaults, get_zoneinfo  # noqa: E402
from sqlalchemy import delete, select  # noqa: E402


def seed(reset: bool):
    config = get_settings()
    path = config.resolved_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    url = sqlite_url(path)
    upgrade_database(url)
    engine = make_engine(url)
    rng = random.Random(42)
    with make_session_factory(engine)() as db:
        ensure_defaults(db, config.tz)
        if db.scalar(select(Habit.id).limit(1)) is not None:
            if not reset:
                raise SystemExit(
                    "Database already contains habits. Choose a disposable HABIT_DB_PATH."
                )
            db.execute(delete(Habit))
        now = clock.now_utc()
        zone = get_zoneinfo(db)
        today = now.astimezone(zone).date()
        examples = [
            ("Gym", "positive", "once", 1, 730),
            ("Water", "positive", "multiple", 8, 730),
            ("Social media", "negative", "multiple", 5, 730),
            ("Late snack", "negative", "once", 0, 730),
            ("Read", "positive", "once", 1, 290),
        ]
        for index, (name, polarity, mode, target, length) in enumerate(examples):
            start = today - timedelta(days=length)
            habit = Habit(
                name=name,
                polarity=polarity,
                mode=mode,
                target=target,
                tracking_start=start,
                created_at=now - timedelta(days=length),
                sort_order=index,
            )
            db.add(habit)
            db.flush()
            for offset in range(length):
                day = start + timedelta(days=offset)
                if index == 0:
                    count = int(
                        rng.random() < (0.76 if day.weekday() < 5 else 0.22)
                        and not 280 <= offset < 294
                    )
                elif index == 1:
                    count = rng.randint(3, 10)
                elif index == 2:
                    count = rng.randint(0, 10 - offset // 125)
                else:
                    count = int(rng.random() < (0.24 if index == 3 else 0.72))
                for _ in range(count):
                    hour = rng.randrange(18, 24) if index in (2, 3) else rng.randrange(6, 22)
                    minute = rng.randrange(60)
                    local = datetime.combine(day, time(hour, minute), zone)
                    occurred = local.astimezone(UTC)
                    db.add(
                        Entry(
                            habit_id=habit.id,
                            occurred_at=occurred,
                            local_date=day,
                            local_minute=hour * 60 + minute,
                            quantity=1,
                            created_at=occurred,
                        )
                    )
        db.commit()
    engine.dispose()
    print(f"Demo seeded in {path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reset", action="store_true", help="replace existing habits and entries")
    seed(parser.parse_args().reset)
