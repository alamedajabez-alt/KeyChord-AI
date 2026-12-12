"""Security tests: real accounts, and complete isolation of every user's songs, audio and analyses.

Two (or more) different people are simulated with separate TestClient objects. Each has its own cookie jar,
exactly like two different browsers or devices: nothing is shared between them except the server.
"""
import io
import struct
import uuid
import wave
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from types import SimpleNamespace

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker

from app.api.deps import utcnow
from app.api.routes import auth as auth_routes
from app.core.config import Settings, get_settings
from app.core.security import hash_password, hash_session_token, verify_password
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models import Analysis, AuthSession, DetectedChord, Song, User
from app.storage import get_storage
from app.storage.local import LocalStorage
from app.worker import queue

COOKIE = "keychord_session"
PASSWORD = "correct horse battery"


@compiles(JSONB, "sqlite")
def _jsonb_as_json(type_, compiler, **kw):
    return "JSON"


def make_wav(seconds: float, rate: int = 8000, fill: int = 0x80) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(1)
        w.setframerate(rate)
        w.writeframes(bytes([fill]) * int(seconds * rate))
    return buf.getvalue()


@pytest.fixture
def world(tmp_path):
    """One server (file-backed SQLite so threads get their own connections) and a helper to open new browsers."""
    engine = create_engine(f"sqlite:///{tmp_path / 'db.sqlite'}", connect_args={"check_same_thread": False, "timeout": 30})
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def override_db():
        db = Session()
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    storage = LocalStorage(tmp_path / "storage")
    settings = Settings(env="development", max_upload_mb=1, max_duration_seconds=30)
    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_storage] = lambda: storage
    app.dependency_overrides[get_settings] = lambda: settings
    auth_routes.reset_throttle()

    def browser(base_url: str = "http://testserver") -> TestClient:
        return TestClient(app, base_url=base_url)

    yield SimpleNamespace(browser=browser, Session=Session, storage=storage, settings=settings)
    app.dependency_overrides.clear()


def signup(client: TestClient, name: str, email: str, password: str = PASSWORD):
    r = client.post("/api/auth/register", json={"name": name, "email": email, "password": password})
    assert r.status_code == 201, r.text
    return r.json()


def login(client: TestClient, email: str, password: str = PASSWORD):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def upload(client: TestClient, data: bytes, name: str = "song.wav"):
    return client.post("/api/songs/upload", files={"file": (name, data, "audio/wav")})


@pytest.fixture
def two_users(world):
    alice, bob = world.browser(), world.browser()
    a = signup(alice, "Alice", "alice@example.com")
    b = signup(bob, "Bob", "bob@example.com")
    return SimpleNamespace(alice=alice, bob=bob, alice_id=a["id"], bob_id=b["id"], world=world)


def make_completed_analysis(world, song_id, chord_name: str, tempo: float) -> uuid.UUID:
    with world.Session() as db:
        a = Analysis(song_id=uuid.UUID(song_id), status="completed", progress=1.0, analysis_version="t", params={}, tempo=tempo)
        db.add(a)
        db.flush()
        db.add(DetectedChord(analysis_id=a.id, chord_name=chord_name, root_note="C", chord_quality="maj",
                             start_time=0.0, end_time=1.0, confidence=0.9))
        db.commit()
        return a.id


# ====================================================================================================
# The ten scenarios from the security brief
# ====================================================================================================

def test_01_user_one_uploads_and_sees_their_audio(two_users):
    r = upload(two_users.alice, make_wav(2), "alice-take.wav")
    assert r.status_code == 201, r.text
    listed = two_users.alice.get("/api/songs").json()
    assert [s["original_filename"] for s in listed] == ["alice-take.wav"]
    assert two_users.alice.get(f"/api/songs/{r.json()['id']}").status_code == 200


