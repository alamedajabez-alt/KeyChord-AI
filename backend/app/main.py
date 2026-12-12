
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.middleware import MaxBodySizeMiddleware, PrivateResponseMiddleware
from app.api.routes import analyses, auth, health, songs
from app.core.config import get_settings
from app.core.logging import configure_logging

settings = get_settings()
configure_logging()
log = logging.getLogger("keychord")

MULTIPART_OVERHEAD_BYTES = 1024 * 1024  # boundaries + headers around the file part
API_PREFIX = "/api"
UPLOAD_PATH = f"{API_PREFIX}{songs.router.prefix}/upload"  # derived, so renaming the router cannot silently unguard it


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Authentication is always on. No shared dev user is created: every account is registered and verified.
    yield


app = FastAPI(
    title="KeyChord AI API",
    version="0.1.0",
    description="Chord and note transcription for keyboard players.",
    lifespan=lifespan,
    # Interactive API docs are a development aid; don't publish the API map in production.
    docs_url=None if settings.env == "production" else "/docs",
    redoc_url=None if settings.env == "production" else "/redoc",
    openapi_url=None if settings.env == "production" else "/openapi.json",
)


@app.get("/")
def root():
    return {
        "name": "KeyChord AI API",
        "status": "online",
        "message": "Backend is running successfully."
    }

# Order matters: the LAST middleware added is the OUTERMOST. The size guard is added first so
# CORS wraps it and its 413 responses still carry CORS headers (otherwise browsers hide the error).
app.add_middleware(
    MaxBodySizeMiddleware,
    path=UPLOAD_PATH,
    max_bytes=settings.max_upload_bytes + MULTIPART_OVERHEAD_BYTES,
    message=f"File is larger than {settings.max_upload_mb} MB.",
)
app.add_middleware(PrivateResponseMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,  # explicit origins only (never "*"), required for credentialed requests
    allow_credentials=True,                   # lets a separately hosted frontend send the session cookie
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Range", "Accept-Ranges", "Content-Length"],
)
app.include_router(health.router, prefix=API_PREFIX)
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(songs.router, prefix=API_PREFIX)
app.include_router(analyses.router, prefix=API_PREFIX)
log.info("KeyChord AI API started (env=%s)", settings.env)

