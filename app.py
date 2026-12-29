import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("DATABASE_PATH", BASE_DIR / "campusloop.db"))
ALLOWED_TYPES = {"Workshop", "Seminar", "Technical Event"}

app = Flask(__name__, static_folder=".", static_url_path="")
CORS(app, resources={r"/api/*": {"origins": os.environ.get("FRONTEND_ORIGIN", "*").split(",")}})

@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

def init_db():
    with get_db() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 2 AND 90),
            type TEXT NOT NULL CHECK(type IN ('Workshop','Seminar','Technical Event')),
            date TEXT NOT NULL,
            time TEXT NOT NULL,
            venue TEXT NOT NULL,
            department TEXT NOT NULL,
            coordinator TEXT NOT NULL,
            speaker TEXT DEFAULT '',
            participants INTEGER NOT NULL DEFAULT 0 CHECK(participants >= 0),
            description TEXT DEFAULT '',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_id INTEGER NOT NULL UNIQUE,
            objectives TEXT NOT NULL,
            summary TEXT NOT NULL,
            outcomes TEXT NOT NULL,
            feedback TEXT DEFAULT '',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_events_date ON events(date);
        CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
        """)
init_db()

def event_out(row):
    if row is None: return None
    return {
        "id": row["id"], "title": row["title"], "type": row["type"],
        "date": row["date"], "time": row["time"], "venue": row["venue"],
        "department": row["department"], "coordinator": row["coordinator"],
        "speaker": row["speaker"], "participants": row["participants"],
        "description": row["description"], "createdAt": row["created_at"],
        "updatedAt": row["updated_at"]
    }

def report_out(row):
    if row is None: return None
    return {
        "id": row["id"], "eventId": row["event_id"],
        "objectives": row["objectives"], "summary": row["summary"],
        "outcomes": row["outcomes"], "feedback": row["feedback"],
        "createdAt": row["created_at"], "updatedAt": row["updated_at"],
        "date": row["event_date"], "eventTitle": row["event_title"],
        "eventType": row["event_type"]
    }

def validate_event(data):
    errors = {}
    required = ["title", "type", "date", "time", "venue", "department", "coordinator"]
    for key in required:
        if not str(data.get(key, "")).strip():
            errors[key] = f"{key.replace('_',' ').capitalize()} is required."
    if data.get("type") and data["type"] not in ALLOWED_TYPES:
        errors["type"] = "Choose Workshop, Seminar, or Technical Event."
    if data.get("date"):
        try: datetime.strptime(data["date"], "%Y-%m-%d")
        except ValueError: errors["date"] = "Date must use YYYY-MM-DD format."
    try:
        participants = int(data.get("participants", 0))
        if participants < 0 or participants > 100000:
            errors["participants"] = "Participants must be between 0 and 100000."
    except (TypeError, ValueError):
        errors["participants"] = "Participants must be a whole number."
    if len(str(data.get("title", ""))) > 90: errors["title"] = "Title must be 90 characters or fewer."
    return errors

def validate_report(data):
    errors = {}
    for key in ["eventId", "objectives", "summary", "outcomes"]:
        if not str(data.get(key, "")).strip():
            errors[key] = f"{key} is required."
    try:
        if data.get("eventId") and int(data["eventId"]) < 1: raise ValueError()
    except (TypeError, ValueError):
        errors["eventId"] = "Choose a valid event."
    return errors

@app.get("/")
def home():
    return jsonify({"name": "CampusLoop API", "status": "running", "docs": "/api/health"})

@app.get("/api/health")
def health():
    return jsonify({"status": "ok", "database": "connected"})

@app.get("/api/events")
def list_events():
    clauses, values = [], []
    for field, param in [("type","type"),("department","department"),("date","date")]:
        value = request.args.get(param)
        if value: clauses.append(f"{field} = ?"); values.append(value)
    q = request.args.get("q", "").strip()
    if q: clauses.append("title LIKE ?"); values.append(f"%{q}%")
    sql = "SELECT * FROM events" + (" WHERE " + " AND ".join(clauses) if clauses else "") + " ORDER BY date, time"
    with get_db() as db: rows = db.execute(sql, values).fetchall()
    return jsonify([event_out(r) for r in rows])

@app.post("/api/events")
def create_event():
    data = request.get_json(silent=True) or {}
    errors = validate_event(data)
    if errors: return jsonify({"error":"Validation failed","details":errors}), 400
    fields = ["title","type","date","time","venue","department","coordinator","speaker","participants","description"]
    values = [str(data.get(k, "")).strip() if k != "participants" else int(data.get(k,0)) for k in fields]
    with get_db() as db:
        cur = db.execute(f"INSERT INTO events ({','.join(fields)}) VALUES ({','.join('?' for _ in fields)})", values)
        row = db.execute("SELECT * FROM events WHERE id=?", (cur.lastrowid,)).fetchone()
    return jsonify(event_out(row)), 201

@app.get("/api/events/<int:event_id>")
def get_event(event_id):
    with get_db() as db: row = db.execute("SELECT * FROM events WHERE id=?", (event_id,)).fetchone()
    if not row: return jsonify({"error":"Event not found"}), 404
    return jsonify(event_out(row))

@app.route("/api/events/<int:event_id>", methods=["PUT","PATCH"])
def update_event(event_id):
    data = request.get_json(silent=True) or {}
    with get_db() as db:
        old = db.execute("SELECT * FROM events WHERE id=?", (event_id,)).fetchone()
        if not old: return jsonify({"error":"Event not found"}), 404
        merged = dict(old); merged.update(data)
        errors = validate_event(merged)
        if errors: return jsonify({"error":"Validation failed","details":errors}), 400
        fields = ["title","type","date","time","venue","department","coordinator","speaker","participants","description"]
        vals = [str(merged.get(k, "")).strip() if k != "participants" else int(merged.get(k,0)) for k in fields]
        db.execute(f"UPDATE events SET {','.join(k+'=?' for k in fields)}, updated_at=CURRENT_TIMESTAMP WHERE id=?", vals+[event_id])
        row = db.execute("SELECT * FROM events WHERE id=?", (event_id,)).fetchone()
    return jsonify(event_out(row))

@app.delete("/api/events/<int:event_id>")
def delete_event(event_id):
    with get_db() as db:
        cur = db.execute("DELETE FROM events WHERE id=?", (event_id,))
        if cur.rowcount == 0: return jsonify({"error":"Event not found"}), 404
    return jsonify({"message":"Event and linked report deleted"})

@app.get("/api/reports")
def list_reports():
    with get_db() as db:
        rows = db.execute("""SELECT r.*, e.date AS event_date, e.title AS event_title, e.type AS event_type
          FROM reports r JOIN events e ON e.id=r.event_id ORDER BY r.updated_at DESC, r.id DESC""").fetchall()
    return jsonify([report_out(r) for r in rows])

@app.post("/api/reports")
def create_report():
    data = request.get_json(silent=True) or {}
    errors = validate_report(data)
    if errors: return jsonify({"error":"Validation failed","details":errors}), 400
    try: event_id = int(data["eventId"])
    except (TypeError, ValueError): return jsonify({"error":"Choose a valid event"}), 400
    with get_db() as db:
        if not db.execute("SELECT id FROM events WHERE id=?", (event_id,)).fetchone():
            return jsonify({"error":"Linked event not found"}), 404
        try:
            cur = db.execute("INSERT INTO reports(event_id,objectives,summary,outcomes,feedback) VALUES(?,?,?,?,?)",
                (event_id, data["objectives"].strip(), data["summary"].strip(), data["outcomes"].strip(), data.get("feedback","").strip()))
        except sqlite3.IntegrityError:
            return jsonify({"error":"A report already exists for this event. Edit the existing report instead."}), 409
        row = db.execute("""SELECT r.*, e.date AS event_date, e.title AS event_title, e.type AS event_type
          FROM reports r JOIN events e ON e.id=r.event_id WHERE r.id=?""", (cur.lastrowid,)).fetchone()
    return jsonify(report_out(row)), 201

@app.get("/api/reports/<int:report_id>")
def get_report(report_id):
    with get_db() as db:
        row = db.execute("""SELECT r.*, e.date AS event_date, e.title AS event_title, e.type AS event_type
          FROM reports r JOIN events e ON e.id=r.event_id WHERE r.id=?""", (report_id,)).fetchone()
    if not row: return jsonify({"error":"Report not found"}), 404
    return jsonify(report_out(row))

@app.route("/api/reports/<int:report_id>", methods=["PUT","PATCH"])
def update_report(report_id):
    data = request.get_json(silent=True) or {}
    with get_db() as db:
        old = db.execute("SELECT * FROM reports WHERE id=?", (report_id,)).fetchone()
        if not old: return jsonify({"error":"Report not found"}), 404
        merged = {"eventId":old["event_id"],"objectives":old["objectives"],"summary":old["summary"],"outcomes":old["outcomes"],"feedback":old["feedback"]}
        merged.update(data)
        errors = validate_report(merged)
        if errors: return jsonify({"error":"Validation failed","details":errors}), 400
        event_id = int(merged["eventId"])
        if not db.execute("SELECT id FROM events WHERE id=?", (event_id,)).fetchone():
            return jsonify({"error":"Linked event not found"}), 404
        try:
            db.execute("""UPDATE reports SET event_id=?, objectives=?, summary=?, outcomes=?, feedback=?,
                updated_at=CURRENT_TIMESTAMP WHERE id=?""",
                (event_id,merged["objectives"].strip(),merged["summary"].strip(),merged["outcomes"].strip(),merged.get("feedback","").strip(),report_id))
        except sqlite3.IntegrityError:
            return jsonify({"error":"That event already has a report."}), 409
        row = db.execute("""SELECT r.*, e.date AS event_date, e.title AS event_title, e.type AS event_type
          FROM reports r JOIN events e ON e.id=r.event_id WHERE r.id=?""", (report_id,)).fetchone()
    return jsonify(report_out(row))

@app.delete("/api/reports/<int:report_id>")
def delete_report(report_id):
    with get_db() as db:
        cur = db.execute("DELETE FROM reports WHERE id=?", (report_id,))
        if cur.rowcount == 0: return jsonify({"error":"Report not found"}), 404
    return jsonify({"message":"Report deleted"})

@app.get("/<path:filename>")
def frontend_file(filename):
    # Also allows the Flask app to serve the frontend when run as one service.
    target = (BASE_DIR / filename).resolve()
    if not str(target).startswith(str(BASE_DIR.resolve())) or not target.is_file():
        return jsonify({"error":"Not found"}), 404
    return send_from_directory(BASE_DIR, filename)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
