import os
import tempfile
import pytest

from app import app, init_db

@pytest.fixture()
def client(tmp_path, monkeypatch):
    db_path = tmp_path / "test.db"
    monkeypatch.setattr("app.DB_PATH", db_path)
    init_db()
    app.config.update(TESTING=True)
    with app.test_client() as client:
        yield client

def sample_event():
    return {"title":"AI Workshop","type":"Workshop","date":"2027-01-15","time":"10:30",
            "venue":"Seminar Hall","department":"CSE","coordinator":"Faculty Coordinator",
            "speaker":"Guest Speaker","participants":35,"description":"Testing event"}

def test_health(client):
    assert client.get("/api/health").status_code == 200

def test_event_crud(client):
    created = client.post("/api/events", json=sample_event())
    assert created.status_code == 201
    event_id = created.get_json()["id"]
    assert client.get(f"/api/events/{event_id}").status_code == 200
    updated = client.put(f"/api/events/{event_id}", json={"title":"Updated AI Workshop"})
    assert updated.status_code == 200
    assert updated.get_json()["title"] == "Updated AI Workshop"
    assert client.delete(f"/api/events/{event_id}").status_code == 200
    assert client.get(f"/api/events/{event_id}").status_code == 404

def test_event_validation(client):
    response = client.post("/api/events", json={"title":"","type":"Unknown"})
    assert response.status_code == 400

def test_report_crud_and_event_cascade(client):
    event = client.post("/api/events", json=sample_event()).get_json()
    report_data = {"eventId":event["id"],"objectives":"Learn","summary":"Conducted","outcomes":"Skills gained","feedback":"Good"}
    created = client.post("/api/reports", json=report_data)
    assert created.status_code == 201
    report_id = created.get_json()["id"]
    assert client.get(f"/api/reports/{report_id}").status_code == 200
    assert client.put(f"/api/reports/{report_id}", json={"summary":"Updated summary"}).status_code == 200
    assert client.delete(f"/api/events/{event['id']}").status_code == 200
    assert client.get(f"/api/reports/{report_id}").status_code == 404

def test_duplicate_report_per_event(client):
    event = client.post("/api/events", json=sample_event()).get_json()
    payload = {"eventId":event["id"],"objectives":"A","summary":"B","outcomes":"C"}
    assert client.post("/api/reports", json=payload).status_code == 201
    assert client.post("/api/reports", json=payload).status_code == 409
