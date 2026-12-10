
"""Chord definitions, harmonic model, template bank, matching and decoding -- numpy only, no audio files.

The interval table below is written out by hand from music theory and shares no code with
app.audio.chords.definitions, so comparing the two checks real agreement.
"""
import dataclasses
import math

import pytest

np = pytest.importorskip("numpy")

from app.audio.chords import (  # noqa: E402
    DEFAULT_MODEL, NOTE_NAMES, QUALITIES, UNCERTAIN_BELOW, HarmonicModel, NoChordsError, StabilityPrior, TemplateBank, chord_name, chord_template,
    decode_chords, get_bank, rank_chords,
)
from app.audio.chords import harmonics as H  # noqa: E402
from app.audio.chords import matching as M  # noqa: E402
from app.audio.chords import viterbi  # noqa: E402
from app.audio.features import Features  # noqa: E402

THEORY = {  # quality -> (symbol suffix, semitones above the root)
    "maj": ("", (0, 4, 7)),
    "min": ("m", (0, 3, 7)),
    "dim": ("dim", (0, 3, 6)),
    "aug": ("aug", (0, 4, 8)),
    "sus2": ("sus2", (0, 2, 7)),
    "sus4": ("sus4", (0, 5, 7)),
    "7": ("7", (0, 4, 7, 10)),
    "maj7": ("maj7", (0, 4, 7, 11)),
    "min7": ("m7", (0, 3, 7, 10)),
    "dim7": ("dim7", (0, 3, 6, 9)),
    "m7b5": ("m7b5", (0, 3, 6, 10)),
    "mMaj7": ("mMaj7", (0, 3, 7, 11)),
}
PC = {n: i for i, n in enumerate(NOTE_NAMES)}


# ---------- definitions ----------

def test_exactly_the_twelve_required_qualities_with_the_right_intervals():
    assert list(QUALITIES) == list(THEORY)
    for key, (suffix, intervals) in THEORY.items():
        assert QUALITIES[key].intervals == intervals, key
        assert QUALITIES[key].suffix == suffix, key
    assert len({q.intervals for q in QUALITIES.values()}) == 12


def test_chord_names_and_root_parsing():
    assert chord_name("C#", "min7") == "C#m7"
    assert chord_name(PC["A"], "mMaj7", bass="C") == "AmMaj7/C"
    assert chord_name("Db", "maj") == "C#"  # flats are accepted
    assert chord_name(0, "dim7") == "Cdim7"


@pytest.mark.parametrize("bad", [12, -1, "H", "", None, 1.5, True])
def test_bad_roots_are_rejected(bad):
    with pytest.raises(ValueError):
        chord_name(bad, "maj")


def test_unknown_quality_is_rejected_with_the_valid_choices():
    with pytest.raises(ValueError, match="maj7"):
        chord_template(0, "add9")


# ---------- harmonic model ----------

def test_partials_follow_the_harmonic_series():
    parts = {p.number: p for p in HarmonicModel(n_partials=8).partials()}
    assert parts[1].semitones == 0 and parts[2].semitones == pytest.approx(12)
    assert parts[2].nearest == 12 and parts[4].nearest == 24 and parts[8].nearest == 36   # octaves: same pitch class
    assert parts[3].nearest == 19 and parts[3].cents_off == pytest.approx(1.96, abs=0.01)  # a fifth, 2 cents sharp
    assert parts[5].nearest == 28 and parts[5].cents_off == pytest.approx(-13.69, abs=0.01)  # major third, 14 flat
    assert parts[7].cents_off == pytest.approx(-31.17, abs=0.01)  # the out-of-tune 7th partial
    for p in parts.values():
        assert p.semitones == pytest.approx(12 * math.log2(p.number))


def test_weights_fall_with_partial_number_and_out_of_tune_partials_count_for_less():
    m = HarmonicModel(n_partials=8, rolloff=1.0)
    w = {p.number: p.weight for p in m.partials()}
    assert w[1] == 1.0
    in_tune = [1, 2, 3, 4, 6, 8]       # 5 and 7 are 14 and 31 cents from a semitone and are discounted for it
    assert all(w[a] > w[b] for a, b in zip(in_tune, in_tune[1:]))
    assert w[5] < 5 ** -1.0 and w[7] < 0.7 * 7 ** -1.0 and w[7] < w[8]
    assert w[3] == pytest.approx(1 / 3, rel=0.01)  # 2 cents off: practically untouched


