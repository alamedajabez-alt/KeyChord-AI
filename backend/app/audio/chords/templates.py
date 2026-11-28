"""Template bank: the expected chroma of every root x quality (12 x 12 = 144 templates).

Only 12 base templates (root = C) are modelled, one per quality, from its intervals and the harmonic model.
The other 11 roots are circular rotations of the base, so no combination is hand-written or stored twice,
and the whole bank is one (144, 12) matrix: scoring N frames is a single matrix product.
"""
from __future__ import annotations

from functools import cached_property, lru_cache
from typing import TYPE_CHECKING

from .definitions import NOTE_NAMES, QUALITIES, QUALITY_KEYS, chord_name, get_quality, root_index
from .harmonics import DEFAULT_MODEL, HarmonicModel, chroma_profile

if TYPE_CHECKING:
    import numpy as np


class TemplateBank:
    """Row i is quality index i // 12, root pitch class i % 12. All rows are L2-normalised.

    `matrix` has the bass on the root (root position); `bass_matrices[b]` has it on pitch class b."""

    def __init__(self, model: HarmonicModel = DEFAULT_MODEL):
        import numpy as np

        self.model = model
        base = {key: chroma_profile(q.intervals, model) for key, q in QUALITIES.items()}
        self.labels: tuple[tuple[int, str], ...] = tuple((r, key) for key in QUALITY_KEYS for r in range(12))
        self.matrix = np.stack([np.roll(base[key], r) for r, key in self.labels])  # roll by r = transpose up r
        self.matrix.setflags(write=False)
        # Same chords with the bass voice on each pitch class b: (12 bass pcs, 144, 12). Row [b, i] is chord i's
        # template when the bass register sounds b, i.e. its base template for bass offset (b - root) % 12.
        by_offset = {key: [chroma_profile(q.intervals, model, d) for d in range(12)] for key, q in QUALITIES.items()}
        self.bass_matrices = np.stack(
            [np.stack([np.roll(by_offset[key][(b - r) % 12], r) for r, key in self.labels]) for b in range(12)]
        )
        self.bass_matrices.setflags(write=False)
        self.priors = np.array([QUALITIES[key].prior_penalty for _, key in self.labels])
        self.priors.setflags(write=False)

    def __len__(self) -> int:
        return len(self.labels)

    def index(self, root: int | str, quality: str) -> int:
        get_quality(quality)
        return QUALITY_KEYS.index(quality) * 12 + root_index(root)

    def template(self, root: int | str, quality: str) -> "np.ndarray":
        """A copy of the 12-bin template for one chord."""
        return self.matrix[self.index(root, quality)].copy()

    def name(self, i: int) -> str:
        root, quality = self.labels[i]
        return chord_name(root, quality)

    @cached_property
    def similarity(self) -> "np.ndarray":
        """(144, 144) cosine similarity between templates: how hard two chords are to tell apart."""
        return self.matrix @ self.matrix.T

    @cached_property
    def flat_similarity(self) -> "np.ndarray":
        """(144,) cosine of each template with an all-equal chroma: the score of 'no information at all'."""
        import numpy as np

        return self.matrix.sum(axis=1) / np.sqrt(12.0)

    @cached_property
    def tone_affinity(self) -> "np.ndarray":
        """(144, 12): 1.0 on the root pitch class, 0.5 on the other chord tones, 0 elsewhere. How well a bass
        note on that pitch class fits the chord (inversions put a non-root tone in the bass)."""
        import numpy as np

        out = np.zeros((len(self), 12))
        for i, (root, key) in enumerate(self.labels):
            for interval in QUALITIES[key].intervals:
                out[i, (root + interval) % 12] = 1.0 if interval == 0 else 0.5
        return out


@lru_cache(maxsize=8)
def get_bank(model: HarmonicModel = DEFAULT_MODEL) -> TemplateBank:
    """Shared bank per harmonic model (HarmonicModel is frozen, hence hashable)."""
    return TemplateBank(model)


def chord_template(root: int | str, quality: str, model: HarmonicModel = DEFAULT_MODEL) -> "np.ndarray":
    """Normalised 12-bin chroma template for a root (0..11 or 'C#') and one of the 12 qualities."""
    return get_bank(model).template(root, quality)


__all__ = ["NOTE_NAMES", "TemplateBank", "chord_template", "get_bank"]