def test_02_user_two_does_not_see_user_ones_audio_in_library_or_dashboard(two_users):
    alice_song = upload(two_users.alice, make_wav(2), "alice-take.wav").json()["id"]
    # The Library and Dashboard pages both load their data from GET /api/songs.
    assert two_users.bob.get("/api/songs").json() == []
    assert alice_song not in two_users.bob.get("/api/songs?limit=200").text
    assert alice_song not in two_users.bob.get("/api/songs?limit=200&offset=0").text


def test_03_user_two_uploads_their_own_audio_and_sees_only_that(two_users):
    alice_song = upload(two_users.alice, make_wav(2), "alice-take.wav").json()["id"]
    bob_song = upload(two_users.bob, make_wav(3), "bob-take.wav").json()["id"]
    assert [s["id"] for s in two_users.bob.get("/api/songs").json()] == [bob_song]
    assert [s["id"] for s in two_users.alice.get("/api/songs").json()] == [alice_song]


def test_04_user_two_cannot_reach_user_ones_song_through_the_direct_api(two_users):
    sid = upload(two_users.alice, make_wav(2)).json()["id"]
    assert two_users.bob.get(f"/api/songs/{sid}").status_code == 404
    assert two_users.bob.get(f"/api/songs/{sid}/analysis").status_code == 404
    assert two_users.bob.post(f"/api/songs/{sid}/analyze").status_code == 404
    # ...and that attempt must not have queued anything against Alice's song.
    with two_users.world.Session() as db:
        assert db.scalars(select(Analysis)).all() == []
    # Same answer as for an id that never existed, so ids cannot be probed.
    missing = two_users.bob.get(f"/api/songs/{uuid.uuid4()}")
    assert two_users.bob.get(f"/api/songs/{sid}").json() == missing.json()


def test_05_user_two_cannot_play_or_download_user_ones_audio(two_users):
    sid = upload(two_users.alice, make_wav(2)).json()["id"]
    assert two_users.alice.get(f"/api/songs/{sid}/audio").status_code == 200
    for headers in ({}, {"Range": "bytes=0-99"}):
        assert two_users.bob.get(f"/api/songs/{sid}/audio", headers=headers).status_code == 404
    assert two_users.bob.head(f"/api/songs/{sid}/audio").status_code == 404


def test_06_user_two_cannot_delete_user_ones_audio(two_users):
    sid = upload(two_users.alice, make_wav(2)).json()["id"]
    assert two_users.bob.delete(f"/api/songs/{sid}").status_code == 404
    assert two_users.alice.get(f"/api/songs/{sid}").status_code == 200  # still there
    assert len([p for p in two_users.world.storage.root.rglob("original.*")]) == 1  # file untouched


def test_07_user_two_cannot_read_user_ones_analysis_results(two_users):
    sid = upload(two_users.alice, make_wav(2)).json()["id"]
    aid = make_completed_analysis(two_users.world, sid, "Cmaj7", 120.0)
    assert two_users.alice.get(f"/api/analyses/{aid}").status_code == 200
    assert two_users.alice.get(f"/api/analyses/{aid}/chords").json()[0]["chord_name"] == "Cmaj7"
    for suffix in ("", "/chords", "/notes"):
        assert two_users.bob.get(f"/api/analyses/{aid}{suffix}").status_code == 404


PROTECTED_REQUESTS = [
    ("get", "/api/songs"),
    ("post", "/api/songs/upload"),
    ("get", "/api/songs/{song}"),
    ("delete", "/api/songs/{song}"),
    ("get", "/api/songs/{song}/audio"),
    ("head", "/api/songs/{song}/audio"),
    ("post", "/api/songs/{song}/analyze"),
    ("get", "/api/songs/{song}/analysis"),
    ("get", "/api/analyses/{analysis}"),
    ("get", "/api/analyses/{analysis}/chords"),
    ("get", "/api/analyses/{analysis}/notes"),
    ("get", "/api/auth/me"),
    ("post", "/api/auth/logout-all"),
]