def test_a_single_note_leaks_into_its_fifth_and_major_third_but_never_the_minor_third():
    prof = H.chroma_profile((0,), HarmonicModel(bass_gain=0))
    assert int(np.argmax(prof)) == 0
    assert prof[7] > 0.1 and prof[4] > 0.05   # partials 3 and 5
    assert prof[3] == 0 and prof[1] == 0
    assert np.linalg.norm(prof) == pytest.approx(1.0)


def test_overlapping_partials_of_different_chord_tones_add():
    m = HarmonicModel(n_partials=3, rolloff=1.0, bass_gain=0)
    w = {p.number: p.weight for p in m.partials()}
    amp = H.semitone_amplitudes((0, 7), m)
    # root's 3rd partial (+19) and the fifth's 2nd partial (7 + 12 = +19) are the same pitch
    assert amp[H.BASS_SHIFT + 19] == pytest.approx(w[3] + w[2])
    assert amp[H.BASS_SHIFT + 7] == pytest.approx(w[1])  # the fifth's fundamental alone


def test_missing_fundamental_still_leaves_its_pitch_class_in_the_template():
    gone = HarmonicModel(fundamental_gain=0.0, bass_gain=0.0)
    prof = H.chroma_profile((0, 4, 7), gone)
    assert prof[0] > 0.3 and prof[4] > 0.3 and prof[7] > 0.3   # octave partials 2, 4 carry the pitch classes
    full = H.chroma_profile((0, 4, 7), HarmonicModel(bass_gain=0.0))
    assert float(prof @ full) > 0.95                            # and the template barely changes shape


def test_a_triad_template_is_never_confused_with_the_same_chord_without_overtones():
    flat = HarmonicModel(n_partials=1, bass_gain=0.0)  # fundamentals only: the old 0/1-mask idea
    plain = H.chroma_profile((0, 4, 7), flat)
    rich = H.chroma_profile((0, 4, 7), HarmonicModel(bass_gain=0.0))
    assert plain[2] == 0 and rich[2] > 0.05   # the 9th that overtones of G create (G's 3rd partial is D)
    assert rich[11] > 0.05 and plain[11] == 0  # and the 7th that E's third partial creates (B)


def test_expected_spectrum_has_lobes_exactly_on_the_partials():
    m = DEFAULT_MODEL
    f0 = 440.0 * 2 ** ((60 - 69) / 12)
    on = [hz for hz, _ in H.partial_frequencies(f0, m)]
    freqs = np.array(on + [f * 2 ** (1 / 8) for f in on])  # a quarter-tone above each partial
    spec = H.expected_spectrum(freqs, 60, (0,), m)
    assert (spec[: len(on)] > 3 * spec[len(on):]).all()
    assert H.expected_spectrum(np.array([0.0, -5.0]), 60, (0, 4, 7)).tolist() == [0.0, 0.0]  # no log of <= 0 Hz


def test_expected_spectrum_matches_a_real_fft_of_a_chord():
    sr, seconds = 22_050, 1.0
    t = np.arange(int(sr * seconds)) / sr
    wave = np.zeros_like(t)
    for midi in (60, 64, 67):
        f0 = 440.0 * 2 ** ((midi - 69) / 12)
        wave += sum(h ** -1.5 * np.sin(2 * np.pi * h * f0 * t) for h in range(1, 7))
    mag = np.abs(np.fft.rfft(wave * np.hanning(len(wave))))
    freqs = np.fft.rfftfreq(len(wave), 1 / sr)
    band = (freqs > 200) & (freqs < 1000)
    # lobe width ~ the 1 s FFT's own resolution (a few cents), otherwise the comparison measures the width, not the model
    expected = H.expected_spectrum(freqs[band], 60, (0, 4, 7), HarmonicModel(rolloff=1.5, bass_gain=0.0), width_cents=4)
    assert float(np.corrcoef(mag[band], expected)[0, 1]) > 0.85


