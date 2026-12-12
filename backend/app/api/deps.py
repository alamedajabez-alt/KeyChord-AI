"""Shared FastAPI dependencies: the authenticated user and the ownership checks.

Identity comes from ONE place: a server-side session looked up from the HttpOnly session cookie.
There is no anonymous mode, no shared user, and nothing the client can send (ids, usernames, headers)
that selects who it is.
"""
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import hash_session_token
from app.db.session import get_db
from app.models import Analysis, AuthSession, Song, User


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime) -> datetime:
    """SQLite hands back naive datetimes; PostgreSQL hands back aware ones. Treat naive as UTC."""
    return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)


def _unauthenticated() -> HTTPException:
    return HTTPException(status_code=401, detail="Not authenticated.", headers={"WWW-Authenticate": "Cookie"})


def load_session(request: Request, db: Session, settings: Settings) -> AuthSession | None:
    """The valid, unexpired session behind this request's cookie, or None. Expired rows are removed."""
    token = request.cookies.get(settings.session_cookie_name)
    if not token or len(token) > 256:
        return None
    session = db.scalar(select(AuthSession).where(AuthSession.token_hash == hash_session_token(token, settings.secret_key)))
    if session is None:
        return None
    now = utcnow()
    if as_utc(session.expires_at) <= now:
        db.delete(session)
        db.flush()
        return None
    # Sliding expiry: an active user stays signed in; the row is only rewritten once half the lifetime is gone.
    ttl = timedelta(days=settings.session_ttl_days)
    if as_utc(session.expires_at) - now < ttl / 2:
        session.expires_at = now + ttl
    return session


def get_current_session(
    request: Request, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)
) -> AuthSession:
    session = load_session(request, db, settings)
    if session is None:
        raise _unauthenticated()
    return session


def get_current_user(
    session: AuthSession = Depends(get_current_session), db: Session = Depends(get_db)
) -> User:
    """The authenticated user. 401 if the request carries no valid session."""
    user = db.get(User, session.user_id)
    if user is None:  # the account was deleted but a session row survived
        raise _unauthenticated()
    return user


def get_owned_song(
    song_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Song:
    """Load a song only if it belongs to the current user.

    Ownership is part of the query, so another user's row is never loaded. A missing song and
    someone else's song produce the same 404, so ids can't be probed for existence.
    """
    song = db.scalar(select(Song).where(Song.id == song_id, Song.user_id == user.id))
    if song is None:
        raise HTTPException(status_code=404, detail="Song not found.")
    return song


def get_owned_analysis(
    analysis_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Analysis:
    """Load an analysis only if its song belongs to the current user (same 404 for missing and foreign)."""
    analysis = db.scalar(
        select(Analysis)
        .join(Song, Song.id == Analysis.song_id)
        .where(Analysis.id == analysis_id, Song.user_id == user.id)
    )
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return analysis