def test_08_unauthenticated_visitors_cannot_access_protected_data(two_users):
    sid = upload(two_users.alice, make_wav(2)).json()["id"]
    aid = make_completed_analysis(two_users.world, sid, "Cmaj7", 120.0)
    anonymous = two_users.world.browser()  # no cookie at all
    for method, path in PROTECTED_REQUESTS:
        url = path.format(song=sid, analysis=aid)
        r = getattr(anonymous, method)(url)
        assert r.status_code == 401, f"{method.upper()} {url} -> {r.status_code}"
        assert "Cmaj7" not in r.text and "song.wav" not in r.text
    # a made-up or truncated cookie is no better than none
    for bogus in ("garbage", "x" * 300, ""):
        r = anonymous.get("/api/songs", headers={"Cookie": f"{COOKIE}={bogus}"})
        assert r.status_code == 401


def test_09_logging_out_and_into_another_account_does_not_expose_the_previous_songs(two_users):
    alice_song = upload(two_users.alice, make_wav(2), "alice-take.wav").json()["id"]
    shared_browser = two_users.world.browser()          # one physical browser...
    assert login(shared_browser, "alice@example.com").status_code == 200
    assert [s["id"] for s in shared_browser.get("/api/songs").json()] == [alice_song]
    old_cookie = shared_browser.cookies.get(COOKIE)

    assert shared_browser.post("/api/auth/logout").status_code == 204
    assert shared_browser.get("/api/songs").status_code == 401           # logged out
    assert shared_browser.get("/api/auth/me").status_code == 401

    assert login(shared_browser, "bob@example.com").status_code == 200   # ...now Bob uses it
    assert shared_browser.get("/api/songs").json() == []
    assert shared_browser.get(f"/api/songs/{alice_song}").status_code == 404
    assert shared_browser.get(f"/api/songs/{alice_song}/audio").status_code == 404

    # Alice's old cookie, replayed by anyone, is dead on the server: logout is not just "forget it in the browser".
    replay = two_users.world.browser()
    assert replay.get("/api/songs", headers={"Cookie": f"{COOKIE}={old_cookie}"}).status_code == 401


def test_10_simultaneous_uploads_and_analyses_by_two_users_never_mix(two_users):
    """Both users upload files with the SAME filename at the same moment, then both analyses run through the
    real queue. Every file, song row and result must stay with the person who created it."""
    storage = two_users.world.storage
    payloads = {"alice": [make_wav(1 + i % 3, fill=0x20 + i) for i in range(6)],
                "bob": [make_wav(1 + i % 3, fill=0xC0 + i) for i in range(6)]}
    clients = {"alice": two_users.alice, "bob": two_users.bob}

    def do_upload(job):
        who, data = job
        r = upload(clients[who], data, "take.wav")  # identical filename on purpose
        assert r.status_code == 201, r.text
        return who, r.json()["id"], data

    jobs = [(who, data) for pair in zip(payloads["alice"], payloads["bob"]) for who, data in zip(("alice", "bob"), pair)]
    with ThreadPoolExecutor(max_workers=8) as pool:
        uploaded = list(pool.map(do_upload, jobs))

    ids = {"alice": {sid for who, sid, _ in uploaded if who == "alice"}, "bob": {sid for who, sid, _ in uploaded if who == "bob"}}
    assert len(ids["alice"]) == len(ids["bob"]) == 6 and not ids["alice"] & ids["bob"]
    for who, client in clients.items():
        assert {s["id"] for s in client.get("/api/songs?limit=200").json()} == ids[who]
    # Each stored file is byte-for-byte what its owner uploaded, even with identical filenames.
    for who, sid, data in uploaded:
        assert clients[who].get(f"/api/songs/{sid}/audio").content == data
    keys = [p for p in storage.root.rglob("original.wav")]
    assert len(keys) == 12 and len({str(k) for k in keys}) == 12

    # Start analyses concurrently, then let the real queue/worker code process them.
    def start(job):
        who, sid, _ = job
        r = clients[who].post(f"/api/songs/{sid}/analyze")
        assert r.status_code == 202, r.text
        return who, sid, r.json()["analysis_id"]

    with ThreadPoolExecutor(max_workers=8) as pool:
        started = list(pool.map(start, uploaded))

    data_by_song = {sid: data for _, sid, data in uploaded}
    with two_users.world.Session() as db:
        while (claim := queue.claim_next(db)) is not None:
            # The job carries ITS song's storage key, and the "pipeline" reads that very file...
            audio = storage.open(claim.storage_key).read()
            assert audio == data_by_song[str(claim.song_id)]
            result = {"estimated_key": "C major", "key_confidence": 0.9, "alternative_keys": [], "tempo": float(audio[-1]),
                      "chords": [{"chord_name": f"X{audio[-1]}", "root_note": "C", "chord_quality": "maj",
                                  "start_time": 0.0, "end_time": 1.0, "confidence": 0.9}], "notes": []}
            assert queue.complete(db, claim, result)

    # ...and each user gets back only the results computed from their own audio.
    for who, sid, aid in started:
        client, other = clients[who], clients["bob" if who == "alice" else "alice"]
        marker = data_by_song[sid][-1]
        body = client.get(f"/api/analyses/{aid}").json()
        assert body["status"] == "completed" and body["tempo"] == float(marker)
        assert client.get(f"/api/analyses/{aid}/chords").json()[0]["chord_name"] == f"X{marker}"
        assert other.get(f"/api/analyses/{aid}").status_code == 404
        assert other.get(f"/api/analyses/{aid}/chords").status_code == 404


