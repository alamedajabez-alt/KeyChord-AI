"""Password hashing and session-token helpers. Standard library only (no extra dependencies).

Passwords: scrypt with a per-password random salt, stored as
    scrypt$<n>$<r>$<p>$<salt b64>$<hash b64>
so the cost parameters can be raised later and old hashes still verify.

Session tokens: 256 bits from `secrets`. The browser holds the token; the database only ever holds an
HMAC of it (keyed with KEYCHORD_SECRET_KEY), so a leaked database dump cannot be replayed as a cookie.
"""
import base64
import hashlib
import hmac
import secrets

_N, _R, _P = 2**15, 8, 1  # ~32 MiB and ~50-100 ms per hash
_MAXMEM = 128 * 1024 * 1024
_SALT_BYTES = 16
_DKLEN = 32

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128  # bounds the work an attacker can force with a huge "password"


def _b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode("ascii")


def _unb64(text: str) -> bytes:
    return base64.b64decode(text.encode("ascii"), validate=True)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(_SALT_BYTES)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=_N, r=_R, p=_P, maxmem=_MAXMEM, dklen=_DKLEN)
    return f"scrypt${_N}${_R}${_P}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str) -> bool:
    """True only for a well-formed scrypt hash that matches. Anything else (including the legacy '!'
    placeholder that can never match) returns False instead of raising."""
    try:
        scheme, n, r, p, salt_b64, hash_b64 = stored.split("$")
        if scheme != "scrypt":
            return False
        salt, expected = _unb64(salt_b64), _unb64(hash_b64)
        actual = hashlib.scrypt(
            password.encode("utf-8"), salt=salt, n=int(n), r=int(r), p=int(p), maxmem=_MAXMEM, dklen=len(expected)
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


# A real hash of a random value, verified against when the email is unknown so that "no such account"
# and "wrong password" take the same time (no account enumeration through response timing).
_DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def burn_password_check(password: str) -> None:
    verify_password(password, _DUMMY_HASH)


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_session_token(token: str, secret_key: str) -> str:
    return hmac.new(secret_key.encode("utf-8"), token.encode("utf-8"), hashlib.sha256).hexdigest()