@pytest.mark.parametrize(
    "kwargs",
    [{"n_partials": 0}, {"n_partials": 40}, {"rolloff": -1}, {"fundamental_gain": -1}, {"tolerance_cents": 0},
     {"gamma": 0}, {"bass_gain": -0.1}, {"n_partials": 1, "fundamental_gain": 0.0}],
)
def test_invalid_harmonic_models_are_rejected(kwargs):
    with pytest.raises(ValueError):
        HarmonicModel(**kwargs)


# ---------- template bank ----------

def test_bank_covers_every_root_and_quality_once():
    bank = get_bank()
    assert bank.matrix.shape == (144, 12) and len(bank) == 144
    assert set(bank.labels) == {(r, q) for r in range(12) for q in THEORY}
    assert len({bank.name(i) for i in range(144)}) == 144           # every chord has its own name
    assert len({row.tobytes() for row in np.round(bank.matrix, 9)}) == 144  # and its own template


def test_templates_are_normalised_nonnegative_and_rotations_of_the_c_template():
    bank = get_bank()
    assert np.allclose(np.linalg.norm(bank.matrix, axis=1), 1.0)
    assert (bank.matrix >= 0).all()
    for quality in THEORY:
        for root in range(12):
            assert np.allclose(chord_template(root, quality), np.roll(chord_template(0, quality), root))


def test_every_template_puts_its_chord_tones_above_its_overtone_ghosts():
    bank = get_bank()
    for i, (root, quality) in enumerate(bank.labels):
        tones = [(root + x) % 12 for x in THEORY[quality][1]]
        others = [p for p in range(12) if p not in tones]
        assert bank.matrix[i][tones].min() > bank.matrix[i][others].max(), bank.name(i)


def test_template_peaks_match_the_theory_table_for_all_144_chords():
    for quality, (_, intervals) in THEORY.items():
        for root in range(12):
            t = chord_template(root, quality)
            top = set(np.argsort(-t)[: len(intervals)].tolist())
            assert top == {(root + i) % 12 for i in intervals}, chord_name(root, quality)


def test_overtones_make_related_chords_similar_but_not_identical():
    bank = get_bank()
    sim = lambda a, b: float(bank.similarity[bank.index(*a), bank.index(*b)])  # noqa: E731
    assert 0.9 < sim((0, "maj"), (0, "maj7")) < 1.0
    assert sim((0, "maj"), (0, "maj7")) > sim((0, "maj"), (4, "min")) > sim((0, "maj"), (6, "maj"))
    assert np.allclose(np.diag(bank.similarity), 1.0)


def test_bank_is_cached_per_model_read_only_and_follows_the_model():
    assert get_bank() is get_bank()
    other = get_bank(HarmonicModel(n_partials=3))
    assert other is not get_bank() and not np.allclose(other.matrix, get_bank().matrix)
    with pytest.raises(ValueError):
        get_bank().matrix[0, 0] = 5
    assert np.array_equal(TemplateBank().matrix, get_bank().matrix)  # deterministic


def test_template_returns_a_copy():
    t = chord_template("C", "maj")
    t[:] = 0
    assert chord_template("C", "maj").any()


# ---------- matching ----------

def test_every_exact_template_ranks_itself_or_an_identical_pitch_class_set_first():
    bank = get_bank()
    for i, (root, quality) in enumerate(bank.labels):
        best = rank_chords(bank.matrix[i], top_k=1)[0]
        assert best.similarity == pytest.approx(1.0, abs=0.02), bank.name(i)
        assert (best.root, best.quality) == (root, quality), bank.name(i)


def test_ranking_is_sorted_and_returns_alternatives():
    ranked = rank_chords(chord_template("A", "min7"), top_k=5)
    assert len(ranked) == 5 and ranked[0].name == "Am7"
    assert [c.score for c in ranked] == sorted((c.score for c in ranked), reverse=True)
    assert "Am" in {c.name for c in ranked}  # the plain triad is the natural alternative
    assert len(rank_chords(chord_template("A", "min7"), top_k=0)) == 1


