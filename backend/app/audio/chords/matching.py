
"""Score chroma against the template bank, rank candidates, and say how sure we are.

Score of frame x against chord c:   cos(x, T_c[bass])  -  prior_c  +  bass_weight * bass_fit_c
  * T_c[bass]: the chord's template with its bass voice on the pitch class the bass register actually shows
    (root position when the bass register is silent), so C/E is matched as "C triad over an E bass", not
    mistaken for an E chord because the low E dominates the chroma.
  * cosine: both sides are non-negative and L2-normalised, so a flat chroma already scores ~0.75; confidence
    therefore measures distance above that no-information floor, not above zero.
  * prior_c: complexity penalty of the quality (definitions.py).
  * bass_fit_c: a small prior that the bass plays the root (root 1.0, other chord tones 0.5, else 0): inversions
    are rarer than root position. It also separates chords whose pitch-class sets are symmetric -- aug, dim7.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING

from .definitions import chord_name
from .templates import TemplateBank, get_bank

if TYPE_CHECKING:
    import numpy as np

BASS_WEIGHT = 0.05
MIN_BASS_FRACTION = 0.25   # a frame's bass register counts only if its energy is >= this x the median bass energy
MIN_BASS_RATIO = 0.1       # ...and >= this x the frame's total chroma energy (no bass line: ~0.01; with one: ~0.4+)


@dataclass(frozen=True)
class Candidate:
    root: int
    quality: str
    name: str
    score: float        # adjusted score used for ranking (similarity - prior + bass term)
    similarity: float   # plain cosine with the template


def similarity_matrix(chroma: "np.ndarray", bank: TemplateBank | None = None) -> "np.ndarray":
    """Cosine similarity of each row of `chroma` (n, 12) with every template -> (n, 144). Zero rows score 0."""
    import numpy as np

    bank = bank or get_bank()
    x = np.atleast_2d(np.asarray(chroma, dtype=float))
    if x.shape[1] != 12:
        raise ValueError(f"chroma must have 12 columns, got shape {x.shape}")
    if not np.isfinite(x).all():
        raise ValueError("chroma contains NaN or infinity")
    norms = np.linalg.norm(x, axis=1, keepdims=True)
    unit = np.divide(x, norms, out=np.zeros_like(x), where=norms > 1e-9)
    return unit @ bank.matrix.T


def bass_gate(bass_energy: "np.ndarray", energy: "np.ndarray | None" = None) -> "np.ndarray":
    """(n,) bool: frames whose bass register holds a real note rather than leakage from the upper voices."""
    import numpy as np

    e = np.asarray(bass_energy, dtype=float)
    positive = e[e > 0]
    if positive.size == 0:
        return np.zeros(e.shape, dtype=bool)
    gate = e >= MIN_BASS_FRACTION * float(np.median(positive))
    if energy is not None:
        total = np.asarray(energy, dtype=float)
        gate &= e >= MIN_BASS_RATIO * total
    return gate


def bass_fit(bass_chroma: "np.ndarray", gate: "np.ndarray", bank: TemplateBank | None = None) -> "np.ndarray":
    """(n, 144) in [0, 1]: how well each frame's bass pitch classes fit each chord; 0 where the gate is closed."""
    import numpy as np

    bank = bank or get_bank()
    b = np.asarray(bass_chroma, dtype=float)
    fit = b @ bank.tone_affinity.T
    return np.clip(fit, 0.0, 1.0) * np.asarray(gate)[:, None]


def emission_scores(
    chroma: "np.ndarray",
    bass_chroma: "np.ndarray | None" = None,
    bass_energy: "np.ndarray | None" = None,
    bank: TemplateBank | None = None,
    bass_weight: float = BASS_WEIGHT,
    energy: "np.ndarray | None" = None,
) -> tuple["np.ndarray", "np.ndarray"]:
    """-> (scores (n, 144), raw cosine similarity (n, 144))."""
    import numpy as np

    bank = bank or get_bank()
    sim = similarity_matrix(chroma, bank)
    scores = None
    if bass_chroma is not None and bass_energy is not None:
        gate = bass_gate(bass_energy, energy)
        bass = np.asarray(bass_chroma, dtype=float)
        if gate.any():
            x = np.atleast_2d(np.asarray(chroma, dtype=float))
            norms = np.linalg.norm(x, axis=1, keepdims=True)
            unit = np.divide(x, norms, out=np.zeros_like(x), where=norms > 1e-9)
            bass_pc = np.argmax(bass, axis=1)
            for b in np.unique(bass_pc[gate]):  # frames whose bass register shows pitch class b
                rows = gate & (bass_pc == b)
                sim[rows] = unit[rows] @ bank.bass_matrices[b].T
        scores = sim - bank.priors[None, :] + bass_weight * bass_fit(bass, gate, bank)
    if scores is None:
        scores = sim - bank.priors[None, :]
    return scores, sim


def confidence(best: int, other: int, sim_best: float, sim_other: float, bank: TemplateBank | None = None) -> float:
    """0..1 confidence that template `best` beats its runner-up `other`, aware of how alike the two chords are.

    separation: the evidence's margin (sim_best - sim_other) as a share of half the margin it would have if the
        audio were exactly the best template (1 - cos(T_best, T_other)); real audio never matches a template
        exactly, and half of the ideal margin is what clean synthetic chords reach. Two chords that share overtones (C and Cmaj7,
        C and Em) are *expected* to score close, so a small raw margin between them is judged against their
        small achievable margin; the same raw margin between unrelated chords is far less convincing.
    fit: similarity above the flat-chroma floor, so a loud but shapeless chroma cannot look confident.
    """
    import numpy as np

    bank = bank or get_bank()
    achievable = max(0.5 * (1.0 - float(bank.similarity[best, other])), 1e-3)  # real audio reaches about half of it
    separation = float(np.clip((sim_best - sim_other) / achievable, 0.0, 1.0))
    floor = float(bank.flat_similarity[best])
    fit = float(np.clip((sim_best - floor) / (1.0 - floor), 0.0, 1.0))
    return separation * fit


def rank_chords(
    chroma: "np.ndarray",
    bass_chroma: "np.ndarray | None" = None,
    bass_energy: "np.ndarray | None" = None,
    top_k: int = 5,
    bank: TemplateBank | None = None,
) -> list[Candidate]:
    """Best `top_k` chords for ONE chroma vector (12,), best first."""
    import numpy as np

    bank = bank or get_bank()
    row = np.asarray(chroma, dtype=float).reshape(1, 12)
    bc = None if bass_chroma is None else np.asarray(bass_chroma, dtype=float).reshape(1, 12)
    be = None if bass_energy is None else np.atleast_1d(np.asarray(bass_energy, dtype=float))
    scores, sim = emission_scores(row, bc, be, bank)
    order = np.argsort(-scores[0], kind="stable")[: max(1, top_k)]
    return [
        Candidate(bank.labels[i][0], bank.labels[i][1], chord_name(*bank.labels[i]), float(scores[0, i]), float(sim[0, i]))
        for i in order
    ]

