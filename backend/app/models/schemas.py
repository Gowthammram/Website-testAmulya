"""Request shapes. Pydantic checks every incoming value before our code sees it."""
import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

PHONE_RE = re.compile(r"^\+?[0-9]{7,15}$")


def _sanitize_text(text: str) -> str:
    """Strips null bytes and non-printable control characters."""
    return "".join(ch for ch in text if ch in "\n\r\t" or ch >= " ").strip()


class HistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=2000)

    @field_validator("content")
    @classmethod
    def clean_content(cls, v: str) -> str:
        return _sanitize_text(v)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[HistoryItem] = Field(default_factory=list, max_length=20)

    @field_validator("message")
    @classmethod
    def not_blank(cls, v: str) -> str:
        cleaned = _sanitize_text(v)
        if not cleaned:
            raise ValueError("message must not be blank")
        return cleaned


class ContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    phone: str
    relationship: str | None = Field(default=None, max_length=40)
    consent: bool

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        v = _sanitize_text(v)
        if not v:
            raise ValueError("name must not be blank")
        return v

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str) -> str:
        digits = re.sub(r"[\s\-()]", "", v)
        if not PHONE_RE.match(digits):
            raise ValueError("enter a valid phone number, e.g. +919876543210")
        return digits

    @field_validator("relationship")
    @classmethod
    def clean_relationship(cls, v: str | None) -> str | None:
        if not v:
            return None
        cleaned = _sanitize_text(v)
        return cleaned or None

    @field_validator("consent")
    @classmethod
    def must_consent(cls, v: bool) -> bool:
        if v is not True:
            raise ValueError("consent is required to save a trusted contact")
        return v


class SafetyPlanIn(BaseModel):
    activities: list[str] = Field(default_factory=list, max_length=10)
    people: list[str] = Field(default_factory=list, max_length=10)
    professional_steps: list[str] = Field(default_factory=list, max_length=10)

    @field_validator("activities", "people", "professional_steps")
    @classmethod
    def clean_items(cls, items: list[str]) -> list[str]:
        cleaned = [i.strip() for i in items if i and i.strip()]
        if any(len(i) > 200 for i in cleaned):
            raise ValueError("each item must be 200 characters or fewer")
        return cleaned


class AlertRequest(BaseModel):
    share_location: bool = False
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    accuracy_m: float | None = Field(default=None, ge=0, le=100000)
    sender_name: str | None = Field(default=None, max_length=40)


class AlertSendRequest(AlertRequest):
    confirm: bool = False


class LocationPreviewRequest(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy_m: float | None = Field(default=None, ge=0, le=100000)


class DemoLocationUpdate(LocationPreviewRequest):
    sequence: int = Field(ge=1, le=10000)


class LiveShareStartRequest(BaseModel):
    sender_name: str | None = Field(default=None, max_length=40)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    accuracy_m: float | None = Field(default=None, ge=0, le=100000)


class LiveShareUpdateRequest(LocationPreviewRequest):
    token: str = Field(min_length=8, max_length=64)


class LiveShareStopRequest(BaseModel):
    token: str = Field(min_length=8, max_length=64)


USERNAME_RE = re.compile(r"^[A-Za-z0-9_.@-]{3,40}$")


class ThoughtRequest(BaseModel):
    exclude: list[str] = Field(default_factory=list, max_length=40)

    @field_validator("exclude")
    @classmethod
    def clean_exclude(cls, items: list[str]) -> list[str]:
        return [_sanitize_text(i)[:240] for i in items if i and _sanitize_text(i)]


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=40)
    password: str = Field(min_length=6, max_length=128)
    display_name: str | None = Field(default=None, max_length=40)

    @field_validator("username")
    @classmethod
    def clean_username(cls, v: str) -> str:
        cleaned = _sanitize_text(v).lower()
        if not USERNAME_RE.match(cleaned):
            raise ValueError("Username must be 3-40 characters (letters, numbers, ., _, -, or @)")
        return cleaned

    @field_validator("display_name")
    @classmethod
    def clean_display_name(cls, v: str | None) -> str | None:
        if not v:
            return None
        cleaned = _sanitize_text(v)
        return cleaned or None


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("username")
    @classmethod
    def clean_login_username(cls, v: str) -> str:
        cleaned = _sanitize_text(v).lower()
        if not cleaned:
            raise ValueError("Username is required")
        return cleaned
