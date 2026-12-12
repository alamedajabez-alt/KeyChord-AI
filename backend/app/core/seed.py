"""Identity of the retired shared development user.

Older versions ran with authentication switched off and gave EVERY visitor the same seeded user, so all
songs uploaded back then belong to this account. It is no longer created or used for requests, and its
password hash ('!') can never verify, so nobody can log in as it. The rows are kept (nothing is deleted);
scripts/claim_legacy_songs.py moves them to a real account.
"""
import uuid

LEGACY_USER_ID = uuid.UUID("00000000-0000-4000-8000-000000000001")
LEGACY_USER_EMAIL = "dev@keychord.local"
