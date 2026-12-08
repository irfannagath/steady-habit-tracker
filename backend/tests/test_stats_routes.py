from datetime import UTC, datetime

from app.config import Settings
from app.main import create_app
from app.stats.ranges import subtract_months
from fastapi.testclient import TestClient


def test_completed_days_and_patterns(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "app.main.get_settings", lambda: Settings(db_path=str(tmp_path / "test.db"))
    )
    monkeypatch.setattr("app.clock.now_utc", lambda: datetime(2026, 4, 9, 17, tzinfo=UTC))
    with TestClient(create_app()) as client:
        client.put("/api/v1/settings", json={"timezone": "Asia/Kolkata"})
        data = {
            "name": "Water",
            "mode": "multiple",
            "polarity": "positive",
            "target": 2,
            "tracking_start": "2026-04-07",
        }
        habit = client.post("/api/v1/habits", json=data).json()
        path = f"/api/v1/habits/{habit['id']}"
        entry = client.post(
            path + "/entries",
            json={
                "occurred_at": "2026-04-07T23:30:00+05:30",
                "quantity": 4,
            },
        ).json()
        assert entry["local_date"] == "2026-04-07"
        assert entry["local_minute"] == 1410
        client.post(path + "/entries", json={"quantity": 3}).raise_for_status()

        def stats(name, **params):
            return client.get(path + "/stats/" + name, params=params).raise_for_status().json()

        summary = stats("summary", range="30d")
        assert (summary["days_counted"], summary["total"], summary["avg_per_day"]) == (2, 4, 2)
        assert summary["success_rates"]["7d"] == 0.5
        assert summary["current_streak"] == 1
        assert [point["count"] for point in stats("daily")["points"]] == [4, 0, 3]
        assert stats("weekly")["buckets"][0]["avg_per_day"] == 2
        assert stats("by-hour", bucket="30m")["peak"] == {
            "start_minute": 1410,
            "hour": 23,
            "share": 0.571429,
        }
        assert stats("hour-weekday")["matrix"][1][23] == 4
        client.put("/api/v1/settings", json={"timezone": "UTC", "week_start": "sunday"})
        updated = client.patch(
            f"/api/v1/entries/{entry['id']}", json={"note": "Stayed local"}
        ).json()
        assert (updated["local_date"], updated["local_minute"]) == ("2026-04-07", 1410)
        assert stats("weekly")["buckets"][0]["label"] == "2026-04-05"
        assert client.get(path + "/stats/daily", params={"range": "year:0000"}).status_code == 422


def test_month_end_clamps_to_leap_day():
    assert subtract_months(datetime(2024, 5, 31).date(), 3).isoformat() == "2024-02-29"
