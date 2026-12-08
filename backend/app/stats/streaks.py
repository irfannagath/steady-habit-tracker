from datetime import date, timedelta

from app.stats.ranges import iter_days


def is_success(count: int, polarity: str, target: int) -> bool:
    if polarity == "positive":
        return count >= target
    return count <= target


def current_streak(
    counts: dict[date, int],
    tracking_start: date,
    today: date,
    polarity: str,
    target: int,
) -> int:
    end = today if is_success(counts.get(today, 0), polarity, target) else today - timedelta(days=1)
    if end < tracking_start:
        return 0
    streak = 0
    day = end
    while day >= tracking_start and is_success(counts.get(day, 0), polarity, target):
        streak += 1
        day -= timedelta(days=1)
    return streak


def longest_streak(
    counts: dict[date, int],
    tracking_start: date,
    today: date,
    polarity: str,
    target: int,
) -> int:
    if today < tracking_start:
        return 0
    best = 0
    run = 0
    for day in iter_days(tracking_start, today):
        if is_success(counts.get(day, 0), polarity, target):
            run += 1
            best = max(best, run)
        else:
            run = 0
    return best


def success_rate(
    counts: dict[date, int],
    start: date,
    end: date,
    polarity: str,
    target: int,
) -> tuple[float | None, int, int]:
    if start > end:
        return None, 0, 0
    days = 0
    wins = 0
    for day in iter_days(start, end):
        days += 1
        if is_success(counts.get(day, 0), polarity, target):
            wins += 1
    if days == 0:
        return None, 0, 0
    return wins / days, days, wins


def window_success_rates(
    counts: dict[date, int],
    tracking_start: date,
    today: date,
    polarity: str,
    target: int,
) -> dict[str, float | None]:
    yesterday = today - timedelta(days=1)
    rates: dict[str, float | None] = {}
    for key, length in (("7d", 7), ("30d", 30), ("90d", 90), ("all", None)):
        if yesterday < tracking_start:
            rates[key] = None
            continue
        if length is None:
            start = tracking_start
        else:
            start = max(tracking_start, yesterday - timedelta(days=length - 1))
        rate, _, _ = success_rate(counts, start, yesterday, polarity, target)
        rates[key] = rate
    return rates