# ====================================================================================================
# Authentication itself
# ====================================================================================================

def _all_routes():
    """(path, methods) for every route, including those inside included routers. Newer FastAPI wraps included
    routers lazily instead of flattening them into app.routes, so look inside the wrapper when there is one."""
    for route in app.routes:
        inner = getattr(route, "original_router", None)
        if inner is not None:
            prefix = getattr(getattr(route, "include_context", None), "prefix", "") or ""
            for sub in inner.routes:
                if getattr(sub, "methods", None):
                    yield prefix + sub.path, sub.methods
        elif getattr(route, "methods", None):
            yield route.path, route.methods


def test_every_route_requires_a_session_unless_explicitly_public(two_users):
    """Walks the real route table, so a NEW endpoint added later without authentication fails this test."""
    public = {
        ("GET", "/"), ("GET", "/api/health"), ("GET", "/api/health/db"),
        ("POST", "/api/auth/register"), ("POST", "/api/auth/login"), ("POST", "/api/auth/logout"),
    }
    docs_paths = {"/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc"}  # schema only, no user data
    anonymous = two_users.world.browser()
    sid, aid = str(uuid.uuid4()), str(uuid.uuid4())
    checked = 0
    for path, methods in _all_routes():
        for method in methods - {"OPTIONS"}:
            if (method, path) in public or path in docs_paths:
                continue
            url = path.replace("{song_id}", sid).replace("{analysis_id}", aid)
            r = anonymous.request(method, url)
            assert r.status_code == 401, f"{method} {path} answered {r.status_code} without a session"
            checked += 1
    assert checked >= 12  # the sweep really covered the API (a silent 0 would make this test worthless)


def test_passwords_are_stored_as_salted_hashes_and_sessions_as_hmacs(two_users):
    with two_users.world.Session() as db:
        users = {u.email: u for u in db.scalars(select(User))}
        assert users["alice@example.com"].password_hash.startswith("scrypt$")
        assert PASSWORD not in users["alice@example.com"].password_hash
        # same password, different salt -> different stored value
        assert users["alice@example.com"].password_hash != users["bob@example.com"].password_hash
        assert verify_password(PASSWORD, users["alice@example.com"].password_hash)
        assert not verify_password("wrong password", users["alice@example.com"].password_hash)
        token = two_users.alice.cookies.get(COOKIE)
        stored = db.scalars(select(AuthSession.token_hash)).all()
        assert token not in stored and hash_session_token(token, two_users.world.settings.secret_key) in stored


def test_the_api_never_returns_password_hashes(two_users):
    me = two_users.alice.get("/api/auth/me").json()
    assert set(me) == {"id", "name", "email"} and me["id"] == two_users.alice_id
    assert "scrypt" not in two_users.alice.get("/api/auth/me").text


