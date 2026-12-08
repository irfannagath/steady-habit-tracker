import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Polarity = Literal["positive", "negative"]
Mode = Literal["once", "multiple"]
WeekStart = Literal["monday", "sunday"]

_HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


class HabitCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    polarity: Polarity
    mode: Mode
    target: int | None = Field(default=None, ge=0, le=10000)
    unit_label: str | None = Field(default=None, max_length=20)
    color: str | None = None
    icon: str | None = Field(default=None, max_length=16)
    tracking_start: date | None = None

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("name is required")
        return cleaned

    @field_validator("description", "unit_label", "icon")
    @classmethod
    def blank_to_none(cls, value: str | None) -> str | None:
        return _clean(value)

    @field_validator("color")
    @classmethod
    def hex_color(cls, value: str | None) -> str | None:
        cleaned = _clean(value)
        if cleaned is None:
            return None
        if not _HEX.fullmatch(cleaned):
            raise ValueError("color must be a #RRGGBB hex code")
        return cleaned.lower()


class HabitUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    polarity: Polarity | None = None
    mode: Mode | None = None
    target: int | None = Field(default=None, ge=0, le=10000)
    unit_label: str | None = Field(default=None, max_length=20)
    color: str | None = None
    icon: str | None = Field(default=None, max_length=16)
    tracking_start: date | None = None
    sort_order: int | None = Field(default=None, ge=0)

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("name is required")
        return cleaned

    @field_validator("description", "unit_label", "icon")
    @classmethod
    def blank_to_none(cls, value: str | None) -> str | None:
        return _clean(value)

    @field_validator("color")
    @classmethod
    def hex_color(cls, value: str | None) -> str | None:
        cleaned = _clean(value)
        if cleaned is None:
            return None
        if not _HEX.fullmatch(cleaned):
            raise ValueError("color must be a #RRGGBB hex code")
        return cleaned.lower()


class HabitOut(BaseModel):
    id: int
    name: str
    description: str | None
    polarity: Polarity
    mode: Mode
    target: int | None
    effective_target: int
    unit_label: str | None
    color: str | None
    icon: str | None
    tracking_start: date
    sort_order: int
    archived_at: datetime | None
    created_at: datetime


class ReorderIn(BaseModel):
    ids: list[int]


class EntryCreate(BaseModel):
    occurred_at: datetime | None = None
    quantity: int = Field(default=1, ge=1, le=10000)
    note: str | None = Field(default=None, max_length=500)

    @field_validator("note")
    @classmethod
    def blank_note(cls, value: str | None) -> str | None:
        return _clean(value)


class EntryUpdate(BaseModel):
    occurred_at: datetime | None = None
    quantity: int | None = Field(default=None, ge=1, le=10000)
    note: str | None = Field(default=None, max_length=500)

    @field_validator("note")
    @classmethod
    def blank_note(cls, value: str | None) -> str | None:
        return _clean(value)


class EntryOut(BaseModel):
    id: int
    habit_id: int
    occurred_at: datetime
    local_date: date
    local_minute: int
    quantity: int
    note: str | None
    created_at: datetime


class EntryListOut(BaseModel):
    items: list[EntryOut]
    total: int
    limit: int
    offset: int


class ToggleOut(BaseModel):
    deleted: bool
    entry: EntryOut | None


class TodayHabitOut(BaseModel):
    habit: HabitOut
    today_count: int
    target: int
    success: bool
    last_entry_at: datetime | None
    today_last_entry_at: datetime | None
    current_streak: int
    recent_counts: list[int | None]


class TodayOut(BaseModel):
    date: date
    timezone: str
    habits: list[TodayHabitOut]


class SettingsOut(BaseModel):
    timezone: str
    week_start: WeekStart


class SettingsUpdate(BaseModel):
    timezone: str | None = None
    week_start: WeekStart | None = None


class RangeOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    from_: date | None = Field(alias="from")
    to: date


class DayPoint(BaseModel):
    date: date
    count: int


