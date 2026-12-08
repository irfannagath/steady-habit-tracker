from dataclasses import dataclass
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import clock
from app.models import Entry, Habit
from app.services.habits import effective_target
from app.services.settings import get_week_start, get_zoneinfo
from app.stats import patterns, trends
from app.stats.models import EntryPoint, counts_by_date
from app.stats.ranges import DateRange, completed_window, parse_range


@dataclass
class HabitStats:
    habit: Habit
    now: datetime
    today: date
    span: DateRange
    week_start: str
    history: list[EntryPoint]

    @classmethod
    def load(cls, db: Session, habit: Habit, range_key=None, from_date=None, to_date=None):
        now = clock.now_utc()
        today = now.astimezone(get_zoneinfo(db)).date()
        span = parse_range(
            today=today,
            range_key=range_key,
            from_date=from_date,
            to_date=to_date,
            tracking_start=habit.tracking_start,
        )
        rows = db.scalars(select(Entry).where(Entry.habit_id == habit.id))
        history = [
            EntryPoint(row.local_date, row.local_minute, row.quantity, row.occurred_at)
            for row in rows
            if habit.tracking_start <= row.local_date <= today
        ]
        return cls(habit, now, today, span, get_week_start(db), history)

    @property
    def selected(self):
        return patterns.entries_between(self.history, self.span.start, self.span.end)

    @property
    def counts(self):
        return counts_by_date(self.history)

    @property
    def window(self):
        return completed_window(self.span, self.habit.tracking_start, self.today)

    @property
    def metadata(self):
        return {"habit_id": self.habit.id, "range": {"from": self.span.start, "to": self.span.end}}

    def summary(self):
        return trends.summary(
            self.counts,
            self.window,
            self.history,
            self.today,
            self.now,
            self.habit.tracking_start,
            self.habit.polarity,
            effective_target(self.habit),
            patterns.by_hour(self.selected, 60)["peak"],
        )

    def completed_bounds(self):
        return self.window or (self.today, self.today - timedelta(days=1))