def test_session_cookie_flags(world):
    r = world.browser().post("/api/auth/register", json={"name": "A", "email": "a@example.com", "password": PASSWORD})
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie and "path=/" in cookie and "max-age=" in cookie
    assert "secure" not in cookie  # development over plain http only
    assert r.headers["cache-control"] == "no-store"

    prod = Settings(env="production", secret_key="s" * 48)
    app.dependency_overrides[get_settings] = lambda: prod
    r = world.browser("https://testserver").post(
        "/api/auth/register", json={"name": "B", "email": "b@example.com", "password": PASSWORD})
    assert "secure" in r.headers["set-cookie"].lower()


def test_wrong_password_and_unknown_email_look_identical(two_users):
    anonymous = two_users.world.browser()
    wrong = login(anonymous, "alice@example.com", "not the password")
    unknown = login(anonymous, "nobody@example.com", "not the password")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    assert COOKIE not in wrong.cookies


def test_email_is_unique_case_insensitively_and_input_is_validated(world):
    signup(world.browser(), "A", "Same@Example.com")
    assert world.browser().post("/api/auth/register", json={"name": "B", "email": "same@example.COM", "password": PASSWORD}).status_code == 409
    for bad in ({"name": "B", "email": "not-an-email", "password": PASSWORD},
                {"name": "B", "email": "b@example.com", "password": "short"},
                {"name": "  ", "email": "b@example.com", "password": PASSWORD},
                {"name": "B", "email": "b@example.com", "password": "x" * 500}):
        assert world.browser().post("/api/auth/register", json=bad).status_code == 422


def test_legacy_shared_dev_user_cannot_be_logged_into(world):
    with world.Session() as db:
        db.add(User(id=uuid.UUID("00000000-0000-4000-8000-000000000001"), name="Dev User",
                    email="dev@keychord.local", password_hash="!"))
        db.commit()
    for pw in ("!", "", "password", "dev"):
        assert login(world.browser(), "dev@keychord.local", pw or "x").status_code == 401
    assert not verify_password("!", "!")


def test_client_cannot_choose_its_identity(two_users):
    sid = upload(two_users.alice, make_wav(2)).json()["id"]
    bob = two_users.bob
    spoof = {"X-User-Id": two_users.alice_id, "X-Forwarded-User": "alice@example.com", "Authorization": f"Bearer {two_users.alice_id}"}
    assert bob.get("/api/songs", headers=spoof).json() == []
    assert bob.get(f"/api/songs?user_id={two_users.alice_id}").json() == []
    assert bob.get(f"/api/songs/{sid}", headers=spoof).status_code == 404
    assert bob.get("/api/auth/me", headers=spoof).json()["email"] == "bob@example.com"
    # a cookie value that is just Alice's user id is meaningless
    stranger = two_users.world.browser()
    assert stranger.get("/api/songs", headers={"Cookie": f"{COOKIE}={two_users.alice_id}"}).status_code == 401


def test_expired_sessions_are_rejected_and_active_ones_slide_forward(two_users):
    with two_users.world.Session() as db:
        session = db.scalars(select(AuthSession).where(AuthSession.user_id == uuid.UUID(two_users.alice_id))).one()
        session.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
    assert two_users.alice.get("/api/songs").status_code == 401
    assert two_users.alice.get("/api/auth/me").status_code == 401

    assert login(two_users.alice, "alice@example.com").status_code == 200
    with two_users.world.Session() as db:
        session = db.scalars(select(AuthSession).where(AuthSession.user_id == uuid.UUID(two_users.alice_id))).one()
        session.expires_at = utcnow() + timedelta(days=1)  # well under half the lifetime left
        db.commit()
    assert two_users.alice.get("/api/songs").status_code == 200
    with two_users.world.Session() as db:
        refreshed = db.scalars(select(AuthSession).where(AuthSession.user_id == uuid.UUID(two_users.alice_id))).one()
        remaining = refreshed.expires_at if refreshed.expires_at.tzinfo else refreshed.expires_at.replace(tzinfo=utcnow().tzinfo)
        assert remaining - utcnow() > timedelta(days=20)


