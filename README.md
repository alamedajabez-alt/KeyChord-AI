# KeyChord AI

Upload a song, get chords and piano voicings. Three processes run together:

| Part | What it is | Port |
|------|------------|------|
| PostgreSQL | database (Docker) | 5433 |
| API | FastAPI (`backend/`) | 8000 |
| Worker | audio analysis (`python -m app.worker`) | – |
| Frontend | React + Vite (`frontend/`) | 5173 |

## 1. Install these once

| Tool | Version | Check with |
|------|---------|------------|
| Node.js (includes npm) | 20.19+ (22 LTS recommended) | `node -v` |
| Python | 3.11 or 3.12 (not 3.13+: audio wheels lag) | `python3 --version` |
| Docker Desktop | any recent | `docker --version` |
| FFmpeg | any recent, on your PATH | `ffmpeg -version` |

Install FFmpeg: macOS `brew install ffmpeg` · Ubuntu/Debian `sudo apt install ffmpeg` · Windows `winget install Gyan.FFmpeg`.

## 2. Database

```bash
docker compose -f infra/docker-compose.yml up -d
```

## 3. Backend (API + worker)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt -c constraints.txt
pip install -r requirements-audio.txt
cp .env.example .env                 # Windows: copy .env.example .env
alembic upgrade head                 # creates the tables
uvicorn app.main:app --reload --port 8000
```

Open a **second terminal** for the worker (it does the actual chord analysis; without it songs stay "queued"):

```bash
cd backend && source .venv/bin/activate
python -m app.worker
```

## 4. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173, create an account, and upload a song.

## Checks

```bash
cd backend && pytest          # ~3 min
cd frontend && npm run lint && npm run build
```

## Troubleshooting

- **"API Disconnected" in the sidebar**: the API is not running on port 8000, or the database is down. Test http://localhost:8000/api/health.
- **Songs stay "queued"**: the worker (step 3, second terminal) is not running.
- **`connection refused` on port 5432/5433**: start Docker, run step 2 again.
- **Worker says audio libraries are missing**: run `pip install -r requirements-audio.txt` inside the same virtualenv.
