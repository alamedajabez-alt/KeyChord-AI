
"""POST /api/songs/{id}/analyze and GET /api/analyses/{id}."""
import uuid

from sqlalchemy import func, select

from app.models import Analysis, Song, User
from app.worker import queue
from test_songs_api import env, make_wav, upload  # noqa: F401 - `env` is a fixture


def _song_id(env) -> str:
    r = upload(env, make_wav(1))
    assert r.status_code == 201
    return r.json()["id"]


def _count(env) -> int:
    with env.Session() as db:
        return db.scalar(select(func.count()).select_from(Analysis))


def test_analyze_queues_a_job(env):
    sid = _song_id(env)
    r = env.client.post(f"/api/songs/{sid}/analyze")
    assert r.status_code == 202
    body = r.json()
    assert body["status"] == "queued"
    with env.Session() as db:
        a = db.get(Analysis, uuid.UUID(body["analysis_id"]))
        assert str(a.song_id) == sid and a.status == "queued" and a.progress == 0


def test_analyze_is_idempotent_while_active(env):
    sid = _song_id(env)
    first = env.client.post(f"/api/songs/{sid}/analyze").json()
    second = env.client.post(f"/api/songs/{sid}/analyze").json()
    assert first["analysis_id"] == second["analysis_id"]
    assert _count(env) == 1


def test_analyze_again_after_finish_starts_a_new_one(env):
    sid = _song_id(env)
    first = env.client.post(f"/api/songs/{sid}/analyze").json()
    with env.Session() as db:
        db.get(Analysis, uuid.UUID(first["analysis_id"])).status = "failed"
        db.commit()
    second = env.client.post(f"/api/songs/{sid}/analyze").json()
    assert second["analysis_id"] != first["analysis_id"]
    assert second["status"] == "queued"


def test_analyze_unknown_song_is_404(env):
    assert env.client.post(f"/api/songs/{uuid.uuid4()}/analyze").status_code == 404
    assert _count(env) == 0


def test_analyze_bad_id_is_422(env):
    assert env.client.post("/api/songs/not-a-uuid/analyze").status_code == 422


def _other_users_song(env) -> uuid.UUID:
    with env.Session() as db:
        other = User(name="Other", email="other@example.com", password_hash="x")
        db.add(other)
        db.flush()
        song = Song(user_id=other.id, original_filename="x.wav", storage_path="songs/x/original.wav",
                    duration=1.0, audio_format="wav", size_bytes=1)
        db.add(song)
        db.commit()
        return song.id


def test_cannot_analyze_someone_elses_song(env):
    sid = _other_users_song(env)
    assert env.client.post(f"/api/songs/{sid}/analyze").status_code == 404
    assert _count(env) == 0


def test_get_analysis_reports_queued(env):
    aid = env.client.post(f"/api/songs/{_song_id(env)}/analyze").json()["analysis_id"]
    r = env.client.get(f"/api/analyses/{aid}")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    body = r.json()
    assert body["id"] == aid and body["status"] == "queued" and body["progress"] == 0
    assert body["error_message"] is None and body["completed_at"] is None


def test_get_analysis_follows_the_worker_through_to_completion(env):
    sid = _song_id(env)
    aid = env.client.post(f"/api/songs/{sid}/analyze").json()["analysis_id"]
    with env.Session() as db:
        claim = queue.claim_next(db)
        assert claim is not None
        queue.update_progress(db, claim, "chroma", 0.4)
    running = env.client.get(f"/api/analyses/{aid}").json()
    assert (running["status"], running["stage"], running["progress"]) == ("running", "chroma", 0.4)

    with env.Session() as db:
        queue.complete(db, claim, {"estimated_key": "C major", "key_confidence": 0.9, "tempo": 120.0, "chords": [], "notes": []})
    done = env.client.get(f"/api/analyses/{aid}").json()
    assert done["status"] == "completed" and done["progress"] == 1
    assert done["estimated_key"] == "C major" and done["tempo"] == 120.0 and done["completed_at"]


def test_get_analysis_exposes_the_worker_failure_message(env):
    aid = env.client.post(f"/api/songs/{_song_id(env)}/analyze").json()["analysis_id"]
    with env.Session() as db:
        claim = queue.claim_next(db)
        queue.fail(db, claim, "Analysis failed. Please try again.")
    body = env.client.get(f"/api/analyses/{aid}").json()
    assert body["status"] == "failed" and body["error_message"] == "Analysis failed. Please try again."


def test_get_analysis_unknown_and_foreign_are_the_same_404(env):
    with env.Session() as db:
        other_song = _other_users_song(env)
        foreign = queue.enqueue_analysis(db, other_song)
        foreign_id = foreign.id
    missing = env.client.get(f"/api/analyses/{uuid.uuid4()}")
    foreign_r = env.client.get(f"/api/analyses/{foreign_id}")
    assert missing.status_code == foreign_r.status_code == 404
    assert missing.json() == foreign_r.json()


def test_deleting_a_song_removes_its_analyses(env):
    sid = _song_id(env)
    aid = env.client.post(f"/api/songs/{sid}/analyze").json()["analysis_id"]
    assert env.client.delete(f"/api/songs/{sid}").status_code == 204
    assert env.client.get(f"/api/analyses/{aid}").status_code == 404

