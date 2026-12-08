"""Start the API with:  uvicorn app.main:app --reload --port 8000"""
from contextlib import asynccontextmanager
import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import router
from app.config import get_settings
from app.models import db
from app.safety.security import RequestGuardMiddleware, SecurityHeadersMiddleware

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db(get_settings().db_path)  # creates tables if they don't exist yet
    yield


app = FastAPI(
    title="Amulya API",
    version="0.1.0",
    lifespan=lifespan,
    docs_url=None,   # Disable Swagger UI in production to avoid endpoint discovery
    redoc_url=None,  # Disable ReDoc documentation exposure
)

# 1. Security Headers & Anti-Clickjacking Middleware
app.add_middleware(SecurityHeadersMiddleware)

# 2. DoS Request Body Size & Rate Limiter Guard
app.add_middleware(RequestGuardMiddleware)

# 3. Hardened CORS: allow localhost, local Wi-Fi IP, and Render deployment domain (block arbitrary websites)
SAFE_ORIGIN_REGEX = (
    r"^(https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?|"
    r"https://[a-zA-Z0-9-]+\.onrender\.com)$"
)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=SAFE_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Requested-With"],
)

# 4. Global Exception Shield: Prevents internal tracebacks, paths, or DB errors leaking to clients
@app.exception_handler(Exception)
async def global_exception_shield(request: Request, exc: Exception):
    logger.error(f"Internal unhandled error: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": "A secure internal error occurred. Please try again later."},
    )


app.include_router(router)

# 5. Hardened Static File Serving with Directory Traversal Immunity
FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        if full_path.startswith("api"):
            raise HTTPException(status_code=404, detail="Not found")

        # Block directory traversal attempts or relative escapes
        if ".." in full_path or full_path.startswith("/") or full_path.startswith("\\"):
            raise HTTPException(status_code=403, detail="Access denied")

        # Block direct access to sensitive extensions
        FORBIDDEN_EXTENSIONS = {".env", ".db", ".py", ".pyc", ".git", ".yml", ".yaml", ".sh", ".bat", ".md", ".json"}
        if any(full_path.lower().endswith(ext) for ext in FORBIDDEN_EXTENSIONS):
            raise HTTPException(status_code=404, detail="File not found")

        dist_resolved = FRONTEND_DIST.resolve()
        try:
            target_file = (FRONTEND_DIST / full_path).resolve()
            # Target MUST strictly reside within FRONTEND_DIST
            if not target_file.is_relative_to(dist_resolved):
                raise HTTPException(status_code=403, detail="Access denied")
        except (ValueError, RuntimeError):
            raise HTTPException(status_code=400, detail="Invalid path")

        if target_file.is_file():
            return FileResponse(target_file)

        # If requesting a specific missing static file, return 404 rather than SPA index.html
        if "." in Path(full_path).name:
            raise HTTPException(status_code=404, detail="File not found")

        return FileResponse(FRONTEND_DIST / "index.html")
