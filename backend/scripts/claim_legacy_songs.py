"""Move songs left over from the old shared dev user to a real account.

Before authentication existed, every visitor was the same dev user, so any songs uploaded back then are
owned by it. Nothing is deleted automatically. Run this once, naming the account that should own them:

    cd backend && python scripts/claim_legacy_songs.py you@example.com            # dry run: shows what would move
    cd backend && python scripts/claim_legacy_songs.py you@example.com --apply    # actually moves them

Only do this if those songs are yours. If they belong to several different people there is no way to tell
them apart, so leave them (they stay invisible to everyone) or delete them.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import func, select, update  # noqa: E402

from app.core.seed import LEGACY_USER_ID  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models import Song, User  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("email", help="email of the registered account that should receive the songs")
    parser.add_argument("--apply", action="store_true", help="perform the move (default is a dry run)")
    args = parser.parse_args()

    with SessionLocal() as db:
        target = db.scalar(select(User).where(User.email == args.email.strip().lower()))
        if target is None:
            print(f"No account with email {args.email!r}. Register it in the app first.")
            return 1
        if target.id == LEGACY_USER_ID:
            print("That is the legacy account itself.")
            return 1
        count = db.scalar(select(func.count()).select_from(Song).where(Song.user_id == LEGACY_USER_ID)) or 0
        print(f"{count} legacy song(s) would move to {target.email}.")
        if not args.apply:
            print("Dry run only. Re-run with --apply to move them.")
            return 0
        db.execute(update(Song).where(Song.user_id == LEGACY_USER_ID).values(user_id=target.id))
        db.commit()
        print("Done.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
