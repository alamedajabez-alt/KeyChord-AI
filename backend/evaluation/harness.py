"""Score chord estimates against references with mir_eval, and check how trustworthy the confidence flag is.

Metrics are mir_eval.chord's: root, thirds, triads, tetrads, majmin, sevenths, mirex, the *_inv variants that
also require the right bass note, and the segmentation scores (seg = 1 - max(over, under)). Every accuracy is
duration-weighted (WCSR); a corpus score is the mean over songs weighted by reference duration.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

from .labels import NO_CHORD

HEADLINE = ("root", "majmin", "majmin_inv", "sevenths", "sevenths_inv", "tetrads", "tetrads_inv", "seg")
ALL_METRICS = ("root", "thirds", "thirds_inv", "triads", "triads_inv", "tetrads", "tetrads_inv", "majmin", "majmin_inv",
               "sevenths", "sevenths_inv", "mirex", "underseg", "overseg", "seg")
GRID = 0.05  # seconds: resolution of the frame-wise uncertainty / confusion analysis


@dataclass
class Estimate:
    """What a decoder produced for one song: labelled intervals, plus confidence / uncertain flag per interval."""
    intervals: list
    labels: list
    confidences: list = field(default_factory=list)
    uncertain: list = field(default_factory=list)


@dataclass
class SongResult:
    name: str
    duration: float
    scores: dict
    uncertainty: dict | None = None
    confusions: list = field(default_factory=list)


def estimate_from_records(records: list[dict]) -> Estimate:
    """Pipeline chord records (app.worker.pipeline.run_analysis()["chords"]) -> Estimate."""
    from .labels import record_to_harte

    return Estimate(
        [[r["start_time"], r["end_time"]] for r in records],
        [record_to_harte(r) for r in records],
        [r["confidence"] for r in records],
        [bool(r.get("uncertain", False)) for r in records],
    )


def score(ref_intervals, ref_labels, est: Estimate) -> dict:
    """mir_eval.chord scores for one song. Gaps in the estimate count as 'no chord', as mir_eval does."""
    import mir_eval
    import numpy as np

    if len(est.labels) == 0:
        raise ValueError("the estimate has no chords")
    ref = np.asarray(ref_intervals, dtype=float)
    out = mir_eval.chord.evaluate(ref, list(ref_labels), np.asarray(est.intervals, dtype=float), list(est.labels))
    return {k: float(v) for k, v in out.items() if k in ALL_METRICS}


def _labels_on_grid(intervals, labels, flags, times):
    import numpy as np

    out, fl = [NO_CHORD] * len(times), [False] * len(times)
    starts = np.array([i[0] for i in intervals])
    ends = np.array([i[1] for i in intervals])
    for k, t in enumerate(times):
        hit = np.nonzero((starts <= t) & (t < ends))[0]
        if hit.size:
            out[k] = labels[hit[0]]
            fl[k] = bool(flags[hit[0]]) if flags else False
    return out, fl


def _same_chord(a: str, b: str) -> bool:
    """Same root and same set of chord tones (the bass note is not compared: bass is scored by the *_inv metrics)."""
    import mir_eval

    if a == NO_CHORD or b == NO_CHORD:
        return a == b
    a, b = a.split("/")[0], b.split("/")[0]  # mir_eval adds a non-chord bass note to the chord tones; compare the chord itself
    (ra, ma, _), (rb, mb, _) = mir_eval.chord.encode(a, reduce_extended_chords=True), mir_eval.chord.encode(b, reduce_extended_chords=True)
    return ra == rb and list(ma) == list(mb)


def frame_analysis(ref_intervals, ref_labels, est: Estimate, top: int = 8) -> tuple[dict | None, list]:
    """Frame-wise (GRID s) look at the estimate: how good is it where it says it is sure vs where it says
    'uncertain', and which reference -> estimate confusions cost the most time."""
    import numpy as np

    end = float(np.max(ref_intervals))
    times = np.arange(GRID / 2, end, GRID)
    ref, _ = _labels_on_grid(ref_intervals, ref_labels, None, times)
    got, flagged = _labels_on_grid(est.intervals, est.labels, est.uncertain, times)
    # only frames where the reference has a chord count: "N" frames are not a chord the decoder could get right
    idx = [i for i, r in enumerate(ref) if r != NO_CHORD]
    if not idx:
        return None, []
    ok = np.array([_same_chord(ref[i], got[i]) for i in idx])
    fl = np.array([flagged[i] for i in idx])
    unc = None
    if est.uncertain:
        n_err = int((~ok).sum())
        unc = {
            "flagged_share": float(fl.mean()),
            "accuracy_unflagged": float(ok[~fl].mean()) if (~fl).any() else None,
            "accuracy_flagged": float(ok[fl].mean()) if fl.any() else None,
            "errors_caught": float((fl & ~ok).sum() / n_err) if n_err else None,  # share of wrong time that is flagged
        }
    wrong = Counter((ref[i], got[i]) for i, good in zip(idx, ok) if not good)
    conf = [(r, g, c * GRID) for (r, g), c in wrong.most_common(top)]
    return unc, conf


def evaluate_song(name: str, ref_intervals, ref_labels, est: Estimate) -> SongResult:
    import numpy as np

    unc, confusions = frame_analysis(ref_intervals, ref_labels, est)
    return SongResult(name, float(np.max(ref_intervals) - np.min(ref_intervals)), score(ref_intervals, ref_labels, est), unc, confusions)


def aggregate(results: list[SongResult]) -> dict:
    """Corpus scores: mean over songs weighted by reference duration."""
    if not results:
        raise ValueError("no results to aggregate")
    total = sum(r.duration for r in results)
    out = {m: sum(r.scores[m] * r.duration for r in results) / total for m in results[0].scores}
    flagged = [r for r in results if r.uncertainty]
    if flagged:
        def wmean(key):
            vals = [(r.uncertainty[key], r.duration) for r in flagged if r.uncertainty.get(key) is not None]
            return sum(v * d for v, d in vals) / sum(d for _, d in vals) if vals else None
        out["uncertainty"] = {k: wmean(k) for k in ("flagged_share", "accuracy_unflagged", "accuracy_flagged", "errors_caught")}
    return out


def _pct(x):
    return "  n/a" if x is None else f"{100 * x:5.1f}"


def format_report(results: list[SongResult], title: str = "Chord evaluation") -> str:
    """Plain-text report: per-song table of the headline metrics, corpus row, uncertainty summary, top confusions."""
    agg = aggregate(results)
    width = max(len(r.name) for r in results + [SongResult("corpus", 0, {})])
    lines = [title, "=" * len(title), "", f"{'song':<{width}}  {'sec':>6}  " + "  ".join(f"{m:>12}" for m in HEADLINE)]
    for r in results:
        lines.append(f"{r.name:<{width}}  {r.duration:6.1f}  " + "  ".join(f"{_pct(r.scores[m]):>12}" for m in HEADLINE))
    lines.append(f"{'CORPUS (duration-weighted)':<{width}}  {sum(r.duration for r in results):6.1f}  "
                 + "  ".join(f"{_pct(agg[m]):>12}" for m in HEADLINE))
    lines += ["", "all values are percentages; *_inv also requires the right bass note; seg = 1 - max(over-, under-segmentation)"]
    unc = agg.get("uncertainty")
    if unc:
        lines += ["", "Uncertain flag (frame-wise, exact root + chord tones; 'wrong' includes frames next to a chord change):",
                  f"  flagged share of time        {_pct(unc['flagged_share'])} %",
                  f"  accuracy where NOT flagged   {_pct(unc['accuracy_unflagged'])} %",
                  f"  accuracy where flagged       {_pct(unc['accuracy_flagged'])} %",
                  f"  wrong time that was flagged  {_pct(unc['errors_caught'])} %"]
    conf = Counter()
    for r in results:
        for ref, got, secs in r.confusions:
            conf[(ref, got)] += secs
    if conf:
        lines += ["", "Largest confusions (reference -> estimate, seconds):"]
        lines += [f"  {ref:<14} -> {got:<14} {secs:6.1f}" for (ref, got), secs in conf.most_common(8)]
    return "\n".join(lines)


def to_json(results: list[SongResult]) -> dict:
    """Machine-readable form of a run (per song + corpus), for tracking accuracy over time."""
    return {
        "songs": [{"name": r.name, "duration": r.duration, "scores": r.scores, "uncertainty": r.uncertainty,
                   "confusions": [list(c) for c in r.confusions]} for r in results],
        "corpus": aggregate(results),
    }