def test_bass_evidence_breaks_ties_between_chords_with_the_same_notes():
    # A7-ish stack vs. its inversion-equivalent: dim7 has four equivalent roots; bass says which one
    chroma = np.zeros(12)
    chroma[[0, 3, 6, 9]] = 1.0
    for bass_pc in (0, 3, 6, 9):
        bass = np.zeros(12)
        bass[bass_pc] = 1.0
        best = rank_chords(chroma, bass, [1.0], top_k=1)[0]
        assert (best.root, best.quality) == (bass_pc, "dim7")


def test_similarity_matrix_handles_silence_and_rejects_bad_input():
    assert (M.similarity_matrix(np.zeros((2, 12))) == 0).all()
    with pytest.raises(ValueError):
        M.similarity_matrix(np.ones((3, 11)))
    with pytest.raises(ValueError):
        M.similarity_matrix(np.full((1, 12), np.nan))


def test_confidence_is_judged_against_how_separable_the_two_chords_are():
    bank = get_bank()
    c, c7, f_sharp = bank.index(0, "maj"), bank.index(0, "maj7"), bank.index(6, "maj")
    exact = M.confidence(c, c7, 1.0, float(bank.similarity[c, c7]), bank)
    assert exact == pytest.approx(1.0)                       # audio that IS the template: fully confident
    # the same small raw margin is convincing between look-alikes but worthless between unrelated chords
    near = M.confidence(c, c7, 0.95, 0.94, bank)
    far = M.confidence(c, f_sharp, 0.95, 0.94, bank)
    assert near > far
    assert M.confidence(c, c7, 0.9, 0.9, bank) == 0.0        # dead heat
    assert M.confidence(c, c7, 0.5, 0.2, bank) == 0.0        # worse than the flat-chroma floor: no fit
    assert 0.0 <= near <= 1.0


# ---------- viterbi + decoding on hand-built features ----------

def test_viterbi_removes_blips_but_follows_real_changes():
    s = np.zeros((8, 3))
    s[:, 0] = 1.0
    s[3, 1] = 1.05            # one noisy frame slightly favouring state 1
    s[5:, 1] = 1.2            # a real change
    s[5:, 0] = 0.9
    assert viterbi(s, 0.12).tolist() == [0, 0, 0, 0, 0, 1, 1, 1]
    assert viterbi(s, 0.0)[3] == 1                         # no smoothing -> the blip survives
    assert viterbi(np.array([[0.1, 0.9]]), 0.1).tolist() == [1]  # single frame


def _features(rows, seconds_each=1.0, bass_pcs=None, energy=None):
    n = len(rows)
    chroma = np.array(rows, dtype=float)
    chroma /= np.linalg.norm(chroma, axis=1, keepdims=True)
    bass = np.zeros((n, 12))
    for i in range(n):
        bass[i, bass_pcs[i] if bass_pcs else 0] = 1.0
    return Features(
        duration_seconds=n * seconds_each, tuning_cents=0.0, tempo=None, beat_source="fixed_grid",
        boundary_times=np.arange(n + 1) * seconds_each, chroma=chroma, bass_chroma=bass,
        energy=np.ones(n) if energy is None else np.asarray(energy, dtype=float), bass_energy=np.ones(n),
    )


def test_decode_chords_merges_frames_and_reports_times_confidence_and_alternatives():
    seq = [(0, "maj")] * 2 + [(7, "maj")] * 2 + [(9, "min")] * 3 + [(5, "maj")] * 2
    f = _features([chord_template(r, q) for r, q in seq], bass_pcs=[r for r, _ in seq])
    segs = decode_chords(f)
    assert [s.name for s in segs] == ["C", "G", "Am", "F"]
    assert [(s.start_time, s.end_time) for s in segs] == [(0.0, 2.0), (2.0, 4.0), (4.0, 7.0), (7.0, 9.0)]
    assert all(0.0 <= s.confidence <= 1.0 and s.confidence > 0.3 for s in segs)
    assert all(len(s.alternatives) == 3 and s.alternatives[0].name != s.name for s in segs)
    rec = segs[2].to_record()
    assert rec["chord_name"] == "Am" and rec["root_note"] == "A" and rec["chord_quality"] == "min"
    assert rec["bass_note"] is None and rec["inversion"] == 0 and "alternatives" not in rec


