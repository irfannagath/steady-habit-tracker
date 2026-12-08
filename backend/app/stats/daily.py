from datetime import date, timedelta

from app.stats.models import r6
from app.stats.ranges import iter_days


def moving_average(values: list[int], window: int = 7) -> list[float | None]:
    averages: list[float | None] = []
    for index in range(len(values)):
        if index + 1 < window:
            averages.append(None)
        else:
            chunk = values[index + 1 - window : index + 1]
            averages.append(r6(sum(chunk) / window))
    return averages


def daily_series(counts: dict[date, int], start: date, end: date) -> list[dict]:
    if start > end:
        return []
    days = list(iter_days(start, end))
    values = [counts.get(day, 0) for day in days]
    averages = moving_average(values)
    return [
        {"date": day, "count": value, "moving_avg": averages[index]}
        for index, (day, value) in enumerate(zip(days, values, strict=True))
    ]


def add_days(day: date, count: int) -> date:
    return day + timedelta(days=count)
