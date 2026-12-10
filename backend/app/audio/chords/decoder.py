
"""Turn beat-synchronous features into timed chord segments (architecture §3).

    emission scores (templates.py / matching.py)  ->  Viterbi with a stability prior (viterbi.py)  ->  merged segments
    ->  confidence, runner-up alternatives, bass note / inversion

Runs inside the worker's child process; numpy is imported inside the functions like in features.py.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING

from .definitions import NOTE_NAMES, QUALITIES, chord_name
from .matching import Candidate, bass_gate, confidence, emission_scores
from .templates import TemplateBank, get_bank
from .viterbi import DEFAULT_PRIOR, StabilityPrior, viterbi

if TYPE_CHECKING:
    import numpy as np

    from app.audio.features import Features

SILENCE_FRACTION = 0.05    # a segment quieter than this x the median segment energy holds no chord
BASS_PEAK_MIN = 0.6        # L2-normalised bass-chroma value a pitch class needs before it is reported as the bass note
MIN_BASS_SECONDS = 1.0     # a bass note must hold this long to split a chord into "C" then "C/G"; shorter = walking bass
UNCERTAIN_BELOW = 0.15     # confidence under this -> flagged for manual review. On synthetic progressions (mild to
                           # -3 dB noise) this catches 97% of wrong segments; recalibrate on real songs (evaluation/).
N_ALTERNATIVES = 3


class NoChordsError(ValueError):
    """The audio is analysable but no segment holds a chord (silence, noise)."""


@dataclass(frozen=True)
class ChordSegment:
    root: int
    quality: str
    start_time: float
    end_time: float
    confidence: float
    bass: int | None                    # slash-chord bass pitch class; None = bass is the root or unknown
    inversion: int | None               # 0 root position, 1.. = that chord tone in the bass, None = unknown / non-chord bass
    alternatives: tuple[Candidate, ...]  # runner-up chords for this segment, best first (not persisted)

    @property
    def name(self) -> str:
        return chord_name(self.root, self.quality, self.bass)

    @property
    def uncertain(self) -> bool:
        """True when the evidence for this chord over its runner-up is weak; the UI should invite a manual check."""
        return self.confidence < UNCERTAIN_BELOW

    def to_record(self) -> dict:
        """The dict the worker contract (pipeline.py) expects; `alternatives` stay in memory."""
        return {
            "chord_name": self.name,
            "root_note": NOTE_NAMES[self.root],
            "chord_quality": self.quality,
            "bass_note": None if self.bass is None else NOTE_NAMES[self.bass],
            "start_time": float(self.start_time),
            "end_time": float(self.end_time),
            "confidence": float(self.confidence),
            "inversion": self.inversion,
            "uncertain": self.uncertain,
        }


def _bass_of(segment_bass: "np.ndarray", segment_gate: "np.ndarray", root: int, quality: str) -> tuple[int | None, int | None]:
    """(bass pitch class or None when it is the root, inversion). (None, None) when there is no usable bass."""
    import numpy as np

    if not segment_gate.any():
        return None, None
    profile = np.median(segment_bass[segment_gate], axis=0)  # median: chord-change frames at the edges don't vote
    pc = int(np.argmax(profile))
    if profile[pc] < BASS_PEAK_MIN:
        return None, None
    if pc == root:
        return None, 0
    tones = [(root + i) % 12 for i in QUALITIES[quality].intervals]
    return pc, (tones.index(pc) if pc in tones else None)


def _split_on_bass(features, gate, t0: int, t1: int) -> list[tuple[int, int]]:
    """Frame ranges inside one chord run that have a different, lasting bass note. [(t0, t1)] when the bass is steady."""
    import numpy as np

    bass = np.asarray(features.bass_chroma)[t0:t1]
    known = np.asarray(gate)[t0:t1] & (bass.max(axis=1) >= BASS_PEAK_MIN)
    label = np.where(known, bass.argmax(axis=1), -1)
    if not known.any():
        return [(t0, t1)]
    for i in range(len(label)):                    # frames with no clear bass take the bass that came before them
        if label[i] < 0:
            label[i] = label[i - 1] if i else int(label[known.argmax()])
    runs = []                                      # [start, end, bass] over label
    for i, b in enumerate(label):
        if runs and runs[-1][2] == b:
            runs[-1][1] = i + 1
        else:
            runs.append([i, i + 1, int(b)])
    times = np.asarray(features.boundary_times)
    merged = True
    while merged and len(runs) > 1:                # fold bass notes shorter than MIN_BASS_SECONDS into a neighbour
        merged = False
        for k, (a, b, _) in enumerate(runs):
            if times[t0 + b] - times[t0 + a] < MIN_BASS_SECONDS:
                j = k - 1 if k else 1
                runs[j][0], runs[j][1] = min(runs[j][0], a), max(runs[j][1], b)
                del runs[k]
                merged = True
                break
        for k in range(len(runs) - 1, 0, -1):
            if runs[k][2] == runs[k - 1][2]:
                runs[k - 1][1] = runs[k][1]
                del runs[k]
    return [(t0 + a, t0 + b) for a, b, _ in runs]


def decode_chords(features: "Features", bank: TemplateBank | None = None, prior: StabilityPrior = DEFAULT_PRIOR) -> list[ChordSegment]:
    """Chord segments for the whole file. Raises NoChordsError if nothing in it is a chord."""
    import numpy as np

    bank = bank or get_bank()
    energy = np.asarray(features.energy, dtype=float)
    n = len(energy)
    if n == 0:
        raise NoChordsError("no audio segments")
    loud = energy > 0
    if not loud.any():
        raise NoChordsError("audio is silent")
    voiced = energy >= SILENCE_FRACTION * float(np.median(energy[loud]))

    scores, sim = emission_scores(features.chroma, features.bass_chroma, features.bass_energy, bank, energy=features.energy)
    gate = bass_gate(features.bass_energy, features.energy)
    chosen = np.full(n, -1, dtype=int)
    t = 0
    while t < n:  # decode each run of voiced segments on its own: silence separates, it is not a chord
        if not voiced[t]:
            t += 1
            continue
        end = t
        while end < n and voiced[end]:
            end += 1
        chosen[t:end] = viterbi(scores[t:end], prior)
        t = end

    segments: list[ChordSegment] = []
    t = 0
    while t < n:
        if chosen[t] < 0:
            t += 1
            continue
        end = t
        while end < n and chosen[end] == chosen[t]:
            end += 1
        for a, b in _split_on_bass(features, gate, t, end):  # same chord, but the bass line moved: C then C/G
            start_s, end_s = float(features.boundary_times[a]), float(features.boundary_times[b])
            if end_s > start_s:
                segments.append(_segment(features, bank, scores, sim, gate, int(chosen[t]), a, b, start_s, end_s))
        t = end
    if not segments:
        raise NoChordsError("no chords found")
    return segments


def _segment(features, bank, scores, sim, gate, k, t0, t1, start_s, end_s) -> ChordSegment:
    import numpy as np

    mean_scores = scores[t0:t1].mean(axis=0)
    mean_sim = sim[t0:t1].mean(axis=0)
    order = [int(i) for i in np.argsort(-mean_scores, kind="stable")]
    runner_up = next(i for i in order if i != k)
    conf = confidence(k, runner_up, float(mean_sim[k]), float(mean_sim[runner_up]), bank)
    root, quality = bank.labels[k]
    bass, inversion = _bass_of(features.bass_chroma[t0:t1], gate[t0:t1], root, quality)
    alternatives = tuple(
        Candidate(bank.labels[i][0], bank.labels[i][1], bank.name(i), float(mean_scores[i]), float(mean_sim[i]))
        for i in order[: N_ALTERNATIVES + 1] if i != k
    )[:N_ALTERNATIVES]
    return ChordSegment(root, quality, start_s, end_s, conf, bass, inversion, alternatives)

