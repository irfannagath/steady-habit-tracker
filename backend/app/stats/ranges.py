"""Date-range parsing. Rolling ranges end today; averages later drop today."""

from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from datetime import date, timedelta

from app.errors import BadRequest

_YEAR = re.compile(r"^year:(\d{4})$")


@dataclass(frozen=True)
class DateRange:
    start: date
    end: date


def subtract_months(day: date, months: int) -> date:
    index = day.year * 12 + (day.month - 1) - months
    year, month0 = divmod(index, 12)
    month = month0 + 1
    last = calendar.monthrange(year, month)[1]
    return date(year, month, min(day.day, last))


def parse_range(
    *,
    today: date,
    range_key: str | None,
    from_date: date | None,
    to_date: date | None,
    tracking_start: date,
) -> DateRange:
    if from_date is not None or to_date is not None:
        start = from_date if from_date is not None else tracking_start
        end = to_date if to_date is not None else today
    else:
        start, end = _preset(range_key or "30d", today, tracking_start)
    if start > today:
        raise BadRequest("from cannot be after today")
    if end > today:
        end = today
    if start > end:
        raise BadRequest("from cannot be after to")
    return DateRange(start=start, end=end)


def _preset(key: str, today: date, tracking_start: date) -> tuple[date, date]:
    if key == "30d":
        return today - timedelta(days=29), today
    if key == "365d":
        return today - timedelta(days=364), today
    if key == "3m":
        return subtract_months(today, 3), today
    if key == "6m":
        return subtract_months(today, 6), today
    if key == "ytd":
        return date(today.year, 1, 1), today
    if key == "all":
        start = tracking_start if tracking_start <= today else today
        return start, today
    match = _YEAR.fullmatch(key)
    if match:
        year = int(match.group(1))
        if not 1 <= year <= today.year:
            raise BadRequest("year is outside the supported range")
        start = date(year, 1, 1)
        if start > today:
            raise BadRequest("year is in the future")
        end = min(date(year, 12, 31), today)
        return start, end
    raise BadRequest("Unknown range")


def completed_window(
    span: DateRange, tracking_start: date, today: date
) -> tuple[date, date] | None:
    """Days that count toward averages: from tracking start through yesterday, inside the range."""
    start = max(span.start, tracking_start)
    end = min(span.end, today - timedelta(days=1))
    if start > end:
        return None
    return start, end


def iter_days(start: date, end: date):
    day = start
    while day <= end:
        yield day
        day += timedelta(days=1)
