"""All HTTP endpoints. They stay thin: real logic lives in app/services and app/safety,
so a Flutter app (or tests) can reuse the same endpoints."""
import sqlite3

from fastapi import APIRouter, HTTPException, Request, Response

from app.config import get_settings
from app.models import db
from app.models.schemas import (
    AlertRequest,
    AlertSendRequest,
    ChatRequest,
    ContactIn,
    DemoLocationUpdate,
    LiveShareStartRequest,
    LiveShareStopRequest,
    LiveShareUpdateRequest,
    LocationPreviewRequest,
    LoginRequest,
    RegisterRequest,
    SafetyPlanIn,
    ThoughtRequest,
)
from app.safety.resources import get_resources
from app.services import auth, location, notify
from app.services.chat import handle_chat
from app.services.llm import build_llm_client
from app.services.thoughts import generate_thought

router = APIRouter(prefix="/api")


def _resolve_owner(request: Request, response: Response, db_path: str) -> str:
    owner_id, _user, new_guest = auth.resolve_owner(request, db_path)
    if new_guest:
        auth.set_guest_cookie(response, request, new_guest)
    return owner_id


@router.get("/health")
def health():
    s = get_settings()
    has_ai = bool(s.gemini_api_key or s.groq_api_key or s.llm_api_key)
    return {
        "status": "ok",
        "demo_mode": s.demo_mode,
        "ai_configured": has_ai,
        "providers": {
            "gemini": bool(s.gemini_api_key),
            "groq": bool(s.groq_api_key),
            "anthropic": bool(s.llm_api_key),
        },
    }


# ---- authentication & multi-user accounts ------------------------------------
@router.get("/auth/me")
def auth_me(request: Request, response: Response):
    db_path = get_settings().db_path
    _owner_id, user, new_guest = auth.resolve_owner(request, db_path)
    if new_guest:
        auth.set_guest_cookie(response, request, new_guest)
    return {"user": user}


@router.post("/auth/register")
def auth_register(body: RegisterRequest, request: Request, response: Response):
    db_path = get_settings().db_path
    if db.get_user_by_username(db_path, body.username):
        raise HTTPException(status_code=409, detail="That username is already taken. Try signing in instead.")

    guest_cookie = request.cookies.get(auth.GUEST_COOKIE, "")
    pw_hash = auth.hash_password(body.password)
    try:
        user_row = db.create_user(db_path, body.username, pw_hash, body.display_name)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="That username is already taken.") from exc

    if guest_cookie and auth.GUEST_TOKEN_RE.match(guest_cookie):
        db.migrate_owner_data(db_path, f"guest:{guest_cookie}", f"user:{user_row['id']}")
        auth.clear_guest_cookie(response, request)

    raw_token = auth.new_session_for_user(db_path, user_row["id"])
    auth.set_session_cookie(response, request, raw_token)
    return {"user": auth.public_user(user_row)}


@router.post("/auth/login")
def auth_login(body: LoginRequest, request: Request, response: Response):
    db_path = get_settings().db_path
    user_row = db.get_user_by_username(db_path, body.username)
    if not user_row or not auth.verify_password(body.password, user_row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    guest_cookie = request.cookies.get(auth.GUEST_COOKIE, "")
    if guest_cookie and auth.GUEST_TOKEN_RE.match(guest_cookie):
        db.migrate_owner_data(db_path, f"guest:{guest_cookie}", f"user:{user_row['id']}")
        auth.clear_guest_cookie(response, request)

    raw_token = auth.new_session_for_user(db_path, user_row["id"])
    auth.set_session_cookie(response, request, raw_token)
    return {"user": auth.public_user(user_row)}


@router.post("/auth/logout")
def auth_logout(request: Request, response: Response):
    token = auth.extract_session_token(request)
    if token:
        db.delete_session(get_settings().db_path, auth.hash_session_token(token))
    auth.clear_session_cookie(response, request)
    return {"ok": True}


# ---- thought & chat ----------------------------------------------------------
@router.post("/thought")
def next_thought(body: ThoughtRequest):
    thought, ai_generated, provider = generate_thought(
        build_llm_client(get_settings()),
        body.exclude,
    )
    return {
        "thought": thought,
        "ai_generated": ai_generated,
        "provider": provider,
    }


@router.post("/chat")
def chat(body: ChatRequest):
    result = handle_chat(
        body.message,
        [h.model_dump() for h in body.history],
        build_llm_client(get_settings()),
        get_resources(),
    )
    return {
        "reply": result.reply,
        "risk_level": result.risk_level,
        "emergency_suggested": result.emergency_suggested,
        "ai_used": result.ai_used,
        "used_fallback": result.used_fallback,
        "provider": result.provider,
        "disclaimer": "Amulya is not a replacement for professional care.",
    }


# ---- trusted contact -----------------------------------------------------------
def _public_contact(row: dict | None) -> dict | None:
    if row is None:
        return None
    return {k: row[k] for k in ("name", "phone", "relationship", "consented_at")}


@router.get("/contact")
def read_contact(request: Request, response: Response):
    db_path = get_settings().db_path
    owner_id = _resolve_owner(request, response, db_path)
    return {"contact": _public_contact(db.get_contact(db_path, owner_id=owner_id))}


@router.put("/contact")
def write_contact(body: ContactIn, request: Request, response: Response):
    db_path = get_settings().db_path
    owner_id = _resolve_owner(request, response, db_path)
    row = db.save_contact(db_path, body.name, body.phone, body.relationship, owner_id=owner_id)
    return {"contact": _public_contact(row)}


@router.delete("/contact")
def remove_contact(request: Request, response: Response):
    db_path = get_settings().db_path
    owner_id = _resolve_owner(request, response, db_path)
    db.delete_contact(db_path, owner_id=owner_id)
    return {"contact": None}


# ---- safety plan ---------------------------------------------------------------
@router.get("/safety-plan")
def read_plan(request: Request, response: Response):
    db_path = get_settings().db_path
    owner_id = _resolve_owner(request, response, db_path)
    return db.get_plan(db_path, owner_id=owner_id)


@router.put("/safety-plan")
def write_plan(body: SafetyPlanIn, request: Request, response: Response):
    db_path = get_settings().db_path
    owner_id = _resolve_owner(request, response, db_path)
    return db.save_plan(db_path, body.model_dump(), owner_id=owner_id)


# ---- emergency -------------------------------------------------------------------
@router.get("/emergency/resources")
def resources():
    return {"resources": get_resources(), "verify_before_release": True}


def _maps_link_for(body: AlertRequest) -> str | None:
    if body.share_location and body.latitude is not None and body.longitude is not None:
        return location.maps_link(body.latitude, body.longitude)
    return None


def _require_contact(db_path: str, owner_id: str) -> dict:
    contact = db.get_contact(db_path, owner_id=owner_id)
    if contact is None:
        raise HTTPException(status_code=404, detail="Add a trusted contact first.")
    return contact


@router.post("/emergency/alert-preview")
def alert_preview(body: AlertRequest, request: Request, response: Response):
    settings = get_settings()
    owner_id = _resolve_owner(request, response, settings.db_path)
    contact = _require_contact(settings.db_path, owner_id)
    return notify.build_alert_preview(
        contact, body.sender_name, _maps_link_for(body), settings.demo_mode
    )


@router.post("/emergency/alert-send")
def alert_send(body: AlertSendRequest, request: Request, response: Response):
    settings = get_settings()
    owner_id = _resolve_owner(request, response, settings.db_path)
    contact = _require_contact(settings.db_path, owner_id)
    try:
        provider = notify.get_provider(settings)
    except notify.NotificationUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    link = _maps_link_for(body)
    message = notify.build_alert_message(contact["name"], body.sender_name, link)
    try:
        result = notify.dispatch_alert(
            provider, settings.db_path, contact, message, link is not None, body.confirm, owner_id=owner_id
        )
    except notify.ConfirmationRequired as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"status": result.status, "delivered": result.delivered, "detail": result.detail}


