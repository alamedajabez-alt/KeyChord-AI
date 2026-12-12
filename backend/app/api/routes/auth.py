"""Registration, login, logout and "who am I". All other routes depend on the session created here."""
import logging
import time
from collections import defaultdict, deque
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, load_session, utcnow
from app.core.config import Settings, get_settings
from app.core.security import (
    burn_password_check,
    hash_password,
    hash_session_token,
    new_session_token,
    verify_password,
)
from app.db.session import get_db
from app.models import AuthSession, User
from app.schemas.auth import LoginIn, RegisterIn, UserOut

log = logging.getLogger("keychord.auth")
router = APIRouter(prefix="/auth", tags=["auth"])

# Brute-force guard: at most MAX_FAILURES failed sign-ins per (client address, email) per window.
# In-process, so it is per server instance: a first line of defence, not a substitute for edge rate limiting.
MAX_FAILURES = 8
WINDOW_SECONDS = 15 * 60
_failures: dict[str, deque[float]] = defaultdict(deque)


def _throttle_key(request: Request, email: str) -> str:
    host = request.client.host if request.client else "unknown"
    return f"{host}|{email}"


def _check_not_throttled(key: str) -> None:
    attempts = _failures[key]
    cutoff = time.monotonic() - WINDOW_SECONDS
    while attempts and attempts[0] < cutoff:
        attempts.popleft()
    if len(attempts) >= MAX_FAILURES:
        raise HTTPException(status_code=429, detail="Too many failed attempts. Try again in a few minutes.", headers={"Retry-After": str(WINDOW_SECONDS)})


def reset_throttle() -> None:
    """Test hook."""
    _failures.clear()


def _start_session(response: Response, db: Session, user: User, settings: Settings) -> None:
    token = new_session_token()
    ttl = timedelta(days=settings.session_ttl_days)
    db.execute(delete(AuthSession).where(AuthSession.expires_at < utcnow()), execution_options={"synchronize_session": False})  # housekeeping
    db.add(AuthSession(user_id=user.id, token_hash=hash_session_token(token, settings.secret_key), expires_at=utcnow() + ttl))
    # Commit BEFORE the cookie is handed out: the browser's very next request must already find the session.
    db.commit()
    response.set_cookie(
        settings.session_cookie_name,
        token,
        max_age=int(ttl.total_seconds()),  # persistent login: survives closing the browser
        httponly=True,                      # not readable from JavaScript, so XSS cannot steal it
        secure=settings.cookie_secure,
        samesite="lax",                     # not sent on cross-site POSTs (CSRF)
        path="/",
    )


def _clear_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(settings.session_cookie_name, path="/", secure=settings.cookie_secure, httponly=True, samesite="lax")


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


@router.post("/register", response_model=UserOut, status_code=201)
def register(
    body: RegisterIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User:
    _no_store(response)
    if not settings.registration_open:
        raise HTTPException(status_code=403, detail="Registration is closed.")
    if db.scalar(select(User.id).where(User.email == body.email)) is not None:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    user = User(name=body.name, email=body.email, password_hash=hash_password(body.password))
    try:
        with db.begin_nested():
            db.add(user)
        db.flush()
    except IntegrityError:  # lost a race with a concurrent sign-up for the same email
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    # A browser that was signed in as someone else must not stay signed in as them.
    _end_current_session(request, db, settings)
    _start_session(response, db, user, settings)
    return user


@router.post("/login", response_model=UserOut)
def login(
    body: LoginIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User:
    _no_store(response)
    key = _throttle_key(request, body.email)
    _check_not_throttled(key)

    user = db.scalar(select(User).where(User.email == body.email))
    if user is None:
        burn_password_check(body.password)
        ok = False
    else:
        ok = verify_password(body.password, user.password_hash)
    if not ok or user is None:
        _failures[key].append(time.monotonic())
        # Same message and status for "no such account" and "wrong password".
        raise HTTPException(status_code=401, detail="Incorrect email or password.")

    _failures.pop(key, None)
    _end_current_session(request, db, settings)  # always issue a fresh token on login (no session fixation)
    _start_session(response, db, user, settings)
    return user


@router.post("/logout", status_code=204)
def logout(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Delete the server-side session (so the cookie is dead even if someone kept a copy) and clear the cookie."""
    _end_current_session(request, db, settings)
    db.commit()
    response = Response(status_code=204)
    _clear_cookie(response, settings)
    _no_store(response)
    return response


@router.post("/logout-all", status_code=204)
def logout_everywhere(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Sign this account out of every browser and device."""
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id), execution_options={"synchronize_session": False})
    db.commit()
    response = Response(status_code=204)
    _clear_cookie(response, settings)
    _no_store(response)
    return response


@router.get("/me", response_model=UserOut)
def me(response: Response, user: User = Depends(get_current_user)) -> User:
    _no_store(response)
    return user


def _end_current_session(request: Request, db: Session, settings: Settings) -> None:
    session = load_session(request, db, settings)
    if session is not None:
        db.delete(session)
        db.flush()
