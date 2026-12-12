# Authentication and data isolation

## How it works
- **Accounts:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/logout-all`, `GET /api/auth/me`.
- **Passwords** are stored only as salted scrypt hashes (`users.password_hash`).
- **Sessions** are server-side rows in `auth_sessions`. The browser gets an opaque random token in an
  `HttpOnly`, `SameSite=Lax` cookie (`Secure` outside development). The database stores only an HMAC of the
  token (keyed by `KEYCHORD_SECRET_KEY`). Logging out deletes the row, so the cookie is dead immediately.
- **Every** data route depends on `get_current_user`; song and analysis routes additionally use
  `get_owned_song` / `get_owned_analysis`, which put `Song.user_id == current user` in the SQL query and answer
  404 for both "missing" and "someone else's". Audio streaming, deletion, analysis start and analysis results all go through them.
- The worker never takes a user id from a client: a job is an `analyses` row, its audio is found through its own
  song row (`songs/<uuid>/original.<ext>`, a server-generated key), and results are written back to that row only.
- The frontend never decides identity. It asks `GET /api/auth/me`; a 401 anywhere sends the user to `/login`.

## Songs uploaded before authentication existed
They belong to the retired shared dev user (`dev@keychord.local`, unusable password). They are kept, but nobody can see them.
If they are yours: register an account, then
`python scripts/claim_legacy_songs.py you@example.com` (dry run) and add `--apply` to move them.

## Tests
`backend/tests/test_auth_isolation.py` simulates separate browsers and covers cross-user listing, direct access, audio,
deletion, analyses, anonymous access, logout/login switching, concurrent uploads and a sweep of every route in the app.