# ---- location (preview and demo only) ----------------------------------------------
@router.post("/location/preview")
def location_preview(body: LocationPreviewRequest):
    return location.build_location_preview(body.latitude, body.longitude, body.accuracy_m)


@router.post("/location/demo-update")
def location_demo_update(body: DemoLocationUpdate, request: Request, response: Response):
    settings = get_settings()
    if not settings.demo_mode:
        raise HTTPException(status_code=503, detail="Real location sharing is not available in the web prototype.")
    owner_id = _resolve_owner(request, response, settings.db_path)
    event = location.record_demo_update(
        settings.db_path, body.latitude, body.longitude, body.sequence, owner_id=owner_id
    )
    return {"status": "simulated", "delivered": False, "event": event}


@router.get("/location/config")
def location_config():
    return {"interval_seconds": get_settings().location_interval_seconds}


@router.post("/location/share/start")
def location_share_start(body: LiveShareStartRequest):
    track = db.create_live_track(
        get_settings().db_path,
        body.sender_name,
        body.latitude,
        body.longitude,
        body.accuracy_m,
    )
    return {"token": track["token"], "active": track["active"], "updated_at": track["updated_at"]}


@router.post("/location/share/update")
def location_share_update(body: LiveShareUpdateRequest):
    track = db.update_live_track(
        get_settings().db_path,
        body.token,
        body.latitude,
        body.longitude,
        body.accuracy_m,
    )
    if track is None:
        raise HTTPException(status_code=404, detail="Live location session is not active.")
    return {"active": track["active"], "updated_at": track["updated_at"]}


@router.post("/location/share/stop")
def location_share_stop(body: LiveShareStopRequest):
    db.stop_live_track(get_settings().db_path, body.token)
    return {"active": False}


@router.get("/location/share/{token}")
def location_share_read(token: str):
    track = db.get_live_track(get_settings().db_path, token)
    if track is None:
        raise HTTPException(status_code=404, detail="Live location link not found or expired.")
    link = (
        location.maps_link(track["latitude"], track["longitude"])
        if track["latitude"] is not None and track["longitude"] is not None
        else None
    )
    return {
        "active": track["active"],
        "sender_name": track["sender_name"],
        "latitude": track["latitude"],
        "longitude": track["longitude"],
        "accuracy_m": track["accuracy_m"],
        "maps_link": link,
        "updated_at": track["updated_at"],
    }


# ---- test events and data deletion -----------------------------------------------------
@router.get("/events")
def events(request: Request, response: Response):
    db_path = get_settings().db_path
    owner_id = _resolve_owner(request, response, db_path)
    return {"events": db.list_events(db_path, owner_id=owner_id)}


@router.delete("/data")
def delete_everything(request: Request, response: Response):
    db_path = get_settings().db_path
    owner_id = _resolve_owner(request, response, db_path)
    db.delete_all_data(db_path, owner_id=owner_id)
    return {"deleted": True}
