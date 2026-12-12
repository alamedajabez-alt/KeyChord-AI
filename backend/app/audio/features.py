
"""Audio feature extraction (architecture §2, steps 2-6).

    decode -> normalise -> HPSS -> tuning -> chroma + bass chroma -> beat tracking -> beat-synchronous features

Runs inside the worker's spawned child. numpy/librosa are imported INSIDE the functions, never at module
level: the API process imports `app.audio` too and must not need the audio stack (requirements-audio.txt).

Output is `Features`: one row per beat segment (or per fixed 0.5 s segment when no reliable beat is found).
The chord decoder (next phase) works on these rows; nothing here guesses chords.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    import numpy as np

Progress = Callable[[str, float], None]

SR = 22_050
HOP = 512                      # 23 ms per frame; must be divisible by 2**(N_OCTAVES - 1) for the CQT
N_OCTAVES = 7
BINS_PER_SEMITONE = 3
BINS_PER_OCTAVE = 12 * BINS_PER_SEMITONE
FMIN_HZ = 440.0 * 2.0 ** (-45 / 12)  # C1 = 32.70 Hz; semitone s above it is semitone s of the CQT

CHROMA_SEMITONES = (12, 83)    # C2..B7: below C2 the CQT is smeared in time, above B7 it is mostly noise
BASS_RANGE_HZ = (40.0, 250.0)  # ~E1..B3, where the bass line / chord root lives
LOG_GAMMA = 100.0              # log-compression: stops one loud note from drowning the rest of the chord

MIN_SECONDS = 0.5
SILENCE_PEAK = 1e-4
MIN_BEATS = 4                  # fewer than this and the "tempo" is noise
MIN_PERIODICITY = 0.3          # onset-envelope autocorrelation at the beat lag (0..1); see track_beats
FFMPEG_TIMEOUT_SECONDS = 120
TEMPO_RANGE_BPM = (40.0, 220.0)
FIXED_SEGMENT_SECONDS = 0.5    # fallback grid when beat tracking is unreliable
MIN_EDGE_FRAMES = 4            # an edge segment shorter than ~90 ms is merged into its neighbour

STAGES = ("decoding", "harmonic_separation", "tuning", "chroma", "bass_chroma", "beats")


class PipelineInputError(ValueError):
    """The audio can't be analysed (too short, silent, undecodable). Not a bug in the pipeline."""


@dataclass
class Features:
    duration_seconds: float
    tuning_cents: float                # deviation from A440 that was compensated for, -50..+50
    tempo: float | None                # BPM, or None when beat tracking was unreliable
    beat_source: str                   # "beats" | "fixed_grid"
    boundary_times: "np.ndarray"       # (n+1,) seconds; segment i is [boundary_times[i], boundary_times[i+1])
    chroma: "np.ndarray"               # (n, 12) pitch classes C..B, L2-normalised (all-zero row = silence)
    bass_chroma: "np.ndarray"          # (n, 12) same, bass register only
    energy: "np.ndarray"               # (n,) chroma norm BEFORE normalisation: low = quiet / no chord
    bass_energy: "np.ndarray"          # (n,) same for the bass register: low = no bass note, bass_chroma is noise


# ---------- stages ----------

def _decode_with_ffmpeg(path: str) -> "np.ndarray":
    """Fallback for containers libsndfile can't read (M4A/AAC). ffmpeg resamples and downmixes for us."""
    import subprocess

    import numpy as np

    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-i", path, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"]
    try:
        out = subprocess.run(cmd, capture_output=True, check=True, timeout=FFMPEG_TIMEOUT_SECONDS).stdout
    except (OSError, subprocess.SubprocessError) as exc:  # ffmpeg missing, non-zero exit, or timeout
        raise PipelineInputError("audio could not be decoded") from exc
    return np.frombuffer(out, dtype=np.float32).copy()


