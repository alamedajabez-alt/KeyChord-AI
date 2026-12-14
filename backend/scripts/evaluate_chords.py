
"""Chord-recognition evaluation with mir_eval.

    cd backend
    python scripts/evaluate_chords.py synthetic                       # synthetic progressions (harness self-check)
    python scripts/evaluate_chords.py songs path/to/folder            # name.mp3 + name.lab pairs: real accuracy
    python scripts/evaluate_chords.py chart-to-lab chart.txt --bpm 74 --offset 1.3 -o song.lab

See evaluation/README.md for the reference format. Needs requirements-audio.txt.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    syn = sub.add_parser("synthetic", help="render synthetic progressions with known chords and score the decoder")
    syn.add_argument("--json", help="also write the results here")
    syn.add_argument("--conditions", help="comma-separated subset, e.g. clean,noise_15dB")
    songs = sub.add_parser("songs", help="score real recordings against verified .lab references")
    songs.add_argument("folder")
    songs.add_argument("--json", help="also write the results here")
    songs.add_argument("--write-estimates", metavar="DIR", help="save the detected chords of every song as .lab files")
    chart = sub.add_parser("chart-to-lab", help="turn an untimed chord chart into a timed .lab reference")
    chart.add_argument("chart")
    chart.add_argument("--bpm", type=float, required=True)
    chart.add_argument("--offset", type=float, default=0.0, help="seconds until bar 1 starts (default 0)")
    chart.add_argument("--beats-per-bar", type=int, default=4)
    chart.add_argument("-o", "--out", required=True)
    args = ap.parse_args(argv)

    try:
        if args.cmd == "chart-to-lab":
            from evaluation.labels import chart_to_lab, write_lab

            intervals, labels = chart_to_lab(Path(args.chart).read_text(encoding="utf-8"), args.bpm, args.offset, args.beats_per_bar)
            write_lab(args.out, intervals, labels)
            print(f"wrote {len(labels)} chords, {intervals[-1][1]:.1f} s -> {args.out}")
            return 0
        from evaluation.harness import format_report, to_json

        if args.cmd == "synthetic":
            from evaluation.synthetic import CONDITIONS, run_synthetic

            conditions = None
            if args.conditions:
                wanted = [c.strip() for c in args.conditions.split(",")]
                unknown = [c for c in wanted if c not in CONDITIONS]
                if unknown:
                    raise ValueError(f"unknown condition(s) {unknown}; choose from {list(CONDITIONS)}")
                conditions = {c: CONDITIONS[c] for c in wanted}
            results, title = run_synthetic(conditions=conditions), "Synthetic progressions (not a real-world accuracy)"
        else:
            from evaluation.songs import run_songs

            results, title = run_songs(args.folder, args.write_estimates), f"Songs in {args.folder}"
    except (ValueError, OSError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    print(format_report(results, title))
    if args.json:
        Path(args.json).write_text(json.dumps(to_json(results), indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

