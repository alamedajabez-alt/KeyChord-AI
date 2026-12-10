
"""The chord decoder on synthesised audio, where the right answer is known. Needs requirements-audio.txt.

Ground truth comes from tests/synth.py (its own hand-written interval table), not from the template bank.
"""
import threading
import uuid

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("librosa")
pytest.importorskip("soundfile")

import synth as S  # noqa: E402
from sqlalchemy import create_engine, select  # noqa: E402
from sqlalchemy.dialects.postgresql import JSONB  # noqa: E402
from sqlalchemy.ext.compiler import compiles  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.audio import features as F  # noqa: E402
from app.audio.chords import QUALITY_KEYS, UNCERTAIN_BELOW, decode_chords  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.models import Analysis, DetectedChord, Song, User  # noqa: E402
from app.worker.loop import Worker, WorkerConfig  # noqa: E402
from app.worker.pipeline import run_analysis  # noqa: E402

PC = {n: i for i, n in enumerate(S.NOTE_NAMES)}


def decode(tmp_path, rendered):
    return decode_chords(F.extract_features(S.write_wav(tmp_path / "x.wav", rendered.signal, rendered.sr)))


def one(chord, seconds=3.0, **kw):
    return S.render_progression([(chord, seconds)], **kw)


def dominant(segments):
    return max(segments, key=lambda s: s.end_time - s.start_time)


def failures(tmp_path, roots, seconds=3.0, **kw):
    bad = []
    for quality in QUALITY_KEYS:
        for root in roots:
            chord = S.Chord(root, quality)
            segs = decode(tmp_path, one(chord, seconds, **kw))
            top = dominant(segs)
            if len(segs) != 1 or (top.root, top.quality) != (root, quality):
                bad.append(f"{chord.name} -> {[s.name for s in segs]}")
    return bad


# ---------- every root x every quality ----------

def test_all_12_qualities_on_all_12_roots_are_recovered_exactly(tmp_path):
    bad = failures(tmp_path, range(12))
    assert not bad, "; ".join(bad)


# ---------- other instruments: the overtone model must not be tuned to one timbre ----------

TIMBRES = {
    "eight_partials": tuple(1 / k for k in range(1, 9)),
    "piano_like": tuple(0.6 ** (k - 1) for k in range(1, 7)),
    "weak_fundamental": (0.08, 1.0, 0.7, 0.5, 0.4, 0.3),   # fundamental ~22 dB down, as on small speakers / thin pianos
    "missing_fundamental": (0.0, 1.0, 0.7, 0.5, 0.4, 0.3),   # every fundamental removed, bass included: the hard case
}
ALLOWED_MISSES = {"weak_fundamental": 2, "missing_fundamental": 3}   # 2-3 of 24 land on a neighbouring quality (F#->F#maj7, Caug->C); see README


@pytest.mark.parametrize("timbre", TIMBRES)
def test_other_timbres_including_weak_or_missing_fundamentals(tmp_path, monkeypatch, timbre):
    monkeypatch.setattr(S, "HARMONICS", TIMBRES[timbre])
    bad = failures(tmp_path, (0, 6), seconds=2.5)
    # >= 23 of 24 right on each ordinary timbre; synthetic chords are not real recordings
    assert len(bad) <= ALLOWED_MISSES.get(timbre, 1), "; ".join(bad)


# ---------- noise, detuning ----------

@pytest.mark.parametrize("snr_db", [20, 10])
def test_white_noise(tmp_path, snr_db):
    bad = []
    for quality in ("maj", "min", "7", "maj7", "min7", "sus4", "dim", "aug"):
        chord = S.Chord(PC["G"], quality)
        r = one(chord)
        r.signal = S.add_noise(r.signal, snr_db)
        top = dominant(decode(tmp_path, r))
        if (top.root, top.quality) != (chord.root, chord.quality):
            bad.append(f"{chord.name} -> {top.name}")
    assert len(bad) <= 1, "; ".join(bad)


@pytest.mark.parametrize("cents", [-35, 35])
def test_detuned_recordings(tmp_path, cents):
    bad = []
    for quality in ("maj", "min", "7", "min7", "sus2"):
        chord = S.Chord(PC["D"], quality)
        top = dominant(decode(tmp_path, one(chord, 4.0, cents=cents)))
        if (top.root, top.quality) != (chord.root, chord.quality):
            bad.append(f"{chord.name} -> {top.name}")
    assert not bad, "; ".join(bad)


# ---------- bass, inversions ----------

@pytest.mark.parametrize(
    "chord, expected_name, expected_inversion",
    [
        (S.Chord(PC["C"], "maj", bass=PC["E"]), "C/E", 1),
        (S.Chord(PC["C"], "maj", bass=PC["G"]), "C/G", 2),
        (S.Chord(PC["G"], "maj", bass=PC["B"]), "G/B", 1),
        (S.Chord(PC["A"], "min", bass=PC["C"]), "Am/C", 1),
        (S.Chord(PC["C"], "maj"), "C", 0),
    ],
    ids=lambda v: v if isinstance(v, str) else None,
)
def test_slash_chords_report_the_bass_note_and_inversion(tmp_path, chord, expected_name, expected_inversion):
    (seg,) = decode(tmp_path, one(chord))
    assert (seg.name, seg.inversion) == (expected_name, expected_inversion)
    assert seg.quality == chord.quality and seg.root == chord.root


