"""Feature extraction on synthesised audio, where the right answer is known. Needs requirements-audio.txt."""
import shutil
import subprocess

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("librosa")
sf = pytest.importorskip("soundfile")

from app.audio import features as F  # noqa: E402
from app.worker.pipeline import run_analysis  # noqa: E402

RATE = 22_050
C, E, G, FS, A = 0, 4, 7, 5, 9  # pitch classes


def hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def note(midi: float, seconds: float, cents: float = 0.0, rate: int = RATE):
    """A note with 4 decaying harmonics, so it looks a little like an instrument."""
    t = np.arange(int(seconds * rate)) / rate
    f = hz(midi + cents / 100)
    return sum(0.3 / k * np.sin(2 * np.pi * f * k * t) for k in range(1, 5))


def chord(midis, seconds, cents=0.0, rate=RATE):
    return sum(note(m, seconds, cents, rate) for m in midis)


def strum(bpm, seconds, midis=(48, 60, 64, 67)):
    out = np.zeros(int(RATE * seconds))
    period = 60 / bpm
    for i in range(int(seconds / period)):
        start = int(i * period * RATE)
        for m in midis:
            n = note(m, period * 1.5)
            n = n * np.exp(-3 * np.arange(len(n)) / RATE)
            end = min(len(out), start + len(n))
            out[start:end] += n[: end - start]
    return out


def write(tmp_path, signal, name="a.wav", rate=RATE):
    path = tmp_path / name
    sf.write(path, signal / max(np.abs(signal).max(), 1e-9) * 0.8, rate)
    return str(path)


def mean_top3(rows):
    return set(np.argsort(rows.mean(axis=0))[-3:].tolist())


# ---------- decode / normalise ----------

def test_decode_resamples_downmixes_and_peak_normalises(tmp_path):
    quiet = 0.1 * chord((60,), 2, rate=44_100)
    path = tmp_path / "stereo.wav"
    sf.write(path, np.stack([quiet, quiet], axis=1), 44_100)
    y = F.decode_normalize(str(path))
    assert y.dtype == np.float32 and y.ndim == 1
    assert abs(len(y) - 2 * F.SR) < 50
    assert np.isclose(np.abs(y).max(), 1.0)


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")
def test_decode_m4a_falls_back_to_ffmpeg(tmp_path):
    wav = write(tmp_path, chord((60, 64, 67), 2))
    m4a = str(tmp_path / "a.m4a")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, m4a], check=True)
    y = F.decode_normalize(m4a)
    assert abs(len(y) - 2 * F.SR) < F.SR * 0.1 and np.isclose(np.abs(y).max(), 1.0)


def test_decode_rejects_silence_short_and_garbage(tmp_path):
    silent = tmp_path / "silent.wav"
    sf.write(silent, np.full(RATE * 2, 1e-7), RATE)  # not via write(): that would peak-normalise the silence
    with pytest.raises(F.PipelineInputError):
        F.decode_normalize(str(silent))
    with pytest.raises(F.PipelineInputError):
        F.decode_normalize(write(tmp_path, chord((60,), 0.2), "short.wav"))
    junk = tmp_path / "junk.wav"
    junk.write_bytes(np.random.default_rng(0).bytes(5000))
    with pytest.raises(F.PipelineInputError):
        F.decode_normalize(str(junk))


# ---------- chroma / tuning / bass ----------

def test_c_major_triad_gives_c_e_g(tmp_path):
    f = F.extract_features(write(tmp_path, chord((60, 64, 67), 6)))
    assert mean_top3(f.chroma) == {C, E, G}
    assert abs(f.tuning_cents) < 10


def test_detuned_recording_is_compensated(tmp_path):
    f = F.extract_features(write(tmp_path, chord((60, 64, 67), 6, cents=30)))
    assert abs(f.tuning_cents - 30) < 10
    assert mean_top3(f.chroma) == {C, E, G}


def test_bass_chroma_finds_the_bass_note_of_a_slash_chord(tmp_path):
    signal = chord((60, 64, 67), 6) + 2 * note(43, 6)  # C major over G2
    f = F.extract_features(write(tmp_path, signal))
    assert mean_top3(f.chroma) >= {C, E, G}
    assert int(np.argmax(f.bass_chroma.mean(axis=0))) == G
    assert f.bass_energy.mean() > 0.2 * f.energy.mean()


# ---------- segmentation ----------

def test_steady_strum_is_beat_tracked(tmp_path):
    f = F.extract_features(write(tmp_path, strum(100, 16)))
    assert f.beat_source == "beats"
    assert abs(f.tempo - 100) < 4
    t = f.boundary_times
    assert t[0] == 0 and abs(t[-1] - f.duration_seconds) < 1e-6 and np.all(np.diff(t) > 0)
    assert np.median(np.diff(t)) == pytest.approx(0.6, abs=0.05)


def test_chord_changes_without_a_pulse_use_a_fixed_grid_and_follow_the_harmony(tmp_path):
    c_then_f = np.concatenate([chord((60, 64, 67), 4), chord((65, 69, 72), 4)] * 2)  # C, F, C, F; 4 s each
    f = F.extract_features(write(tmp_path, c_then_f))
    assert f.beat_source == "fixed_grid" and f.tempo is None
    assert np.median(np.diff(f.boundary_times)) == pytest.approx(0.5, abs=0.05)

    def at(t):
        return f.chroma[np.searchsorted(f.boundary_times, t, side="right") - 1]

    assert at(2.0)[E] > at(2.0)[FS]  # C chord: E present, F absent
    assert at(6.0)[FS] > at(6.0)[E] and at(6.0)[A] > at(6.0)[E]  # F chord


def test_shapes_and_normalisation(tmp_path):
    f = F.extract_features(write(tmp_path, strum(120, 10)))
    n = len(f.boundary_times) - 1
    assert f.chroma.shape == f.bass_chroma.shape == (n, 12)
    assert f.energy.shape == f.bass_energy.shape == (n,)
    assert np.allclose(np.linalg.norm(f.chroma, axis=1), 1.0)
    assert np.isfinite(f.chroma).all() and np.isfinite(f.bass_chroma).all()


# ---------- worker wiring ----------

def test_run_analysis_reports_every_stage_then_stops_at_the_unbuilt_decoder(tmp_path):
    path = write(tmp_path, chord((60, 64, 67), 3))
    seen = []
    with pytest.raises(NotImplementedError, match="Chord decoding"):
        run_analysis(path, {}, lambda stage, frac: seen.append((stage, frac)))
    assert [s for s, _ in seen] == list(F.STAGES)
    fractions = [f for _, f in seen]
    assert fractions == sorted(fractions) and 0 <= fractions[0] and fractions[-1] < 0.99