def test_each_login_gets_a_fresh_token_and_logout_all_ends_every_device(two_users):
    phone, laptop = two_users.world.browser(), two_users.world.browser()
    assert login(phone, "alice@example.com").status_code == 200
    assert login(laptop, "alice@example.com").status_code == 200
    assert phone.cookies.get(COOKIE) != laptop.cookies.get(COOKIE)
    assert phone.get("/api/songs").status_code == laptop.get("/api/songs").status_code == 200
    assert phone.post("/api/auth/logout-all").status_code == 204
    assert phone.get("/api/songs").status_code == 401
    assert laptop.get("/api/songs").status_code == 401
    assert two_users.bob.get("/api/songs").status_code == 200  # other accounts unaffected


def test_logging_in_replaces_the_previous_account_in_the_same_browser(two_users):
    browser = two_users.world.browser()
    assert login(browser, "alice@example.com").status_code == 200
    first = browser.cookies.get(COOKIE)
    assert login(browser, "bob@example.com").status_code == 200
    assert browser.get("/api/auth/me").json()["email"] == "bob@example.com"
    stale = two_users.world.browser()
    assert stale.get("/api/songs", headers={"Cookie": f"{COOKIE}={first}"}).status_code == 401  # old session was ended


def test_repeated_failures_are_throttled_and_do_not_lock_other_people_out(two_users):
    attacker = two_users.world.browser()
    codes = [login(attacker, "alice@example.com", f"guess {i}").status_code for i in range(auth_routes.MAX_FAILURES + 2)]
    assert codes[: auth_routes.MAX_FAILURES] == [401] * auth_routes.MAX_FAILURES and codes[-1] == 429
    assert login(attacker, "alice@example.com").status_code == 429       # even the right password waits
    assert login(attacker, "bob@example.com").status_code == 200         # a different account is unaffected


def test_registration_can_be_closed(world):
    app.dependency_overrides[get_settings] = lambda: Settings(env="development", registration_open=False)
    r = world.browser().post("/api/auth/register", json={"name": "A", "email": "a@example.com", "password": PASSWORD})
    assert r.status_code == 403


def test_api_responses_are_marked_private_and_audio_is_revalidated(two_users):
    sid = upload(two_users.alice, make_wav(2)).json()["id"]
    listing = two_users.alice.get("/api/songs")
    assert "no-store" in listing.headers["cache-control"] and "Cookie" in listing.headers["vary"]
    audio = two_users.alice.get(f"/api/songs/{sid}/audio")
    assert "private" in audio.headers["cache-control"] and "max-age" not in audio.headers["cache-control"]


def test_identical_filenames_stay_in_separate_files_and_deleting_one_keeps_the_other(two_users):
    a = upload(two_users.alice, make_wav(1, fill=0x30), "same.wav").json()["id"]
    b = upload(two_users.bob, make_wav(1, fill=0x90), "same.wav").json()["id"]
    assert a != b
    with two_users.world.Session() as db:
        rows = {str(s.id): s for s in db.scalars(select(Song))}
        assert rows[a].user_id == uuid.UUID(two_users.alice_id) and rows[b].user_id == uuid.UUID(two_users.bob_id)
        assert rows[a].storage_path != rows[b].storage_path
    assert two_users.alice.delete(f"/api/songs/{a}").status_code == 204
    assert two_users.bob.get(f"/api/songs/{b}/audio").content == make_wav(1, fill=0x90)


def test_deleted_song_takes_its_analyses_with_it_and_stays_unreachable(two_users):
    sid = upload(two_users.alice, make_wav(2)).json()["id"]
    aid = make_completed_analysis(two_users.world, sid, "Gm", 100.0)
    assert two_users.alice.delete(f"/api/songs/{sid}").status_code == 204
    assert two_users.alice.get(f"/api/analyses/{aid}").status_code == 404
    assert two_users.bob.get(f"/api/analyses/{aid}").status_code == 404
