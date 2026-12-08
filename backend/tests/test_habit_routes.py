from app.config import Settings
from app.main import create_app
from fastapi.testclient import TestClient


def test_entry_and_habit_actions_use_distinct_routes(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "app.main.get_settings", lambda: Settings(db_path=str(tmp_path / "test.db"))
    )
    with TestClient(create_app()) as client:
        response = client.post(
            "/api/v1/habits", json={"name": "Water", "mode": "multiple", "polarity": "positive"}
        )
        assert response.status_code == 201
        habit_id = response.json()["id"]

        response = client.post(f"/api/v1/habits/{habit_id}/entries", json={})
        assert response.status_code == 201
        assert response.json()["habit_id"] == habit_id
        day = response.json()["local_date"]
        history_url = f"/api/v1/habits/{habit_id}/entries"
        assert client.get(history_url, params={"from": day, "to": day}).json()["total"] == 1
        assert client.get(history_url, params={"to": "2000-01-01"}).json()["total"] == 0
        assert client.get("/api/v1/dashboard/today").json()["habits"][0]["today_count"] == 1
        assert client.post(f"/api/v1/habits/{habit_id}/archive").status_code == 200
        assert client.post(f"/api/v1/habits/{habit_id}/unarchive").status_code == 200
        assert client.post(f"/api/v1/habits/{habit_id}/toggle").status_code == 409
        assert client.post(f"/api/v1/habits/{habit_id}/unknown").status_code == 404
