
"""GET /api/analyses/{id}/chords, /notes and GET /api/songs/{id}/analysis -- incl. a full upload -> worker -> API run."""
import pathlib
import tempfile
import threading
import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.models import Analysis, ChordVoicing, DetectedChord, DetectedNote, Song, User
from test_songs_api import env, make_wav, upload  # noqa: F401 - `env` is a fixture


def _song(env) -> str:
    r = upload(env, make_wav(1))
    assert r.status_code == 201
    return r.json()["id"]


def _analysis(env, song_id: str, status="completed", age=0) -> uuid.UUID:
    with env.Session() as db:
        a = Analysis(song_id=uuid.UUID(song_id), status=status, analysis_version="test", params={},
                     created_at=datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(minutes=age))
        db.add(a)
        db.commit()
        return a.id


def _chord(db, analysis_id, name, start, end, voicing=("suggested_basic", ["C2", "G2"], ["E4", "G4", "C5"]), **kw):
    c = DetectedChord(analysis_id=analysis_id, chord_name=name, root_note=name[0], chord_quality="maj", bass_note=None,
                      start_time=start, end_time=end, confidence=0.8, inversion=0, source="detected", **kw)
    if voicing:
        c.voicings = [ChordVoicing(voicing_type=voicing[0], left_hand_notes=voicing[1], right_hand_notes=voicing[2])]
    db.add(c)
    return c


# ---------- /chords ----------

def test_chords_come_back_in_time_order_with_their_voicing(env):
    aid = _analysis(env, _song(env))
    with env.Session() as db:
        _chord(db, aid, "G", 2.0, 4.0)
        _chord(db, aid, "C", 0.0, 2.0, voicing=None)           # inserted out of order, and without a voicing
        _chord(db, aid, "Am", 4.0, 6.0, uncertain=True)
        db.commit()
    r = env.client.get(f"/api/analyses/{aid}/chords")
    assert r.status_code == 200
    chords = r.json()
    assert [c["chord_name"] for c in chords] == ["C", "G", "Am"]
    assert chords[0]["voicing"] is None
    assert chords[1]["voicing"] == {"left_hand_notes": ["C2", "G2"], "right_hand_notes": ["E4", "G4", "C5"],
                                    "voicing_type": "suggested_basic"}
    assert [c["uncertain"] for c in chords] == [False, False, True]
    assert set(chords[1]) == {"id", "chord_name", "root_note", "chord_quality", "bass_note", "start_time", "end_time",
                              "confidence", "inversion", "uncertain", "source", "voicing"}
    assert "storage_path" not in r.text


def test_an_edited_voicing_wins_over_the_suggestion(env):
    aid = _analysis(env, _song(env))
    with env.Session() as db:
        c = _chord(db, aid, "C", 0.0, 2.0)
        c.voicings.append(ChordVoicing(voicing_type="user_edited", left_hand_notes=["C2"], right_hand_notes=["C4"]))
        db.commit()
    (chord,) = env.client.get(f"/api/analyses/{aid}/chords").json()
    assert chord["voicing"]["voicing_type"] == "user_edited" and chord["voicing"]["right_hand_notes"] == ["C4"]


def test_a_completed_analysis_with_no_chords_is_an_empty_list_not_an_error(env):
    aid = _analysis(env, _song(env))
    assert env.client.get(f"/api/analyses/{aid}/chords").json() == []


@pytest.mark.parametrize("status", ["queued", "running", "failed"])
def test_chords_of_an_unfinished_analysis_are_409(env, status):
    aid = _analysis(env, _song(env), status=status)
    r = env.client.get(f"/api/analyses/{aid}/chords")
    assert r.status_code == 409 and status in r.json()["detail"]


