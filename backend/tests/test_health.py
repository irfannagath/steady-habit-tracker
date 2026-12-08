from app.main import create_app
from fastapi.testclient import TestClient


def test_health() -> None:
    client = TestClient(create_app())
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_hello(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr("app.main.REPO_ROOT", tmp_path)
    client = TestClient(create_app())
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["message"] == "Habit Tracker"
