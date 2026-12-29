# CampusLoop — Flask + SQLite submission build

## Technology stack
- Frontend: HTML, CSS, JavaScript
- Backend: Python Flask REST API
- Database: SQLite (created automatically as `campusloop.db`)
- Deployment: Netlify for static frontend; Render for Flask API

## Run locally
1. Install Python 3.10+.
2. In this folder run: `python -m venv .venv`
3. Activate it, then run: `pip install -r requirements.txt`
4. Run: `python app.py`
5. Open `http://127.0.0.1:5000`.

The Flask app serves the pages and API from one origin locally. For Netlify + Render deployment, set `window.CAMPUSLOOP_API_URL` in `js/config.js` to the Render service URL.

## Render deployment
- New > Web Service > connect the GitHub repository
- Root Directory: leave blank (app.py and requirements.txt are in repository root)
- Runtime: Python 3
- Build command: `pip install -r requirements.txt`
- Start command: `gunicorn app:app`
- Optional environment variable: `FRONTEND_ORIGIN=https://YOUR-NETLIFY-SITE.netlify.app`
- Persistent disk recommended for SQLite at `/var/data`, with `DATABASE_PATH=/var/data/campusloop.db`. Without a persistent disk, SQLite data may be lost on redeploy/restart.

## API endpoints
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Health check |
| GET | `/api/events` | List; supports q, type, department, date filters |
| POST | `/api/events` | Create event |
| GET | `/api/events/<id>` | Read one event |
| PUT/PATCH | `/api/events/<id>` | Update event |
| DELETE | `/api/events/<id>` | Delete event and linked report |
| GET | `/api/reports` | List reports |
| POST | `/api/reports` | Create report |
| GET | `/api/reports/<id>` | Read one report |
| PUT/PATCH | `/api/reports/<id>` | Update report |
| DELETE | `/api/reports/<id>` | Delete report |

## Important notes
- The API validates required fields, event type, date format, participant count and event/report relationships.
- Reports are one-per-event, enforced by a UNIQUE constraint. Deleting an event cascades to its report.
- This educational prototype has no login or role-based access. Do not store private or sensitive information until authentication and authorization are added.
- Run the included tests with `pytest` after installing `pytest`.
