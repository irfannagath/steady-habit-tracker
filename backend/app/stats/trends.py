from collections import defaultdict
from datetime import date, timedelta

from app.stats.models import r6
from app.stats.ranges import iter_days
from app.stats.streaks import is_success


def period_label(day: date, granularity: str, week_start: str) -> str:
    if granularity == "month":
        return day.isoformat()[:7]
    if granularity == "year":
        return str(day.year)
    if week_start == "sunday":
        return (day - timedelta(days=(day.weekday() + 1) % 7)).isoformat()
    year, week, _ = day.isocalendar()
    return f"{year}-W{week:02}"


def buckets(counts, start, end, polarity, target, granularity, week_start):
    groups: dict[str, list[date]] = defaultdict(list)
    for day in iter_days(start, end):
        groups[period_label(day, granularity, week_start)].append(day)
    result = []
    for label, days in groups.items():
        total = sum(counts.get(day, 0) for day in days)
        wins = sum(is_success(counts.get(day, 0), polarity, target) for day in days)
        result.append(
            {
                "label": label,
                "start": days[0],
                "end": days[-1],
                "days_counted": len(days),
                "total": total,
                "avg_per_day": r6(total / len(days)),
                "success_days": wins,
                "success_rate": r6(wins / len(days)),
            }
        )
    return result


def summary(counts, window, history, today, now, tracking_start, polarity, target, peak):
    from app.stats.streaks import current_streak, longest_streak, window_success_rates

    days = [(day, counts.get(day, 0)) for day in iter_days(*window)] if window else []
    total = sum(count for _, count in days)
    active = sum(count > 0 for _, count in days)
    wins = sum(is_success(count, polarity, target) for _, count in days)
    ordered = sorted(days, key=lambda pair: pair[1] * (1 if polarity == "positive" else -1))

    def point(pair):
        return {"date": pair[0], "count": pair[1]}

    last = max((entry.occurred_at for entry in history), default=None)
    return {
        "total": total,
        "days_counted": len(days),
        "active_days": active,
        "avg_per_day": r6(total / len(days)) if days else None,
        "avg_per_week": r6(total * 7 / len(days)) if days else None,
        "avg_per_active_day": r6(total / active) if active else None,
        "success_rate": r6(wins / len(days)) if days else None,
        "success_rates": window_success_rates(counts, tracking_start, today, polarity, target),
        "current_streak": current_streak(counts, tracking_start, today, polarity, target),
        "longest_streak": longest_streak(counts, tracking_start, today, polarity, target),
        "best_day": point(next(pair for pair in ordered if pair[1] == ordered[-1][1]))
        if days
        else None,
        "worst_day": point(ordered[0]) if days else None,
        "peak_hour": peak["hour"] if peak else None,
        "peak_hour_share": peak["share"] if peak else None,
        "last_entry_at": last,
        "hours_since_last": r6(max(0, (now - last).total_seconds() / 3600)) if last else None,
    }


def compare(counts, tracking_start, today, polarity, target, period, week_start):
    if period == "week":
        start = today - timedelta(days=(today.weekday() + (week_start == "sunday")) % 7)
        previous = start - timedelta(days=7)
    else:
        start = today.replace(day=1)
        previous = (start - timedelta(days=1)).replace(day=1)

    def measure(first, end):
        first = max(first, tracking_start)
        days = list(iter_days(first, end))
        total = sum(counts.get(day, 0) for day in days)
        wins = sum(is_success(counts.get(day, 0), polarity, target) for day in days)
        return {
            "start": first,
            "end": end,
            "total": total,
            "days_counted": len(days),
            "avg_per_day": r6(total / len(days)) if days else None,
            "success_rate": r6(wins / len(days)) if days else None,
        }

    current = measure(start, today)
    prior = measure(previous, min(start - timedelta(days=1), previous + (today - start)))

    def delta(key):
        a, b = current[key], prior[key]
        return r6(a - b) if a is not None and b is not None else None

    return {
        "period": period,
        "current": current,
        "previous": prior,
        "delta_total": current["total"] - prior["total"],
        "delta_avg_per_day": delta("avg_per_day"),
        "delta_success_rate": delta("success_rate"),
    }
