
"""Harmonic-overtone model: what a sounding note looks like in the spectrum.

A note with fundamental f0 also sounds partials at h * f0. Partial h lies 12*log2(h) semitones above the
fundamental: h=2 -> +12 (same pitch class), h=3 -> +19.02 (a fifth, 2 cents sharp), h=4 -> +24, h=5 -> +27.86
(a major third, 14 cents flat), h=6 -> +31.02, h=7 -> +33.69 (31 cents from any semitone), h=8 -> +36.

Model (every constant is a field of `HarmonicModel`):
  * amplitude of partial h is h**-rolloff (rolloff 1.5 ~ -9 dB/octave, between a bowed/sung tone and a piano);
    the fundamental can be attenuated separately (`fundamental_gain`) for instruments or mixes where it is
    weak or missing -- its octave partials 2, 4, 8 still land on the same pitch class;
  * a partial is placed on the nearest equal-tempered semitone and scaled by a Gaussian of its distance in
    cents (`tolerance_cents`), so the badly out-of-tune 7th and 11th partials count for little;
  * a bass voice (`bass_gain` x a normal note, one octave below the chord) sits on the chord root by default:
    bands and keyboards put the root in the bass, and the lowest notes carry the most energy in a CQT, so real
    chroma is root-heavy. For slash chords / inversions the template can put the bass voice on another pitch
    class (`bass_offset`), which the decoder takes from the bass-register chroma;
  * partials of different chord tones that land on the same semitone ADD (this is the overlap: the 3rd partial
    of the root and the 2nd partial of the fifth are both the same pitch);
  * the per-semitone sum is log-compressed like the real chroma (features.semitone_spectrum; see TEMPLATE_GAMMA),
    then folded to 12 pitch classes the same way (features.fold_to_chroma).
Because the model is built from intervals only, the template of root r is the root-0 template rotated by r.

Deliberate simplifications: close-position voicing (every chord tone within one octave of the root), and no
register limits (the analysis band C2..B7 is ignored). Real voicings and bands change the exact numbers a
little, not the structure.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import TYPE_CHECKING


if TYPE_CHECKING:
    import numpy as np


# features.semitone_spectrum compresses with gamma=100 against the loudest bin of the WHOLE song, so within one
# chord the partials sit well below that maximum and are compressed less than a template normalised to its own
# peak would be. 30 reproduces that on synthetic audio (100 over-weights quiet partials; 10 under-weights them).
TEMPLATE_GAMMA = 30.0


@dataclass(frozen=True)
class Partial:
    number: int          # harmonic number h (1 = fundamental)
    semitones: float     # 12*log2(h): exact distance above the fundamental
    nearest: int         # nearest equal-tempered semitone offset
    cents_off: float     # signed distance of the partial from that semitone
    weight: float        # relative amplitude after rolloff, fundamental gain and tuning tolerance


@dataclass(frozen=True)
class HarmonicModel:
    n_partials: int = 6
    rolloff: float = 1.5
    fundamental_gain: float = 1.0
    tolerance_cents: float = 30.0
    bass_gain: float = 2.0
    gamma: float = TEMPLATE_GAMMA

    def __post_init__(self) -> None:
        if not 1 <= self.n_partials <= 32:
            raise ValueError("n_partials must be between 1 and 32")
        if self.rolloff < 0:
            raise ValueError("rolloff must be >= 0")
        if self.fundamental_gain < 0 or self.bass_gain < 0:
            raise ValueError("fundamental_gain and bass_gain must be >= 0")
        if self.tolerance_cents <= 0 or self.gamma <= 0:
            raise ValueError("tolerance_cents and gamma must be > 0")
        if self.fundamental_gain == 0 and self.n_partials == 1:
            raise ValueError("a model with no fundamental and no overtones is empty")

    def partials(self) -> tuple[Partial, ...]:
        out = []
        for h in range(1, self.n_partials + 1):
            semis = 12.0 * math.log2(h)
            nearest = round(semis)
            cents = 100.0 * (semis - nearest)
            weight = float(h) ** -self.rolloff * math.exp(-0.5 * (cents / self.tolerance_cents) ** 2)
            if h == 1:
                weight *= self.fundamental_gain
            out.append(Partial(h, semis, nearest, cents, weight))
        return tuple(out)


DEFAULT_MODEL = HarmonicModel()
BASS_SHIFT = 12   # lattice index of the root: leaves room for the bass voice one octave below (multiple of 12, so it folds cleanly)


def semitone_amplitudes(intervals: tuple[int, ...], model: HarmonicModel, bass_offset: int = 0) -> "np.ndarray":
    """Summed partial amplitude per semitone of a close-position chord plus its bass voice, which sounds
    `bass_offset` semitones (0..11) above the root, one octave lower. Index BASS_SHIFT is the root;
    overlapping partials add."""
    import numpy as np

    parts = model.partials()
    amp = np.zeros(BASS_SHIFT + max(intervals) + max(p.nearest for p in parts) + 1)
    if not 0 <= bass_offset < 12:
        raise ValueError("bass_offset must be 0..11")
    voices = [(i, 1.0) for i in intervals]
    if model.bass_gain > 0:
        voices.append((bass_offset - 12, model.bass_gain))
    for interval, gain in voices:
        for p in parts:
            amp[BASS_SHIFT + interval + p.nearest] += gain * p.weight
    return amp


def compress(amplitudes: "np.ndarray", gamma: float) -> "np.ndarray":
    """Log compression of the same form as features.semitone_spectrum (there normalised by the song maximum)."""
    import numpy as np

    peak = float(amplitudes.max())
    return np.log1p(gamma * amplitudes / peak) if peak > 0 else np.zeros_like(amplitudes)


def chroma_profile(intervals: tuple[int, ...], model: HarmonicModel = DEFAULT_MODEL, bass_offset: int = 0) -> "np.ndarray":
    """Expected 12-bin chroma (L2-normalised) of a chord with the given intervals and root pitch class 0,
    with its bass voice `bass_offset` semitones above the root (0 = root position)."""
    import numpy as np

    semis = compress(semitone_amplitudes(intervals, model, bass_offset), model.gamma)
    chroma = np.zeros(12)
    for s, value in enumerate(semis):
        chroma[s % 12] += value
    norm = float(np.linalg.norm(chroma))
    if norm <= 0:
        raise ValueError("chord has no energy under this harmonic model")
    return chroma / norm


def partial_frequencies(f0: float, model: HarmonicModel = DEFAULT_MODEL) -> list[tuple[float, float]]:
    """[(frequency in Hz, weight)] of the partials of a note at f0, with the model's weights."""
    if f0 <= 0:
        raise ValueError("f0 must be positive")
    return [(p.number * f0, p.weight) for p in model.partials()]


