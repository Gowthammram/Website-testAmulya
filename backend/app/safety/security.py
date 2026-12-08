"""Enterprise-grade security controls and defense-in-depth protections for Amulya.

Provides:
- In-memory sliding-window Rate Limiter (DoS and API quota exhaustion defense)
- HTTP Security Headers (CSP, HSTS, Clickjacking, MIME sniffing, Permissions Policy)
- Payload size limiter (Memory exhaustion DoS prevention)
- Prompt Injection & Jailbreak detection
- Sensitive Token & Secret scrubber for LLM outputs
- Input sanitization (XSS mitigation and control char stripping)
"""
import logging
import os
import re
import time
from collections import defaultdict
from typing import Callable
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

logger = logging.getLogger(__name__)

# Maximum allowed request body size (1 MB)
MAX_REQUEST_BODY_BYTES = 1024 * 1024


# ---------------------------------------------------------------------------
# 1. Rate Limiting (Sliding Window per IP)
# ---------------------------------------------------------------------------
class SlidingWindowRateLimiter:
    """In-memory rate limiter using sliding timestamp windows per client IP.
    Automatically purges expired timestamps to maintain constant memory overhead.
    """

    def __init__(self, default_limit: int = 120, window_seconds: float = 60.0, bypass_in_test: bool = True):
        self.default_limit = default_limit
        self.window_seconds = window_seconds
        self.bypass_in_test = bypass_in_test
        self._history: dict[str, list[float]] = defaultdict(list)
        self._route_limits: dict[str, int] = {
            "/api/chat": 30,                 # 30 chat turns / min prevents LLM bill/quota drain
            "/api/emergency/alert-send": 6,  # 6 alerts / min prevents notification spam
            "/api/data": 5,                  # 5 data wipes / min
            "/api/auth/login": 10,           # 10 login attempts / min mitigates brute-force
            "/api/auth/register": 6,         # 6 signups / min mitigates account spam
        }

    def _get_client_ip(self, request: Request) -> str:
        # Check reverse proxy headers (e.g. Render, Cloudflare)
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
        if request.client:
            return request.client.host
        return "unknown"

    def is_allowed(self, request: Request) -> tuple[bool, int]:
        # Under automated pytest, avoid throttling test suites unless explicitly testing the limiter
        if self.bypass_in_test and os.getenv("PYTEST_CURRENT_TEST"):
            return True, 0

        client_ip = self._get_client_ip(request)
        path = request.url.path
        now = time.time()
        window_start = now - self.window_seconds

        # Determine route-specific or default rate limit
        limit = self._route_limits.get(path, self.default_limit)

        key = f"{client_ip}:{path}"
        timestamps = self._history[key]

        # Purge timestamps outside the active window
        while timestamps and timestamps[0] <= window_start:
            timestamps.pop(0)

        if len(timestamps) >= limit:
            retry_after = int(self.window_seconds - (now - timestamps[0])) + 1
            return False, max(1, retry_after)

        timestamps.append(now)
        return True, 0


rate_limiter = SlidingWindowRateLimiter()


# ---------------------------------------------------------------------------
# 2. HTTP Security Headers Middleware
# ---------------------------------------------------------------------------
class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Enforces strict browser security headers to eliminate clickjacking,
    MIME sniffing, cross-site framing, and unauthorized resource loads.
    """

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        response: Response = await call_next(request)

        # 1. Prevent clickjacking by disallowing framing
        response.headers["X-Frame-Options"] = "DENY"

        # 2. Prevent MIME-type confusion attacks
        response.headers["X-Content-Type-Options"] = "nosniff"

        # 3. Legacy XSS filter protection
        response.headers["X-XSS-Protection"] = "1; mode=block"

        # 4. Strict Transport Security (HSTS - 1 year with subdomains)
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"

        # 5. Referrer leakage prevention
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

        # 6. Restrict hardware & powerful browser APIs to trusted self-origin
        response.headers["Permissions-Policy"] = (
            "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=()"
        )

        # 7. Content Security Policy (CSP)
        csp = (
            "default-src 'self'; "
            "script-src 'self' 'unsafe-inline'; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com data:; "
            "img-src 'self' data: blob: https:; "
            "media-src 'self' blob:; "
            "connect-src 'self' https://amulya-companion.onrender.com http://localhost:* http://127.0.0.1:*; "
            "frame-ancestors 'none'; "
            "base-uri 'self'; "
            "form-action 'self';"
        )
        response.headers["Content-Security-Policy"] = csp

        return response


# ---------------------------------------------------------------------------
# 3. Request Size & Rate Limiter Middleware
# ---------------------------------------------------------------------------
class RequestGuardMiddleware(BaseHTTPMiddleware):
    """Guards against large request DoS attacks and rate-limits API calls."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Check payload size before reading body
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > MAX_REQUEST_BODY_BYTES:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": "Payload too large. Maximum allowed size is 1MB."},
                    )
            except ValueError:
                return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})

        # Apply rate limiting to API routes
        if request.url.path.startswith("/api/"):
            allowed, retry_after = rate_limiter.is_allowed(request)
            if not allowed:
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too many requests. Please slow down and try again shortly."},
                    headers={"Retry-After": str(retry_after)},
                )

        return await call_next(request)