def test_decode_chords_reports_slash_bass_and_inversion():
    f = _features([chord_template(0, "maj")] * 3, bass_pcs=[4, 4, 4])
    (seg,) = decode_chords(f)
    assert (seg.root, seg.quality, seg.bass, seg.inversion, seg.name) == (0, "maj", 4, 1, "C/E")
    f = _features([chord_template(0, "maj")] * 3, bass_pcs=[2, 2, 2])  # D in the bass of C: not a chord tone
    (seg,) = decode_chords(f)
    assert seg.name == "C/D" and seg.inversion is None


def test_decoder_uses_the_stability_prior_to_drop_a_one_beat_blip():
    c, f_maj = chord_template(0, "maj"), chord_template(5, "maj")
    blip = 0.2 * c + 0.8 * f_maj           # one beat that leans towards F, in the middle of a held C
    f = _features([c] * 3 + [blip] + [c] * 4, bass_pcs=[0] * 8)
    assert [s.name for s in decode_chords(f, prior=StabilityPrior((0.12,)))] == ["C", "F/C", "C"]  # flat penalty: blip
    assert [(s.name, s.start_time, s.end_time) for s in decode_chords(f)] == [("C", 0.0, 8.0)]       # default prior: held


def test_silence_separates_chords_and_is_never_decoded_as_one():
    rows = [chord_template(0, "maj")] * 2 + [np.ones(12)] * 2 + [chord_template(7, "maj")] * 2
    f = _features(rows, energy=[1, 1, 0, 0, 1, 1], bass_pcs=[0, 0, 0, 0, 7, 7])
    segs = decode_chords(f)
    assert [(s.name, s.start_time, s.end_time) for s in segs] == [("C", 0.0, 2.0), ("G", 4.0, 6.0)]


def test_all_silent_input_raises_instead_of_inventing_chords():
    f = _features([np.ones(12)] * 3, energy=[0, 0, 0])
    with pytest.raises(NoChordsError):
        decode_chords(f)


def test_features_dataclass_is_what_the_decoder_consumes():
    names = {fld.name for fld in dataclasses.fields(Features)}
    assert {"chroma", "bass_chroma", "energy", "bass_energy", "boundary_times"} <= names


# ---------- uncertain flag, bass changes ----------

def test_uncertain_flag_follows_confidence_and_is_in_the_record():
    exact = decode_chords(_features([chord_template(0, "maj")] * 3, bass_pcs=[0] * 3))[0]
    assert exact.confidence >= UNCERTAIN_BELOW and not exact.uncertain and exact.to_record()["uncertain"] is False
    shapeless = decode_chords(_features([np.ones(12)] * 3, bass_pcs=[0] * 3))[0]   # no chord evidence at all
    assert shapeless.confidence < UNCERTAIN_BELOW and shapeless.uncertain and shapeless.to_record()["uncertain"] is True
    assert 0.0 < UNCERTAIN_BELOW < 1.0


def test_a_lasting_bass_change_inside_one_chord_splits_it_but_a_walking_bass_does_not():
    am = chord_template(9, "min")
    held = decode_chords(_features([am] * 6, bass_pcs=[9, 9, 9, 7, 7, 7]))      # 1 s frames: A bass for 3 s, then G for 3 s
    assert [(s.name, s.start_time, s.end_time) for s in held] == [("Am", 0.0, 3.0), ("Am/G", 3.0, 6.0)]
    assert [s.inversion for s in held] == [0, None]                              # G is not a tone of Am: bass known, inversion not
    walking = decode_chords(_features([am] * 6, seconds_each=0.4, bass_pcs=[9, 0, 4, 9, 0, 4]))  # notes shorter than 1 s
    assert [s.name for s in walking] == ["Am"]
    steady = decode_chords(_features([chord_template(0, "maj")] * 4, bass_pcs=[4, 4, 4, 4]))
    assert [(s.name, s.bass, s.inversion) for s in steady] == [("C/E", 4, 1)]