def expected_spectrum(
    freqs: "np.ndarray",
    root_midi: float,
    intervals: tuple[int, ...],
    model: HarmonicModel = DEFAULT_MODEL,
    width_cents: float = 25.0,
) -> "np.ndarray":
    """Expected linear magnitude of a chord on an arbitrary frequency grid (FFT bins, CQT centres, ...).

    Each partial is a Gaussian lobe in log-frequency, `width_cents` wide (sigma), at its TRUE (not
    equal-tempered) frequency; lobes of overlapping partials add. Unlike `chroma_profile` this is
    uncompressed and keeps the exact partial frequencies, so it can be compared with a raw spectrum. Set
    `width_cents` to the analysis' own frequency resolution (a few cents for a 1 s FFT, ~30 for a CQT bin).
    """
    import numpy as np

    freqs = np.asarray(freqs, dtype=float)
    out = np.zeros_like(freqs)
    positive = freqs > 0
    cents_axis = np.full_like(freqs, -np.inf)
    cents_axis[positive] = 1200.0 * np.log2(freqs[positive])
    for interval in intervals:
        f0 = 440.0 * 2.0 ** ((root_midi + interval - 69) / 12)
        for hz, weight in partial_frequencies(f0, model):
            out += weight * np.exp(-0.5 * ((cents_axis - 1200.0 * math.log2(hz)) / width_cents) ** 2)
    return out