def decode_normalize(path: str) -> "np.ndarray":
    """Decode to mono float32 at 22,050 Hz and peak-normalise to 1.0. WAV/FLAC/MP3 via libsndfile, else ffmpeg."""
    import librosa
    import numpy as np

    try:
        y, _ = librosa.load(path, sr=SR, mono=True, dtype=np.float32)
    except Exception:  # noqa: BLE001 - soundfile raises many types; any failure gets one ffmpeg attempt
        y = _decode_with_ffmpeg(path)
    if y.size < MIN_SECONDS * SR:
        raise PipelineInputError("audio is too short")
    if not np.isfinite(y).all():
        raise PipelineInputError("audio contains invalid samples")
    peak = float(np.max(np.abs(y)))
    if peak < SILENCE_PEAK:
        raise PipelineInputError("audio is silent")
    return (y / peak).astype(np.float32)


def harmonic_part(y: "np.ndarray") -> "np.ndarray":
    """Drop drums: percussive hits smear energy across every pitch class."""
    import librosa

    harmonic, _ = librosa.effects.hpss(y)
    return harmonic


def estimate_tuning_semitones(y_harmonic: "np.ndarray") -> float:
    """Deviation from A440 in semitones, in [-0.5, 0.5). 0.0 when no stable pitch is found."""
    import librosa

    return float(librosa.estimate_tuning(y=y_harmonic, sr=SR, resolution=0.01, bins_per_octave=12))


def semitone_spectrum(y_harmonic: "np.ndarray", tuning_semitones: float) -> "np.ndarray":
    """Log-compressed CQT magnitude per semitone, shape (84, frames); row s is C1 + s semitones.

    The CQT has 3 bins per semitone and is retuned so the middle bin sits on the true pitch. The
    flanking bins catch vibrato and slight detuning, and the max of the three is kept.
    """
    import librosa
    import numpy as np

    n_bins = N_OCTAVES * BINS_PER_OCTAVE
    cqt = np.abs(
        librosa.cqt(
            y_harmonic, sr=SR, hop_length=HOP, fmin=FMIN_HZ, n_bins=n_bins,
            bins_per_octave=BINS_PER_OCTAVE, tuning=tuning_semitones * BINS_PER_SEMITONE,
        )
    )
    # Bin k belongs to semitone (k + 1) // 3: row 3s is its centre, 3s-1 and 3s+1 are its flanks.
    padded = np.zeros((n_bins + 3, cqt.shape[1]), dtype=cqt.dtype)
    padded[1 : n_bins + 1] = cqt
    semis = padded.reshape(-1, BINS_PER_SEMITONE, cqt.shape[1]).max(axis=1)[: N_OCTAVES * 12]
    return np.log1p(LOG_GAMMA * semis / max(float(semis.max()), 1e-9))


def fold_to_chroma(semis: "np.ndarray", lo: int, hi: int) -> "np.ndarray":
    """Sum semitone rows lo..hi (inclusive) into 12 pitch classes -> (12, frames). C1 is pitch class 0."""
    import numpy as np

    chroma = np.zeros((12, semis.shape[1]), dtype=np.float32)
    for s in range(lo, hi + 1):
        chroma[s % 12] += semis[s]
    return chroma


def bass_semitone_range() -> tuple[int, int]:
    import math

    lo = math.ceil(12 * math.log2(BASS_RANGE_HZ[0] / FMIN_HZ))
    hi = math.floor(12 * math.log2(BASS_RANGE_HZ[1] / FMIN_HZ))
    return lo, hi


