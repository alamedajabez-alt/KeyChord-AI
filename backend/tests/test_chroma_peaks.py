
"""Chroma peaks must land on the notes that were actually played. Ground truth comes from tests/synth.py.

Needs requirements-audio.txt. A chord "passes" when every pitch class in it scores higher than every
pitch class that is not, i.e. the top-N chroma bins are exactly the chord's notes.
"""
import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("librosa")
pytest.importorskip("soundfile")

import synth as S  # noqa: E402
from app.audio import features as F  # noqa: E402

PC = {n: i for i, n in enumerate(S.NOTE_NAMES)}


def analyse(tmp_path, rendered, name="x.wav"):
    return F.extract_features(S.write_wav(tmp_path / name, rendered.signal, rendered.sr))


def margin(profile, expected):
    """Lowest score among the expected pitch classes minus the highest among the others. > 0 means separated."""
    others = [i for i in range(12) if i not in expected]
    return float(min(profile[list(expected)]) - max(profile[others]))


def one(chord, seconds=2.0, **kw):
    return S.render_progression([(chord, seconds)], **kw)


# ---------- every root x every quality ----------

def test_chroma_peaks_land_on_the_chord_tones_for_all_144_chords(tmp_path):
    failures = []
    for quality in S.QUALITIES:
        for root in range(12):
            chord = S.Chord(root, quality)
            m = margin(analyse(tmp_path, one(chord)).chroma.mean(axis=0), chord.pitch_classes)
            if m <= 0:
                failures.append(f"{chord.name} (margin {m:.3f})")
    assert not failures, "chroma peaks are on the wrong notes for: " + ", ".join(failures)


# ---------- bass, inversions, voicings ----------

@pytest.mark.parametrize(
    "chord",
    [
        S.Chord(PC["C"], "maj", bass=PC["E"]),
        S.Chord(PC["C"], "maj", bass=PC["G"]),
        S.Chord(PC["G"], "maj", bass=PC["B"]),
        S.Chord(PC["A"], "min", bass=PC["C"]),
        S.Chord(PC["D"], "maj", bass=PC["F#"]),
        S.Chord(PC["C"], "maj", bass=PC["D"]),  # bass is NOT a chord tone: C/D
        S.Chord(PC["F"], "maj7", bass=PC["A"]),
    ],
    ids=lambda c: c.name,
)
def test_slash_chords_bass_chroma_finds_the_bass_and_chroma_still_has_every_sounded_note(tmp_path, chord):
    f = analyse(tmp_path, one(chord, 3.0))
    assert int(np.argmax(f.bass_chroma.mean(axis=0))) == chord.bass_pc
    assert margin(f.chroma.mean(axis=0), chord.pitch_classes) > 0


@pytest.mark.parametrize("inversion", [0, 1, 2])
@pytest.mark.parametrize("octave_shift", [-1, 0, 1])
def test_voicing_does_not_move_the_peaks(tmp_path, inversion, octave_shift):
    chord = S.Chord(PC["E"], "min7", inversion=inversion)
    f = analyse(tmp_path, one(chord, octave_shift=octave_shift))
    assert margin(f.chroma.mean(axis=0), chord.pitch_classes) > 0


# ---------- detuned and noisy recordings ----------

@pytest.mark.parametrize("cents", [-40, -20, 20, 40])
@pytest.mark.parametrize("chord", [S.Chord(PC["C"], "maj"), S.Chord(PC["A"], "min")], ids=lambda c: c.name)
def test_detuned_recordings_are_compensated(tmp_path, chord, cents):
    f = analyse(tmp_path, one(chord, 4.0, cents=cents))
    assert f.tuning_cents == pytest.approx(cents, abs=8)
    assert margin(f.chroma.mean(axis=0), chord.pitch_classes) > 0


@pytest.mark.parametrize("snr_db", [20, 10])
@pytest.mark.parametrize("chord", [S.Chord(0, "maj"), S.Chord(PC["F#"], "min7"), S.Chord(PC["G"], "7")], ids=lambda c: c.name)
def test_peaks_survive_white_noise(tmp_path, chord, snr_db):
    clean = one(chord, 4.0)
    noisy = S.Rendered(S.add_noise(clean.signal, snr_db), clean.events, clean.sr)
    f = analyse(tmp_path, noisy)
    assert margin(f.chroma.mean(axis=0), chord.pitch_classes) > 0


# ---------- a progression: peaks must be right at the right TIME ----------

EDGE_MARGIN = 0.8  # seconds either side of a chord change: the CQT's low bins are ~0.5 s long, so they smear there


@pytest.mark.parametrize("name", list(S.PROGRESSIONS))
def test_progression_segments_match_the_chord_playing_at_that_time(tmp_path, name):
    spec = [(S.Chord(root, q), 4.0) for root, q in S.PROGRESSIONS[name]]
    rendered = S.render_progression(spec)
    f = analyse(tmp_path, rendered)
    starts, ends = f.boundary_times[:-1], f.boundary_times[1:]
    for event in rendered.events:
        inside = (starts >= event.start + EDGE_MARGIN) & (ends <= event.end - EDGE_MARGIN)
        assert inside.sum() >= 2, f"{event.chord.name}: too few segments to judge ({f.beat_source})"
        for row in f.chroma[inside]:
            assert margin(row, event.chord.pitch_classes) > 0, (
                f"{name}: wrong notes during {event.chord.name} ({event.start:.1f}-{event.end:.1f}s)"
            )


def classify(chroma_rows, chords):
    """Which of `chords` each row looks most like (cosine against the chord's pitch-class indicator).
    A deliberately crude, test-local stand-in for a decoder: just enough to locate chord changes in time."""
    templates = np.zeros((len(chords), 12))
    for i, c in enumerate(chords):
        templates[i, list(c.pitch_classes)] = 1 / np.sqrt(len(c.pitch_classes))
    return np.argmax(chroma_rows @ templates.T, axis=1)


@pytest.mark.parametrize("name", list(S.PROGRESSIONS))
@pytest.mark.parametrize("seconds", [4.0, 2.0])
def test_chord_changes_are_located_in_time(tmp_path, name, seconds):
    chords = [S.Chord(root, q) for root, q in S.PROGRESSIONS[name]]
    rendered = S.render_progression([(c, seconds) for c in chords])
    f = analyse(tmp_path, rendered)
    labels = classify(f.chroma, chords)
    starts = f.boundary_times[:-1]
    grid = 0.5  # segment length: the resolution this can be judged at
    for i, event in enumerate(rendered.events[1:], start=1):
        candidates = [k for k in range(len(labels)) if labels[k] == i and starts[k] >= event.start - 1.5]
        assert candidates, f"{name}: chord {event.chord.name} never detected"
        error = starts[candidates[0]] - event.start
        assert abs(error) <= grid, f"{name}: {event.chord.name} detected {error:+.2f}s from the true change"

