import csv
from copy import deepcopy

from app.config import Settings
from app.main import create_app
from fastapi.testclient import TestClient


def test_backup_restore_and_insights(tmp_path, monkeypatch):
    def tracker(name):
        config = Settings(db_path=str(tmp_path / name))
        monkeypatch.setattr("app.main.get_settings", lambda: config)
        return TestClient(create_app())

    with tracker("source.db") as client:
        client.put("/api/v1/settings", json={"timezone": "Asia/Kolkata"}).raise_for_status()
        habit = (
            client.post(
                "/api/v1/habits",
                json={
                    "name": "Workout",
                    "mode": "once",
                    "polarity": "positive",
                    "tracking_start": "2025-01-01",
                },
            )
            .raise_for_status()
            .json()
        )
        path = f"/api/v1/habits/{habit['id']}"
        client.post(
            path + "/entries",
            json={
                "occurred_at": "2025-01-03T23:45:00+05:30",
                "note": "=1+2",
            },
        ).raise_for_status()
        client.post(path + "/archive").raise_for_status()
        client.put(
            "/api/v1/settings",
            json={
                "timezone": "UTC",
                "week_start": "sunday",
            },
        ).raise_for_status()
        response = client.get("/api/v1/export?format=json").raise_for_status()
        assert response.headers["content-disposition"].endswith('"habit-tracker.json"')
        bundle = response.json()
        spreadsheet = client.get("/api/v1/export?format=csv").raise_for_status()
        row = next(csv.DictReader(spreadsheet.text.splitlines()))
        assert (row["habit_name"], row["note"]) == ("Workout", "'=1+2")

    with tracker("destination.db") as client:
        bad = deepcopy(bundle)
        bad["entries"][0]["habit_id"] = 999
        assert client.post("/api/v1/import", json=bad).status_code == 422
        assert client.get("/api/v1/habits?include_archived=true").json() == []
        assert client.post("/api/v1/import", json=bundle).raise_for_status().json() == {
            "habits": 1,
            "entries": 1,
        }
        assert client.post("/api/v1/import", json=bundle).status_code == 409
        assert client.get("/api/v1/export").json() == bundle
        item = (
            client.get(
                "/api/v1/stats/overview",
                params={
                    "from": "2025-01-01",
                    "to": "2025-01-04",
                },
            )
            .raise_for_status()
            .json()["habits"][0]
        )
        assert item["habit"]["archived_at"]
        assert (item["total"], item["avg_per_day"], item["success_rate"]) == (1, 0.25, 0.25)
        assert bundle["entries"][0]["local_minute"] == 1425
