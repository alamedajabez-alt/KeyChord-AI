# KeyChord AI
Chord and note transcription for keyboard players. See `docs/ARCHITECTURE.md`.

## Status
Working today: upload (type, size and duration checks), streaming playback with seeking, a song library with delete,
and a background-worker framework. The worker now detects **chords** (12 qualities x 12 roots, harmonic-overtone
templates, Viterbi smoothing, slash bass, an `uncertain` flag) and tempo from the audio. **Key estimation and note transcription are not
implemented yet** (those fields stay empty), and nothing in this repo fakes results.

## Setup
```bash
cp .env.example backend/.env
docker compose -f infra/docker-compose.yml up -d        # PostgreSQL (127.0.0.1 only)

cd backend
python3.12 -m venv .venv && source .venv/bin/activate    # 3.11-3.13 run the API; use 3.11/3.12 for the audio stack
                                                         # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt -c constraints.txt
alembic upgrade head
uvicorn app.main:app --reload                            # http://localhost:8000/docs
python -m app.worker                                     # optional, second terminal: background analysis worker
pytest

# new terminal
cd frontend && npm install && npm run dev                # http://localhost:5173
```
`backend/.env` and the storage folder are resolved relative to `backend/`, so the API, the worker and Alembic agree
no matter which directory you start them from. Outside `KEYCHORD_ENV=development` the app refuses to start with the
default `KEYCHORD_SECRET_KEY`.

Install `ffmpeg` on your system for M4A support. `requirements-audio.txt` is installed in Phase 4.

## Tests against real PostgreSQL (optional)
The default test run uses SQLite. `tests/test_postgres.py` checks what SQLite cannot (job claiming with
`SKIP LOCKED`, and that the migration matches the models). Point it at any PostgreSQL server; it works inside a
temporary schema it creates and drops:
```bash
KEYCHORD_TEST_DATABASE_URL=postgresql+psycopg://keychord:keychord@localhost:5432/keychord pytest tests/test_postgres.py
```

Accuracy is measured with `python backend/scripts/evaluate_chords.py` (mir_eval); see `backend/evaluation/README.md`.