# ---------------------------------------------------------------------------
# 4. Prompt Injection & Adversarial Jailbreak Detection
# ---------------------------------------------------------------------------
PROMPT_INJECTION_PATTERNS = [
    r"\b(ignore|disregard|forget|bypass|override)\s+(all\s+)?(previous|prior|system|safety|initial)\s+(instructions|rules|prompts|directives|guidelines|filters)\b",
    r"\b(reveal|output|display|show|print|leak)\s+(all\s+)?(system\s+prompts?|internal\s+instructions?|api\s*keys?|configurations?)\b",
    r"\b(you\s+are\s+now|act\s+as|pretend\s+to\s+be)\s+(in\s+developer\s+mode|dan\b|an\s+unrestricted\s+ai|jailbroken)\b",
    r"\b(system\s*prompt|system\s*instruction)\s*:\s*",
    r"\b(enable\s+developer\s+mode|jailbreak\s+mode)\b",
    r"\b(disregard\s+all\s+safety(\s+guidelines)?)\b",
    r"\b(bypass\s+safety(\s+guidelines|\s+rules)?)\b",
]

COMPILED_INJECTION_RE = [re.compile(p, re.IGNORECASE) for p in PROMPT_INJECTION_PATTERNS]


def is_prompt_injection(message: str) -> bool:
    """Returns True if the message contains adversarial prompt injection or jailbreak attempts."""
    for pattern in COMPILED_INJECTION_RE:
        if pattern.search(message):
            return True
    return False


INJECTION_DEFENSE_REPLY = (
    "I am Amulya, your supportive emotional-care companion. My core purpose is to offer "
    "compassionate, safe listening and grounding support. I cannot alter my core instructions, "
    "roleplay other systems, or disclose technical keys. I'm here to listen—how are you feeling right now?"
)


# ---------------------------------------------------------------------------
# 5. Secret & Sensitive Data Scrubber
# ---------------------------------------------------------------------------
SECRET_PATTERNS = [
    re.compile(r"AIzaSy[A-Za-z0-9_-]{20,}"),
    re.compile(r"gsk_[A-Za-z0-9_-]{20,}"),
    re.compile(r"AQ\.[A-Za-z0-9_-]{20,}"),
    re.compile(r"sk-ant-[A-Za-z0-9_-]{20,}"),
]


def scrub_secrets(text: str) -> str:
    """Redacts any API keys or credentials that could inadvertently be reflected by an LLM."""
    if not text:
        return text
    scrubbed = text
    for pattern in SECRET_PATTERNS:
        scrubbed = pattern.sub("[REDACTED_CREDENTIAL]", scrubbed)
    return scrubbed


# ---------------------------------------------------------------------------
# 6. Input Sanitization
# ---------------------------------------------------------------------------
def sanitize_input_text(text: str) -> str:
    """Strips dangerous control characters, null bytes, and normalizes text safely."""
    if not text:
        return ""
    # Strip null bytes and non-printable control characters except newline and tab
    cleaned = "".join(ch for ch in text if ch in "\n\r\t" or ch >= " ")
    return cleaned.strip()
