
"""Viterbi decoding with a stability prior (architecture §3: chords persist, flicker is suppressed).

The prior is a dwell-time model. Leaving a chord costs `switch_costs[d]` score points, where d is how many
frames the chord has been held so far (the last entry applies to every longer dwell). Chords almost never last
a single beat, so a change right after a change is expensive and a lone odd frame cannot create a new chord;
once a chord has been held for a few beats, changing is cheap and a real progression is followed closely.
A change is still allowed at any dwell if the evidence beats its cost, so a genuinely fast change survives.

Decoder state is (chord, dwell bucket): K x D states, O(n*K*D) time, numpy only. A single cost is the plain
"every change costs the same" Viterbi with no dwell memory.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Sequence

if TYPE_CHECKING:
    import numpy as np


@dataclass(frozen=True)
class StabilityPrior:
    """Score points a chord change must gain, by how long the chord has already been held (in frames, i.e. beats).

    (0.22, 0.16, 0.12): leaving after 1 frame costs 0.22, after 2 frames 0.16, after 3 or more 0.12. The last
    value equals the single flat penalty this decoder used before the prior existed (tuned on synthetic audio).
    """

    switch_costs: tuple[float, ...] = (0.22, 0.16, 0.12)

    def __post_init__(self) -> None:
        if not self.switch_costs:
            raise ValueError("switch_costs must not be empty")
        if any(c < 0 or c != c for c in self.switch_costs):
            raise ValueError("switch costs must be >= 0")
        if any(b > a for a, b in zip(self.switch_costs, self.switch_costs[1:])):
            raise ValueError("switch costs must not increase with dwell time: a longer-held chord is more stable")


DEFAULT_PRIOR = StabilityPrior()


def viterbi(scores: "np.ndarray", costs: "float | Sequence[float] | StabilityPrior" = DEFAULT_PRIOR) -> "np.ndarray":
    """Best state path for (n, K) emission scores under the stability prior -> (n,) state indices.

    `costs` is a StabilityPrior, a sequence of per-dwell costs, or one float (a flat penalty).
    """
    import numpy as np

    s = np.asarray(scores, dtype=float)
    if s.ndim != 2 or s.shape[0] == 0 or s.shape[1] == 0:
        raise ValueError(f"scores must be a non-empty (n, K) array, got shape {s.shape}")
    if not np.isfinite(s).all():
        raise ValueError("scores contain NaN or infinity")
    c = np.atleast_1d(np.asarray(costs.switch_costs if isinstance(costs, StabilityPrior) else costs, dtype=float))
    StabilityPrior(tuple(c))  # same validation for every accepted form
    n, k = s.shape
    if k == 1:
        return np.zeros(n, dtype=int)
    d = len(c)
    ks = np.arange(k)

    value = np.full((k, d), -np.inf)
    value[:, 0] = s[0]                                  # a chord that has just started has dwelt 1 frame
    back = np.zeros((n, k, d), dtype=np.int32)          # flat (chord * d + dwell) index of the previous state
    for t in range(1, n):
        leave = value - c[None, :]                      # score after paying to leave each (chord, dwell) state
        leave_d = leave.argmax(axis=1)
        w = leave[ks, leave_d]                          # best way to leave each chord
        j1 = int(w.argmax())
        w2 = w.copy()
        w2[j1] = -np.inf
        j2 = int(w2.argmax())                           # best source other than the target chord itself
        src = np.where(ks == j1, j2, j1)
        src_val = np.where(ks == j1, w2[j2], w[j1])
        src_flat = src * d + leave_d[src]

        new = np.full((k, d), -np.inf)
        if d == 1:
            stay = value[:, 0] >= src_val               # ties stay: no change without a reason
            new[:, 0] = np.where(stay, value[:, 0], src_val)
            back[t, :, 0] = np.where(stay, ks * d, src_flat)
        else:
            new[:, 0] = src_val                         # a change restarts the dwell count
            back[t, :, 0] = src_flat
            for b in range(1, d - 1):                   # staying moves one bucket up
                new[:, b] = value[:, b - 1]
                back[t, :, b] = ks * d + (b - 1)
            below, top = value[:, d - 2], value[:, d - 1]  # the last bucket means "this long or longer"
            from_top = top >= below
            new[:, d - 1] = np.where(from_top, top, below)
            back[t, :, d - 1] = ks * d + np.where(from_top, d - 1, d - 2)
        new += s[t][:, None]
        value = new

    flat = int(value.argmax())
    path = np.empty(n, dtype=int)
    for t in range(n - 1, -1, -1):
        path[t] = flat // d
        flat = int(back[t].reshape(-1)[flat]) if t else flat
    return path