def _onset_periodicity(onset_env: "np.ndarray") -> float:
    """Strongest autocorrelation of the (detrended) onset envelope at beat-range lags, 0..1.
    ~0.9 for a steady strum or click, ~0.05 for noise, ~0 for a pad that only changes chord.
    The threshold is a heuristic tuned on synthetic audio; re-check it on real recordings (phase 12)."""
    import librosa
    import numpy as np
    from scipy.ndimage import uniform_filter1d

    fps = SR / HOP
    centred = onset_env - uniform_filter1d(onset_env, size=max(1, int(fps)), mode="nearest")  # drop slow swells
    ac = librosa.autocorrelate(centred, max_size=len(centred) // 2)
    lo, hi = int(fps * 60 / TEMPO_RANGE_BPM[1]), int(fps * 60 / TEMPO_RANGE_BPM[0])
    if ac[0] <= 1e-9 or hi <= lo or hi >= len(ac):
        return 0.0
    return float(np.max(ac[lo : hi + 1]) / ac[0])


def track_beats(y: "np.ndarray", n_frames: int) -> tuple[float | None, "np.ndarray", str]:
    """-> (tempo or None, boundary frames incl. 0 and n_frames, "beats" | "fixed_grid").

    Uses the full mix (not the percussive part), so drumless worship / piano material still works.
    beat_track ALWAYS returns something, even for pads or noise, so the result is only trusted when the
    onset envelope is genuinely periodic; otherwise it falls back to a fixed grid.
    """
    import librosa
    import numpy as np

    onset_env = librosa.onset.onset_strength(y=y, sr=SR, hop_length=HOP)
    tempo, beats = librosa.beat.beat_track(onset_envelope=onset_env, sr=SR, hop_length=HOP, units="frames")
    tempo = float(np.atleast_1d(tempo)[0])
    beats = beats[beats < n_frames]

    reliable = (
        len(beats) >= MIN_BEATS
        and TEMPO_RANGE_BPM[0] <= tempo <= TEMPO_RANGE_BPM[1]
        and _onset_periodicity(onset_env) >= MIN_PERIODICITY
    )
    if reliable:
        bounds = librosa.util.fix_frames(beats, x_min=0, x_max=n_frames)
        if len(bounds) > 2 and bounds[1] - bounds[0] < MIN_EDGE_FRAMES:
            bounds = np.delete(bounds, 1)
        if len(bounds) > 2 and bounds[-1] - bounds[-2] < MIN_EDGE_FRAMES:
            bounds = np.delete(bounds, -2)
        return tempo, bounds, "beats"

    step = max(1, round(FIXED_SEGMENT_SECONDS * SR / HOP))
    bounds = librosa.util.fix_frames(np.arange(0, n_frames, step), x_min=0, x_max=n_frames)
    return None, bounds, "fixed_grid"


def beat_sync(frames: "np.ndarray", bounds: "np.ndarray") -> "np.ndarray":
    """Median of each segment's frames. (12, frames) -> (segments, 12). The median ignores the attack transient."""
    import librosa
    import numpy as np

    return np.ascontiguousarray(librosa.util.sync(frames, bounds, aggregate=np.median, pad=False).T)


def _l2_normalise(rows: "np.ndarray") -> tuple["np.ndarray", "np.ndarray"]:
    import numpy as np

    norms = np.linalg.norm(rows, axis=1)
    out = np.zeros_like(rows)
    nonzero = norms > 1e-6
    out[nonzero] = rows[nonzero] / norms[nonzero, None]
    return out, norms


# ---------- orchestration ----------

def extract_features(path: str, progress: Progress = lambda stage, fraction: None) -> Features:
    import numpy as np

    progress("decoding", 0.00)
    y = decode_normalize(path)
    duration = len(y) / SR

    progress("harmonic_separation", 0.10)
    y_harm = harmonic_part(y)

    progress("tuning", 0.30)
    tuning = estimate_tuning_semitones(y_harm)

    progress("chroma", 0.35)
    semis = semitone_spectrum(y_harm, tuning)
    n_frames = semis.shape[1]
    chroma = fold_to_chroma(semis, *CHROMA_SEMITONES)

    progress("bass_chroma", 0.70)
    bass = fold_to_chroma(semis, *bass_semitone_range())

    progress("beats", 0.75)
    tempo, bounds, source = track_beats(y, n_frames)

    chroma_rows, energy = _l2_normalise(beat_sync(chroma, bounds))
    bass_rows, bass_energy = _l2_normalise(beat_sync(bass, bounds))
    times = np.minimum(bounds * HOP / SR, duration)
    return Features(
        duration_seconds=duration,
        tuning_cents=100.0 * tuning,
        tempo=tempo,
        beat_source=source,
        boundary_times=times,
        chroma=chroma_rows,
        bass_chroma=bass_rows,
        energy=energy,
        bass_energy=bass_energy,
    )

