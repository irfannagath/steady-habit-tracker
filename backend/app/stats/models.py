from dataclasses import dataclass
from datetime import date, datetime


@dataclass(frozen=True)
class EntryPoint:
    local_date: date
    local_minute: int
    quantity: int
    occurred_at: datetime


def counts_by_date(entries: list[EntryPoint]) -> dict[date, int]:
    totals: dict[date, int] = {}
    for entry in entries:
        totals[entry.local_date] = totals.get(entry.local_date, 0) + entry.quantity
    return totals


def r6(value: float | None) -> float | None:
    if value is None:
        return None
    return round(float(value), 6)
