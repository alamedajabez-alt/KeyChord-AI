
"""Write the synthetic chord library to disk, for listening and for evaluating the chord decoder later.

    python tests/make_signals.py OUT_DIR [--seconds 3]

Produces OUT_DIR/chords/<name>.wav (every root x quality), OUT_DIR/progressions/<name>.wav and
OUT_DIR/manifest.json (what chord sounds when). Nothing generated is committed.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from synth import write_all  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("out_dir")
    parser.add_argument("--seconds", type=float, default=3.0, help="length of each single-chord file")
    args = parser.parse_args()
    manifest = write_all(args.out_dir, seconds=args.seconds)
    print(f"wrote {len(manifest['files'])} files to {args.out_dir}")


if __name__ == "__main__":
    main()

