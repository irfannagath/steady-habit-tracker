from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.schemas import (
    BucketsOut,
    ByHourOut,
    ByWeekdayOut,
    CompareOut,
    DailyOut,
    HourWeekdayOut,
    SummaryOut,
)
from app.services.habits import effective_target, get_habit
from app.services.statistics import HabitStats
from app.stats import patterns, trends
from app.stats.daily import daily_series


def stats_router(session):
    router = APIRouter(prefix="/api/v1/habits/{habit_id}/stats")

    Db = Annotated[Session, Depends(session)]

    def context(
        habit_id: int,
        range_key: Annotated[str, Query(alias="range")] = "30d",
        from_date: Annotated[date | None, Query(alias="from")] = None,
        to_date: Annotated[date | None, Query(alias="to")] = None,
        *,
        db: Db,
    ):
        return HabitStats.load(db, get_habit(db, habit_id), range_key, from_date, to_date)

    Stats = Annotated[HabitStats, Depends(context)]

    @router.get("/summary", response_model=SummaryOut)
    def summary(stats: Stats):
        return {**stats.metadata, **stats.summary()}

    @router.get("/daily", response_model=DailyOut)
    def daily(stats: Stats):
        start = max(stats.span.start, stats.habit.tracking_start)
        return {**stats.metadata, "points": daily_series(stats.counts, start, stats.span.end)}

    @router.get("/weekly", response_model=BucketsOut)
    @router.get("/monthly", response_model=BucketsOut)
    @router.get("/yearly", response_model=BucketsOut)
    def bucketed(request: Request, *, stats: Stats):
        granularity = {"weekly": "week", "monthly": "month", "yearly": "year"}[
            request.url.path.rsplit("/", 1)[-1]
        ]
        start, end = stats.completed_bounds()
        return {
            **stats.metadata,
            "granularity": granularity,
            "week_start": stats.week_start if granularity == "week" else None,
            "buckets": trends.buckets(
                stats.counts,
                start,
                end,
                stats.habit.polarity,
                effective_target(stats.habit),
                granularity,
                stats.week_start,
            ),
        }

    @router.get("/by-hour", response_model=ByHourOut)
    def by_hour(bucket: Literal["60m", "30m"] = "60m", *, stats: Stats):
        return {**stats.metadata, **patterns.by_hour(stats.selected, int(bucket[:-1]))}

    @router.get("/by-weekday", response_model=ByWeekdayOut)
    def by_weekday(stats: Stats):
        return {
            **stats.metadata,
            "days": patterns.by_weekday(stats.counts, *stats.completed_bounds()),
        }

    @router.get("/hour-weekday", response_model=HourWeekdayOut)
    def hour_weekday(stats: Stats):
        return {
            **stats.metadata,
            "weekday_index": "monday=0",
            "matrix": patterns.hour_weekday(stats.selected),
        }

    @router.get("/compare", response_model=CompareOut)
    def compare(period: Literal["week", "month"] = "week", *, stats: Stats):
        return {
            "habit_id": stats.habit.id,
            **trends.compare(
                stats.counts,
                stats.habit.tracking_start,
                stats.today,
                stats.habit.polarity,
                effective_target(stats.habit),
                period,
                stats.week_start,
            ),
        }

    return router