def test_chords_unknown_foreign_and_malformed_ids(env):
    assert env.client.get(f"/api/analyses/{uuid.uuid4()}/chords").status_code == 404
    assert env.client.get("/api/analyses/not-a-uuid/chords").status_code == 422
    with env.Session() as db:
        other = User(name="O", email="o@example.com", password_hash="x")
        db.add(other)
        db.flush()
        song = Song(user_id=other.id, original_filename="x.wav", storage_path="songs/x/original.wav", duration=1.0,
                    audio_format="wav", size_bytes=1)
        db.add(song)
        db.flush()
        a = Analysis(song_id=song.id, status="completed", analysis_version="t", params={})
        db.add(a)
        db.commit()
        foreign = a.id
    assert env.client.get(f"/api/analyses/{foreign}/chords").status_code == 404   # same answer as "doesn't exist"
    assert env.client.get(f"/api/analyses/{foreign}/notes").status_code == 404


# ---------- /notes ----------

def test_notes_are_a_separate_empty_until_transcribed_list(env):
    aid = _analysis(env, _song(env))
    assert env.client.get(f"/api/analyses/{aid}/notes").json() == []
    with env.Session() as db:
        for pitch, start in ((64, 1.0), (60, 0.0), (67, 1.0)):
            db.add(DetectedNote(analysis_id=aid, pitch=pitch, note_name="x", octave=4, start_time=start, end_time=start + 1,
                                confidence=0.9, estimated_hand="right"))
        db.commit()
    notes = env.client.get(f"/api/analyses/{aid}/notes").json()
    assert [(n["pitch"], n["start_time"]) for n in notes] == [(60, 0.0), (64, 1.0), (67, 1.0)]
    assert notes[0]["estimated_hand"] == "right"
    assert env.client.get(f"/api/analyses/{_analysis(env, _song(env), status='running')}/notes").status_code == 409


# ---------- /songs/{id}/analysis ----------

def test_latest_analysis_of_a_song(env):
    sid = _song(env)
    r = env.client.get(f"/api/songs/{sid}/analysis")
    assert r.status_code == 404
    old = _analysis(env, sid, status="failed", age=0)
    new = _analysis(env, sid, status="running", age=5)
    r = env.client.get(f"/api/songs/{sid}/analysis")
    assert r.status_code == 200 and r.json()["id"] == str(new) and r.json()["status"] == "running"
    assert r.headers["cache-control"] == "no-store" and str(old) != r.json()["id"]
    assert env.client.get(f"/api/songs/{uuid.uuid4()}/analysis").status_code == 404
    assert env.client.get("/api/songs/nope/analysis").status_code == 422


# ---------- the whole chain ----------

def test_upload_analyze_worker_then_chords_with_voicings_over_the_api(env):
    synth = pytest.importorskip("synth")
    pytest.importorskip("librosa")
    from app.worker.loop import Worker, WorkerConfig

    spec = [(synth.Chord(0, "maj"), 3.0), (synth.Chord(7, "7"), 3.0), (synth.Chord(9, "min", bass=0), 3.0)]
    rendered = synth.render_progression(spec)
    with tempfile.TemporaryDirectory() as tmp:
        path = synth.write_wav(pathlib.Path(tmp) / "p.wav", rendered.signal, rendered.sr)
        sid = upload(env, pathlib.Path(path).read_bytes()).json()["id"]
    aid = env.client.post(f"/api/songs/{sid}/analyze").json()["analysis_id"]
    assert env.client.get(f"/api/analyses/{aid}/chords").status_code == 409          # queued: nothing yet
    assert Worker(env.Session, env.storage, WorkerConfig(timeout_seconds=300)).run_once(threading.Event()) is True
    assert env.client.get(f"/api/songs/{sid}/analysis").json()["status"] == "completed"
    chords = env.client.get(f"/api/analyses/{aid}/chords").json()
    assert [c["chord_name"] for c in chords] == ["C", "G7", "Am/C"]
    assert [c["bass_note"] for c in chords] == [None, None, "C"]
    for c in chords:
        v = c["voicing"]
        assert v["voicing_type"] == "suggested_basic" and v["left_hand_notes"] and v["right_hand_notes"]
        assert 0 <= c["confidence"] <= 1 and c["end_time"] > c["start_time"]
    assert chords[0]["voicing"]["left_hand_notes"] == ["C2", "G2"]
    assert chords[2]["voicing"]["left_hand_notes"] == ["C2", "C3"]                      # slash bass in the left hand
    assert env.client.get(f"/api/analyses/{aid}/notes").json() == []                    # no transcription yet: empty, not faked

