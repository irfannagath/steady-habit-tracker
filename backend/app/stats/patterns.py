from datetime import date

from app.errors import BadRequest
from app.stats.models import EntryPoint, r6
from app.stats.ranges import iter_days

DAY_PARTS = (
    ("night", 0, 6 * 60),
    ("morning", 6 * 60, 12 * 60),
    ("afternoon", 12 * 60, 18 * 60),
    ("evening", 18 * 60, 24 * 60),
)


def entries_between(entries: list[EntryPoint], start: date, end: date) -> list[EntryPoint]:
    return [entry for entry in entries if start <= entry.local_date <= end]


def by_hour(entries: list[EntryPoint], bucket_minutes: int) -> dict:
    if bucket_minutes not in (30, 60):
        raise BadRequest("bucket must be 30 or 60")
    slots = (24 * 60) // bucket_minutes
    counts = [0] * slots
    total = 0
    for entry in entries:
        index = min(entry.local_minute // bucket_minutes, slots - 1)
        counts[index] += entry.quantity
        total += entry.quantity
    buckets = [
        {
            "start_minute": index * bucket_minutes,
            "hour": (index * bucket_minutes) // 60,
            "count": count,
        }
        for index, count in enumerate(counts)
    ]
    peak = None
    if total:
        best = max(range(slots), key=lambda index: (counts[index], -index))
        peak = {
            "hour": (best * bucket_minutes) // 60,
            "start_minute": best * bucket_minutes,
            "share": r6(counts[best] / total),
        }
    day_parts = []
    for name, start_minute, end_minute in DAY_PARTS:
        count = sum(
            entry.quantity for entry in entries if start_minute <= entry.local_minute < end_minute
        )
        day_parts.append(
            {"name": name, "count": count, "share": r6(count / total) if total else 0.0}
        )
    return {
        "bucket_minutes": bucket_minutes,
        "buckets": buckets,
        "peak": peak,
        "day_parts": day_parts,
    }


def by_weekday(counts: dict[date, int], start: date, end: date) -> list[dict]:
    totals = [0] * 7
    days = [0] * 7
    if start <= end:
        for day in iter_days(start, end):
            weekday = day.weekday()
            totals[weekday] += counts.get(day, 0)
            days[weekday] += 1
    return [
        {
            "weekday": index,
            "total": totals[index],
            "days_counted": days[index],
            "avg": r6(totals[index] / days[index]) if days[index] else None,
        }
        for index in range(7)
    ]


def hour_weekday(entries: list[EntryPoint]) -> list[list[int]]:
    matrix = [[0 for _ in range(24)] for _ in range(7)]
    for entry in entries:
        matrix[entry.local_date.weekday()][entry.local_minute // 60] += entry.quantity
    return matrix


def distribution(counts: dict[date, int], start: date, end: date) -> dict[str, int]:
    buckets = {"0": 0, "1": 0, "2": 0, "3": 0, "4+": 0}
    if start > end:
        return buckets
    for day in iter_days(start, end):
        count = counts.get(day, 0)
        key = "4+" if count >= 4 else str(count)
        buckets[key] += 1
    return buckets


def intervals(entries: list[EntryPoint]) -> dict:
    moments = sorted(entry.occurred_at for entry in entries)
    if len(moments) < 2:
        return {"mean_hours": None, "median_hours": None, "longest_hours": None, "gap_count": 0}
    gaps = [
        (moments[index] - moments[index - 1]).total_seconds() / 3600
        for index in range(1, len(moments))
    ]
    ordered = sorted(gaps)
    mid = len(ordered) // 2
    if len(ordered) % 2:
        median = ordered[mid]
    else:
        median = (ordered[mid - 1] + ordered[mid]) / 2
    return {
        "mean_hours": r6(sum(gaps) / len(gaps)),
        "median_hours": r6(median),
        "longest_hours": r6(max(gaps)),
        "gap_count": len(gaps),
    }
