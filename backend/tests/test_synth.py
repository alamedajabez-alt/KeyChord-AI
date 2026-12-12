
"""The generator's own ground truth: if these are wrong, every chroma test built on it is meaningless."""
import json

import pytest

np = pytest.importorskip("numpy")
sf = pytest.importorskip("soundfile")

import synth as S  # noqa: E402

PC = {n: i for i, n in enumerate(S.NOTE_NAMES)}


def test_known_chords_have_the_right_pitch_classes():
    assert S.Chord(PC["C"], "maj").pitch_classes == {0, 4, 7}
    assert S.Chord(PC["A"], "min7").pitch_classes == {9, 0, 4, 7}
    assert S.Chord(PC["C"], "add9").pitch_classes == {0, 4, 7, 2}
    assert S.Chord(PC["B"], "dim7").pitch_classes == {11, 2, 5, 8}
    assert S.Chord(PC["F#"], "m7b5").pitch_classes == {6, 9, 0, 4}
    assert S.Chord(PC["G"], "sus4").pitch_classes == {7, 0, 2}
    assert S.Chord(PC["E"], "aug").pitch_classes == {4, 8, 0}


def test_slash_bass_is_part_of_what_sounds():
    assert S.Chord(0, "maj", bass=4).pitch_classes == {0, 4, 7}  # C/E: bass is a chord tone
    assert S.Chord(0, "maj", bass=2).pitch_classes == {0, 4, 7, 2}  # C/D: bass is not
    assert S.Chord(0, "maj", bass=4).bass_pc == 4 and S.Chord(0, "maj").bass_pc == 0


def test_names():
    assert S.Chord(0, "maj").name == "C"
    assert S.Chord(9, "min").name == "Am"
    assert S.Chord(6, "m7b5").name == "F#m7b5"
    assert S.Chord(0, "maj", bass=4).name == "C/E"


def test_quality_table_is_well_formed():
    assert len(S.QUALITIES) == 13  # the 12 decoder qualities + add9
    for q, (_, intervals) in S.QUALITIES.items():
        assert intervals[0] == 0 and list(intervals) == sorted(set(intervals)), q
    sets = {frozenset(i % 12 for i in iv) for _, iv in S.QUALITIES.values()}
    assert len(sets) == 13  # no two qualities are the same chord in disguise


@pytest.mark.parametrize("root", range(12))
def test_voicing_stays_in_range_and_keeps_its_pitch_classes(root):
    for q in S.QUALITIES:
        for inversion in range(3):
            c = S.Chord(root, q, inversion=inversion)
            notes = c.midi_notes()
            bass, upper = notes[0], notes[1:]
            assert 36 <= bass <= 47 and bass % 12 == c.bass_pc
            assert upper == sorted(upper) and 54 <= min(upper) and max(upper) <= 65 + 24
            assert {n % 12 for n in upper} | {c.bass_pc} == set(c.pitch_classes)
            assert [n + 12 for n in c.midi_notes()[1:]] == S.Chord(root, q, inversion=inversion).midi_notes(octave_shift=1)[1:]


def test_progression_events_are_contiguous_and_exact():
    spec = [(S.Chord(0, "maj"), 2.0), (S.Chord(7, "maj"), 1.5), (S.Chord(9, "min"), 3.0)]
    r = S.render_progression(spec)
    assert [e.chord.name for e in r.events] == ["C", "G", "Am"]
    assert r.events[0].start == 0 and r.events[-1].end == pytest.approx(r.duration)
    for a, b in zip(r.events, r.events[1:]):
        assert a.end == pytest.approx(b.start)
    assert r.duration == pytest.approx(6.5, abs=1e-3)
    assert np.isfinite(r.signal).all()


def test_rendering_is_deterministic():
    spec = [(S.Chord(3, "7"), 1.0)]
    assert np.array_equal(S.render_progression(spec).signal, S.render_progression(spec).signal)


def test_notes_start_and_end_without_clicks():
    n = S.render_note(60, 1.0)
    assert abs(n[0]) < 0.01 and abs(n[-1]) < 0.01


def test_add_noise_hits_the_requested_snr():
    clean = S.render_progression([(S.Chord(0, "maj"), 2.0)]).signal
    noisy = S.add_noise(clean, 15.0, seed=3)
    snr = 10 * np.log10(np.mean(clean**2) / np.mean((noisy - clean) ** 2))
    assert snr == pytest.approx(15.0, abs=0.3)
    assert np.array_equal(noisy, S.add_noise(clean, 15.0, seed=3))


def test_write_wav_peak_and_format(tmp_path):
    r = S.render_progression([(S.Chord(0, "maj"), 1.0)])
    path = S.write_wav(tmp_path / "c.wav", r.signal)
    data, sr = sf.read(path)
    assert sr == S.SR and data.ndim == 1 and abs(len(data) / sr - 1.0) < 1e-3
    assert np.abs(data).max() == pytest.approx(0.8, abs=0.01)


def test_write_all_produces_every_chord_and_a_truthful_manifest(tmp_path):
    manifest = S.write_all(tmp_path, seconds=0.5, progression_seconds=0.5)
    assert len(manifest["files"]) == 13 * 12 + len(S.PROGRESSIONS)
    assert json.loads((tmp_path / "manifest.json").read_text()) == manifest
    for item in manifest["files"]:
        assert (tmp_path / item["file"]).is_file()
    cs = next(i for i in manifest["files"] if i["file"] == "chords/Csm7.wav")
    assert cs["events"][0]["chord"] == "C#m7" and cs["events"][0]["pitch_classes"] == [1, 4, 8, 11]
    prog = next(i for i in manifest["files"] if i["file"].endswith("I-V-vi-IV_in_C.wav"))
    assert [e["chord"] for e in prog["events"]] == ["C", "G", "Am", "F"]
    assert prog["events"][1]["start"] == pytest.approx(0.5, abs=0.01)

