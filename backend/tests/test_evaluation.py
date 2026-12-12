
"""The mir_eval evaluation harness: labels, charts, scoring, synthetic end-to-end, real-song folder layout."""
import json

import pytest

np = pytest.importorskip("numpy")
mir_eval = pytest.importorskip("mir_eval")
pytest.importorskip("librosa")

import synth as S  # noqa: E402
from evaluation import harness as H  # noqa: E402
from evaluation import labels as L  # noqa: E402
from evaluation import songs as SONGS  # noqa: E402
from evaluation import synthetic as Y  # noqa: E402
import sys  # noqa: E402
from pathlib import Path  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import evaluate_chords as CLI  # noqa: E402


# ---------- labels ----------

def test_harte_labels_encode_to_exactly_the_chord_tones_of_the_synth_truth_table():
    """Independent check: mir_eval's own parser must read our label as the same pitch classes synth.py plays."""
    for quality, (_, intervals) in S.QUALITIES.items():
        for root in range(12):
            r, bitmap, _ = mir_eval.chord.encode(L.harte(root, quality), reduce_extended_chords=True)
            tones = {(root + i) % 12 for i in intervals}
            assert r == root
            assert {(root + k) % 12 for k, bit in enumerate(bitmap) if bit} == tones, (root, quality)


@pytest.mark.parametrize("root,quality,bass,expected", [
    (0, "maj", 4, "C:maj/3"), (0, "maj", 7, "C:maj/5"), (9, "min", 7, "A:min/b7"), (9, "min", 9, "A:min"),
    (0, "maj", None, "C:maj"), (11, "m7b5", None, "B:hdim7"), (3, "mMaj7", None, "D#:minmaj7"),
])
def test_harte_with_bass(root, quality, bass, expected):
    assert L.harte(root, quality, bass) == expected
    mir_eval.chord.validate_chord_label(expected)


def test_record_to_harte_reads_worker_records():
    rec = {"root_note": "G", "chord_quality": "maj", "bass_note": "B"}
    assert L.record_to_harte(rec) == "G:maj/3"
    assert L.record_to_harte({"root_note": "A#", "chord_quality": "7", "bass_note": None}) == "A#:7"


@pytest.mark.parametrize("symbol,expected", [
    ("C", "C:maj"), ("Am", "A:min"), ("F#m7b5", "F#:hdim7"), ("Bbsus4", "A#:sus4"), ("C/E", "C:maj/3"), ("Dsus", "D:sus4"),
    ("Em7", "E:min7"), ("Cmaj7", "C:maj7"), ("CM7", "C:maj7"), ("Gdim7", "G:dim7"), ("D+", "D:aug"), ("Dadd9", "D:maj(9)"),
    ("Am/G", "A:min/b7"), ("N.C.", "N"), ("Ebmaj7/Bb", "D#:maj7/5"),
])
def test_chart_symbols(symbol, expected):
    assert L.symbol_to_harte(symbol) == expected
    mir_eval.chord.validate_chord_label(expected)


@pytest.mark.parametrize("bad", ["H", "C13b9", "Cfoo", "", "c", "C/H", "7"])
def test_unsupported_chart_symbols_raise_instead_of_guessing(bad):
    with pytest.raises(ValueError):
        L.symbol_to_harte(bad)


def test_chart_to_lab_places_chords_on_the_beat_grid():
    iv, lab = L.chart_to_lab("# demo\n| C | G | Am . F . |\n| C . . G |", bpm=120, offset=1.0)
    assert lab == ["N", "C:maj", "G:maj", "A:min", "F:maj", "C:maj", "G:maj"]
    assert iv[0] == [0.0, 1.0] and iv[1] == [1.0, 3.0] and iv[3] == [5.0, 6.0]
    assert iv[-2] == [7.0, 8.5] and iv[-1] == [8.5, 9.0]
    assert all(a[1] == b[0] for a, b in zip(iv, iv[1:]))                       # contiguous
    iv2, lab2 = L.chart_to_lab("| C | C | G |", bpm=60)                        # same chord twice merges
    assert lab2 == ["C:maj", "G:maj"] and iv2 == [[0.0, 8.0], [8.0, 12.0]]