class SummaryOut(BaseModel):
    habit_id: int
    range: RangeOut
    total: int
    days_counted: int
    avg_per_day: float | None
    avg_per_week: float | None
    avg_per_active_day: float | None
    active_days: int
    success_rate: float | None
    success_rates: dict[str, float | None]
    current_streak: int
    longest_streak: int
    best_day: DayPoint | None
    worst_day: DayPoint | None
    peak_hour: int | None
    peak_hour_share: float | None
    last_entry_at: datetime | None
    hours_since_last: float | None


class DailyPoint(BaseModel):
    date: date
    count: int
    moving_avg: float | None


class DailyOut(BaseModel):
    habit_id: int
    range: RangeOut
    points: list[DailyPoint]


class BucketOut(BaseModel):
    start: date
    end: date
    label: str
    total: int
    days_counted: int
    avg_per_day: float | None
    success_rate: float | None
    success_days: int


class BucketsOut(BaseModel):
    habit_id: int
    range: RangeOut
    granularity: Literal["week", "month", "year"]
    week_start: WeekStart | None = None
    buckets: list[BucketOut]


class HourBucketOut(BaseModel):
    start_minute: int
    hour: int
    count: int


class PeakOut(BaseModel):
    hour: int
    start_minute: int
    share: float


class DayPartOut(BaseModel):
    name: Literal["night", "morning", "afternoon", "evening"]
    count: int
    share: float


class ByHourOut(BaseModel):
    habit_id: int
    range: RangeOut
    bucket_minutes: int
    buckets: list[HourBucketOut]
    peak: PeakOut | None
    day_parts: list[DayPartOut]


class WeekdayOut(BaseModel):
    weekday: int
    total: int
    days_counted: int
    avg: float | None


class ByWeekdayOut(BaseModel):
    habit_id: int
    range: RangeOut
    days: list[WeekdayOut]


class HourWeekdayOut(BaseModel):
    habit_id: int
    range: RangeOut
    weekday_index: str
    matrix: list[list[int]]


class PeriodStatsOut(BaseModel):
    start: date
    end: date
    total: int
    days_counted: int
    avg_per_day: float | None
    success_rate: float | None


class CompareOut(BaseModel):
    habit_id: int
    period: Literal["week", "month"]
    current: PeriodStatsOut
    previous: PeriodStatsOut
    delta_total: int
    delta_avg_per_day: float | None
    delta_success_rate: float | None


class DistributionOut(BaseModel):
    habit_id: int
    range: RangeOut
    days: dict[str, int]


class IntervalsOut(BaseModel):
    habit_id: int
    range: RangeOut
    mean_hours: float | None
    median_hours: float | None
    longest_hours: float | None
    gap_count: int


class CorrelationOut(BaseModel):
    habit_a: int
    habit_b: int
    range: RangeOut
    days_counted: int
    days_a_active: int
    avg_b_when_a_active: float | None
    avg_b_when_a_inactive: float | None


class InsightsOut(BaseModel):
    habit_id: int
    sentences: list[str]


class OverviewItem(BaseModel):
    habit: HabitOut
    total: int
    avg_per_day: float | None
    success_rate: float | None
    current_streak: int
    sentences: list[str]


class OverviewOut(BaseModel):
    range: RangeOut
    habits: list[OverviewItem]


class HabitExport(BaseModel):
    id: int
    name: str
    description: str | None = None
    polarity: Polarity
    mode: Mode
    target: int | None = None
    unit_label: str | None = None
    color: str | None = None
    icon: str | None = None
    tracking_start: date
    sort_order: int = 0
    archived_at: datetime | None = None
    created_at: datetime


class EntryExport(BaseModel):
    id: int
    habit_id: int
    occurred_at: datetime
    local_date: date
    local_minute: int = Field(ge=0, le=1439)
    quantity: int = Field(ge=1)
    note: str | None = None
    created_at: datetime


class BundleIn(BaseModel):
    habits: list[HabitExport]
    entries: list[EntryExport]
    settings: SettingsOut