# ---------- progressions: timing and ranking ----------

PROGRESSIONS = {
    "pop": [(0, "maj"), (7, "maj"), (9, "min"), (5, "maj")],
    "jazz": [(2, "min7"), (7, "7"), (0, "maj7"), (9, "m7b5")],
    "worship_sus": [(2, "sus4"), (2, "maj"), (11, "min"), (7, "sus2")],
    "colour": [(0, "mMaj7"), (0, "aug"), (4, "dim7"), (5, "dim")],
}


@pytest.mark.parametrize("name", PROGRESSIONS)
def test_progressions_are_recovered_in_order_with_boundaries_near_the_truth(tmp_path, name):
    spec = [(S.Chord(r, q), 4.0) for r, q in PROGRESSIONS[name]]
    rendered = S.render_progression(spec)
    segs = decode(tmp_path, rendered)
    assert [(s.root, s.quality) for s in segs] == PROGRESSIONS[name]
    assert np.mean([s.confidence for s in segs]) > 0.15
    for seg, event in zip(segs, rendered.events):
        assert seg.start_time == pytest.approx(event.start, abs=0.6)
        assert seg.end_time == pytest.approx(event.end, abs=0.6)
        assert 0.0 <= seg.confidence <= 1.0
        assert len(seg.alternatives) == 3
        assert (seg.alternatives[0].root, seg.alternatives[0].quality) != (seg.root, seg.quality)


def test_a_chord_with_no_bass_line_is_not_given_a_slash_bass(tmp_path):
    triad = sum(S.render_note(m, 3.0) for m in (60, 64, 67))  # nothing below 250 Hz
    (seg,) = decode(tmp_path, S.Rendered(triad, [], S.SR))
    assert (seg.name, seg.bass, seg.inversion) == ("C", None, None)


# ---------- worker pipeline ----------

def test_run_analysis_returns_the_worker_contract_with_every_stage_reported(tmp_path):
    rendered = S.render_progression([(S.Chord(0, "maj"), 3.0), (S.Chord(7, "7"), 3.0)])
    path = S.write_wav(tmp_path / "song.wav", rendered.signal, rendered.sr)
    seen = []
    result = run_analysis(path, {}, lambda stage, frac: seen.append((stage, frac)))
    assert list(dict.fromkeys(s for s, _ in seen)) == list(F.STAGES) + ["chord_decoding"]
    fractions = [f for _, f in seen]
    assert fractions == sorted(fractions) and fractions[-1] < 1.0
    assert [(c["chord_name"], c["chord_quality"]) for c in result["chords"]] == [("C", "maj"), ("G7", "7")]
    required = {"chord_name", "root_note", "chord_quality", "bass_note", "start_time", "end_time", "confidence", "inversion"}
    assert all(required <= set(c) and c["end_time"] > c["start_time"] and 0 <= c["confidence"] <= 1 for c in result["chords"])
    assert result["notes"] == [] and result["estimated_key"] is None  # not implemented yet: absent, never guessed


@compiles(JSONB, "sqlite")
def _jsonb_as_json(type_, compiler, **kw):
    return "JSON"


class _WavStorage:
    def __init__(self, path):
        self.path = path

    def exists(self, key):
        return True

    def local_path(self, key):
        return self.path


def test_the_real_worker_decodes_a_wav_in_a_child_process_and_stores_the_chords(tmp_path):
    rendered = S.render_progression(
        [(S.Chord(PC["A"], "min7"), 3.0), (S.Chord(PC["D"], "7"), 3.0), (S.Chord(PC["C"], "maj", bass=PC["E"]), 3.0)]
    )
    path = S.write_wav(tmp_path / "song.wav", rendered.signal, rendered.sr)
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with Session() as db:
        user = User(id=uuid.uuid4(), name="U", email="u@example.com", password_hash="!")
        db.add(user)
        db.flush()
        song = Song(id=uuid.uuid4(), user_id=user.id, original_filename="a.wav", storage_path="songs/a/original.wav",
                    duration=6.0, audio_format="wav", size_bytes=100)
        db.add(song)
        db.flush()
        analysis = Analysis(id=uuid.uuid4(), song_id=song.id, status="queued", analysis_version="test", params={})
        db.add(analysis)
        db.commit()
        analysis_id = analysis.id

    worker = Worker(Session, _WavStorage(path), WorkerConfig(timeout_seconds=300))  # default pipeline = run_analysis
    assert worker.run_once(threading.Event()) is True
    with Session() as db:
        a = db.get(Analysis, analysis_id)
        chords = db.scalars(select(DetectedChord).where(DetectedChord.analysis_id == analysis_id)
                            .order_by(DetectedChord.start_time)).all()
        assert a.status == "completed", a.error_message
    assert [c.chord_name for c in chords] == ["Am7", "D7", "C/E"]
    assert [c.chord_quality for c in chords] == ["min7", "7", "maj"] and all(c.source == "detected" for c in chords)
    assert [(c.root_note, c.bass_note, c.inversion) for c in chords] == [("A", None, 0), ("D", None, 0), ("C", "E", 1)]
    assert all(0.0 <= c.confidence <= 1.0 and c.end_time > c.start_time for c in chords)
    assert all(isinstance(c.uncertain, bool) and c.uncertain == (c.confidence < UNCERTAIN_BELOW) for c in chords)