@pytest.mark.parametrize("chart,kw", [("", {}), ("| C D E |", {}), ("| . C |", {}), ("| C |", {"bpm": 0}), ("| C |", {"offset": -1})])
def test_bad_charts_raise(chart, kw):
    with pytest.raises(ValueError):
        L.chart_to_lab(chart, **{"bpm": 100, **kw})


def test_lab_round_trip_and_validation(tmp_path):
    iv, lab = [[0.0, 1.5], [1.5, 4.0]], ["C:maj", "A:min7/b7"]
    L.write_lab(tmp_path / "a.lab", iv, lab)
    got_iv, got_lab = L.read_lab(tmp_path / "a.lab")
    assert got_iv.tolist() == iv and got_lab == lab
    (tmp_path / "empty.lab").write_text("")
    (tmp_path / "bad.lab").write_text("0\t1\tC:nonsense\n")
    (tmp_path / "junk.lab").write_text("not a lab file\n")
    for name in ("empty", "bad", "junk"):
        with pytest.raises(ValueError):
            L.read_lab(tmp_path / f"{name}.lab")


# ---------- scoring ----------

REF_IV = np.array([[0, 4], [4, 8], [8, 12]], dtype=float)
REF = ["C:maj", "G:maj/3", "A:min"]


def test_a_perfect_estimate_scores_one_everywhere():
    r = H.evaluate_song("p", REF_IV, REF, H.Estimate(REF_IV.tolist(), list(REF)))
    assert all(v == pytest.approx(1.0) for v in r.scores.values())
    assert r.duration == 12.0 and r.confusions == []


def test_known_errors_give_known_scores():
    est = H.Estimate([[0, 4], [4, 8], [8, 12]], ["C:maj", "G:maj", "A:min7"])  # lost the inversion, added a 7th
    s = H.score(REF_IV, REF, est)
    assert s["root"] == pytest.approx(1.0) and s["majmin"] == pytest.approx(1.0)
    assert s["majmin_inv"] == pytest.approx(2 / 3)       # G/B -> G
    assert s["sevenths"] == pytest.approx(2 / 3)         # Am -> Am7
    assert s["seg"] == pytest.approx(1.0)
    assert H.score(REF_IV, REF, H.Estimate([[0, 6], [6, 12]], ["F:maj", "F:maj"]))["root"] == pytest.approx(0.0)


def test_segmentation_scores_see_over_and_under_segmentation():
    over = H.score(REF_IV, ["C:maj"] * 3, H.Estimate([[0, 1], [1, 2], [2, 12]] , ["C:maj"] * 3))
    under = H.score(REF_IV, REF, H.Estimate([[0, 12]], ["C:maj"]))
    assert under["underseg"] < 1.0 and over["overseg"] <= 1.0
    assert under["seg"] < 1.0


def test_an_empty_estimate_is_an_error():
    with pytest.raises(ValueError):
        H.score(REF_IV, REF, H.Estimate([], []))


def test_uncertain_report_separates_flagged_from_unflagged_time():
    est = H.Estimate([[0, 4], [4, 8], [8, 12]], ["C:maj", "G:maj/3", "F:maj"], [0.9, 0.8, 0.05], [False, False, True])
    r = H.evaluate_song("u", REF_IV, REF, est)
    u = r.uncertainty
    assert u["flagged_share"] == pytest.approx(1 / 3, abs=0.01)
    assert u["accuracy_unflagged"] == pytest.approx(1.0) and u["accuracy_flagged"] == pytest.approx(0.0)
    assert u["errors_caught"] == pytest.approx(1.0)
    assert r.confusions[0][:2] == ("A:min", "F:maj") and r.confusions[0][2] == pytest.approx(4.0, abs=0.1)


def test_chord_comparison_ignores_bass_but_not_chord_tones():
    assert H._same_chord("A:min/b7", "A:min") and H._same_chord("C:maj/3", "C:maj")
    assert not H._same_chord("A:min7", "A:min") and not H._same_chord("N", "C:maj") and H._same_chord("N", "N")


def test_aggregate_weights_songs_by_duration_and_format_report_runs():
    a = H.SongResult("long", 90.0, {m: 1.0 for m in H.ALL_METRICS})
    b = H.SongResult("short", 10.0, {m: 0.0 for m in H.ALL_METRICS})
    assert H.aggregate([a, b])["root"] == pytest.approx(0.9)
    with pytest.raises(ValueError):
        H.aggregate([])
    text = H.format_report([a, b], "T")
    assert "CORPUS" in text and "long" in text and "90.0" in text
    assert json.loads(json.dumps(H.to_json([a, b])))["corpus"]["root"] == pytest.approx(0.9)


# ---------- synthetic end to end through the real pipeline ----------

def test_synthetic_progressions_are_decoded_and_scored_through_the_real_pipeline(tmp_path):
    progs = {k: Y.PROGRESSIONS[k] for k in ("pop_I-V-vi-IV_C", "slash_walkdown_C", "jazz_ii-V-I_C")}
    results = Y.run_synthetic(tmp_path, progs, {"clean": {}, "noise_15dB": Y.CONDITIONS["noise_15dB"]})
    assert len(results) == 6
    corpus = H.aggregate(results)
    assert corpus["root"] > 0.93 and corpus["majmin"] > 0.93 and corpus["sevenths"] > 0.93
    assert corpus["majmin_inv"] > 0.93            # slash chords / bass changes are detected, not only chord roots
    assert corpus["seg"] > 0.9
    slash = next(r for r in results if r.name.startswith("slash_walkdown_C__clean"))
    assert slash.scores["majmin_inv"] > 0.93 and slash.scores["majmin_inv"] > slash.scores["majmin"] - 0.05
    assert corpus["uncertainty"]["flagged_share"] is not None
    assert (tmp_path / "pop_I-V-vi-IV_C__clean.wav").exists()


def test_every_synthetic_reference_label_is_valid_and_contiguous(tmp_path):
    songs = Y.render(tmp_path, None, {"clean": {}})
    assert len(songs) == len(Y.PROGRESSIONS)
    for s in songs:
        for lab in s.labels:
            mir_eval.chord.validate_chord_label(lab)
        assert s.intervals[0][0] == 0 and all(a[1] == pytest.approx(b[0]) for a, b in zip(s.intervals, s.intervals[1:]))


def test_render_restores_the_synth_timbre(tmp_path):
    before = S.HARMONICS
    Y.render(tmp_path, {"p": Y.PROGRESSIONS["pop_I-V-vi-IV_C"][:2]}, {"piano": Y.CONDITIONS["piano_like"]})
    assert S.HARMONICS == before


# ---------- real-song folders and the CLI ----------

def test_song_folder_pairs_audio_with_lab_and_reports_missing_references(tmp_path):
    song = Y.render(tmp_path, {"mini": Y.PROGRESSIONS["pop_I-V-vi-IV_C"][:4]}, {"clean": {}})[0]
    folder = tmp_path / "set"
    folder.mkdir()
    (folder / "mini.wav").write_bytes(Path(song.path).read_bytes())
    with pytest.raises(ValueError, match="mini.wav"):
        SONGS.find_pairs(folder)
    L.write_lab(folder / "mini.lab", song.intervals, song.labels)
    assert [p[0] for p in SONGS.find_pairs(folder)] == ["mini"]
    results = SONGS.run_songs(folder, write_estimates=tmp_path / "est")
    assert results[0].name == "mini" and results[0].scores["majmin"] > 0.9
    assert (tmp_path / "est" / "mini.lab").is_file()
    with pytest.raises(ValueError):
        SONGS.find_pairs(tmp_path / "does-not-exist")
    (tmp_path / "empty").mkdir()
    with pytest.raises(ValueError):
        SONGS.find_pairs(tmp_path / "empty")


def test_cli_chart_to_lab_and_error_exit_codes(tmp_path, capsys):
    chart = tmp_path / "c.txt"
    chart.write_text("| C | G |\n")
    assert CLI.main(["chart-to-lab", str(chart), "--bpm", "120", "-o", str(tmp_path / "c.lab")]) == 0
    assert L.read_lab(tmp_path / "c.lab")[1] == ["C:maj", "G:maj"]
    assert CLI.main(["songs", str(tmp_path / "nope")]) == 2
    assert "error" in capsys.readouterr().err
    assert CLI.main(["synthetic", "--conditions", "bogus"]) == 2
    chart.write_text("| C D E |\n")
    assert CLI.main(["chart-to-lab", str(chart), "--bpm", "120", "-o", str(tmp_path / "x.lab")]) == 2

