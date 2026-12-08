"""Tiny SQLite storage using Python's built-in sqlite3 (no extra packages).

Supports multiple users (accounts with hashed passwords + session tokens) as
well as isolated per-browser guest spaces so visitors never share or overwrite
another person's trusted contact, safety plan, or events.
"""
import json
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timezone


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _connect(path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(path: str) -> None:
    with closing(_connect(path)) as conn, conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                display_name TEXT,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS contacts (
                owner_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                phone TEXT NOT NULL,
                relationship TEXT,
                consented_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS safety_plans (
                owner_id TEXT PRIMARY KEY,
                data TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_id TEXT NOT NULL DEFAULT 'default',
                created_at TEXT NOT NULL,
                kind TEXT NOT NULL,
                status TEXT NOT NULL,
                detail TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS live_tracks (
                token TEXT PRIMARY KEY,
                sender_name TEXT,
                latitude REAL,
                longitude REAL,
                accuracy_m REAL,
                active INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL
            );
            """
        )
        # Safely migrate an older single-user events table if needed.
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(events)").fetchall()}
        if "owner_id" not in cols:
            conn.execute("ALTER TABLE events ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'default'")


# ---- users & sessions ------------------------------------------------------
def create_user(
    path: str, username: str, password_hash: str, display_name: str | None = None
) -> dict:
    user_id = f"u_{secrets.token_urlsafe(12)}"
    created = _now()
    clean_username = username.strip().lower()
    clean_display = display_name.strip() if display_name and display_name.strip() else None
    with closing(_connect(path)) as conn, conn:
        conn.execute(
            """INSERT INTO users (id, username, display_name, password_hash, created_at)
               VALUES (?, ?, ?, ?, ?)""",
            (user_id, clean_username, clean_display, password_hash, created),
        )
    return get_user_by_id(path, user_id)  # type: ignore[return-value]


def get_user_by_username(path: str, username: str) -> dict | None:
    clean_username = username.strip().lower()
    with closing(_connect(path)) as conn:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (clean_username,)).fetchone()
    return dict(row) if row else None


def get_user_by_id(path: str, user_id: str) -> dict | None:
    with closing(_connect(path)) as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return dict(row) if row else None


def create_session(path: str, user_id: str, token_hash: str, expires_at: str) -> None:
    with closing(_connect(path)) as conn, conn:
        conn.execute(
            "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
            (token_hash, user_id, _now(), expires_at),
        )


def get_session_user(path: str, token_hash: str) -> dict | None:
    now_iso = _now()
    with closing(_connect(path)) as conn:
        row = conn.execute(
            """SELECT u.* FROM sessions s
               JOIN users u ON u.id = s.user_id
               WHERE s.token_hash = ? AND s.expires_at > ?""",
            (token_hash, now_iso),
        ).fetchone()
    return dict(row) if row else None


def delete_session(path: str, token_hash: str) -> None:
    with closing(_connect(path)) as conn, conn:
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))


def migrate_owner_data(path: str, from_owner: str, to_owner: str) -> None:
    """Move guest data into a signed-in account if the account has no saved data yet."""
    if not from_owner or not to_owner or from_owner == to_owner:
        return
    with closing(_connect(path)) as conn, conn:
        guest_contact = conn.execute(
            "SELECT * FROM contacts WHERE owner_id = ?", (from_owner,)
        ).fetchone()
        target_contact = conn.execute(
            "SELECT owner_id FROM contacts WHERE owner_id = ?", (to_owner,)
        ).fetchone()
        if guest_contact and not target_contact:
            conn.execute(
                """INSERT INTO contacts (owner_id, name, phone, relationship, consented_at)
                   VALUES (?, ?, ?, ?, ?)""",
                (
                    to_owner,
                    guest_contact["name"],
                    guest_contact["phone"],
                    guest_contact["relationship"],
                    guest_contact["consented_at"],
                ),
            )
            conn.execute("DELETE FROM contacts WHERE owner_id = ?", (from_owner,))

        guest_plan = conn.execute(
            "SELECT * FROM safety_plans WHERE owner_id = ?", (from_owner,)
        ).fetchone()
        target_plan = conn.execute(
            "SELECT owner_id FROM safety_plans WHERE owner_id = ?", (to_owner,)
        ).fetchone()
        if guest_plan and not target_plan:
            conn.execute(
                "INSERT INTO safety_plans (owner_id, data, updated_at) VALUES (?, ?, ?)",
                (to_owner, guest_plan["data"], guest_plan["updated_at"]),
            )
            conn.execute("DELETE FROM safety_plans WHERE owner_id = ?", (from_owner,))

        conn.execute(
            "UPDATE events SET owner_id = ? WHERE owner_id = ?",
            (to_owner, from_owner),
        )


# ---- trusted contact -------------------------------------------------------
def get_contact(path: str, owner_id: str = "default") -> dict | None:
    with closing(_connect(path)) as conn:
        row = conn.execute("SELECT * FROM contacts WHERE owner_id = ?", (owner_id,)).fetchone()
    return dict(row) if row else None


def save_contact(
    path: str, name: str, phone: str, relationship: str | None, owner_id: str = "default"
) -> dict:
    with closing(_connect(path)) as conn, conn:
        conn.execute(
            """INSERT INTO contacts (owner_id, name, phone, relationship, consented_at)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(owner_id) DO UPDATE SET name=excluded.name, phone=excluded.phone,
               relationship=excluded.relationship, consented_at=excluded.consented_at""",
            (owner_id, name, phone, relationship, _now()),
        )
    return get_contact(path, owner_id)  # type: ignore[return-value]


def delete_contact(path: str, owner_id: str = "default") -> None:
    with closing(_connect(path)) as conn, conn:
        conn.execute("DELETE FROM contacts WHERE owner_id = ?", (owner_id,))


# ---- safety plan -----------------------------------------------------------
EMPTY_PLAN = {"activities": [], "people": [], "professional_steps": []}


def get_plan(path: str, owner_id: str = "default") -> dict:
    with closing(_connect(path)) as conn:
        row = conn.execute(
            "SELECT data FROM safety_plans WHERE owner_id = ?", (owner_id,)
        ).fetchone()
    return json.loads(row["data"]) if row else dict(EMPTY_PLAN)


def save_plan(path: str, plan: dict, owner_id: str = "default") -> dict:
    with closing(_connect(path)) as conn, conn:
        conn.execute(
            """INSERT INTO safety_plans (owner_id, data, updated_at) VALUES (?, ?, ?)
               ON CONFLICT(owner_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at""",
            (owner_id, json.dumps(plan), _now()),
        )
    return plan


# ---- event log (demo/test events) ------------------------------------------
def add_event(
    path: str, kind: str, status: str, detail: dict, owner_id: str = "default"
) -> dict:
    created = _now()
    with closing(_connect(path)) as conn, conn:
        cur = conn.execute(
            "INSERT INTO events (owner_id, created_at, kind, status, detail) VALUES (?, ?, ?, ?, ?)",
            (owner_id, created, kind, status, json.dumps(detail)),
        )
    return {
        "id": cur.lastrowid,
        "created_at": created,
        "kind": kind,
        "status": status,
        "detail": detail,
    }


def list_events(path: str, limit: int = 50, owner_id: str = "default") -> list[dict]:
    with closing(_connect(path)) as conn:
        rows = conn.execute(
            "SELECT * FROM events WHERE owner_id = ? ORDER BY id DESC LIMIT ?",
            (owner_id, limit),
        ).fetchall()
    return [{**dict(r), "detail": json.loads(r["detail"])} for r in rows]


def delete_all_data(path: str, owner_id: str = "default") -> None:
    """Used by 'Delete all my data' in Settings — removes only this owner's records."""
    with closing(_connect(path)) as conn, conn:
        conn.execute("DELETE FROM contacts WHERE owner_id = ?", (owner_id,))
        conn.execute("DELETE FROM safety_plans WHERE owner_id = ?", (owner_id,))
        conn.execute("DELETE FROM events WHERE owner_id = ?", (owner_id,))


# ---- live location sharing links -------------------------------------------
def create_live_track(
    path: str,
    sender_name: str | None = None,
    latitude: float | None = None,
    longitude: float | None = None,
    accuracy_m: float | None = None,
) -> dict:
    token = secrets.token_urlsafe(16)
    updated = _now()
    with closing(_connect(path)) as conn, conn:
        conn.execute(
            """INSERT INTO live_tracks (token, sender_name, latitude, longitude, accuracy_m, active, updated_at)
               VALUES (?, ?, ?, ?, ?, 1, ?)""",
            (token, sender_name, latitude, longitude, accuracy_m, updated),
        )
    return get_live_track(path, token)  # type: ignore[return-value]


def update_live_track(
    path: str, token: str, latitude: float, longitude: float, accuracy_m: float | None = None
) -> dict | None:
    updated = _now()
    with closing(_connect(path)) as conn, conn:
        cur = conn.execute(
            """UPDATE live_tracks SET latitude = ?, longitude = ?, accuracy_m = ?, updated_at = ?
               WHERE token = ? AND active = 1""",
            (latitude, longitude, accuracy_m, updated, token),
        )
    if cur.rowcount == 0:
        return None
    return get_live_track(path, token)


def stop_live_track(path: str, token: str) -> bool:
    with closing(_connect(path)) as conn, conn:
        cur = conn.execute(
            "UPDATE live_tracks SET active = 0, updated_at = ? WHERE token = ?",
            (_now(), token),
        )
    return cur.rowcount > 0


def get_live_track(path: str, token: str) -> dict | None:
    with closing(_connect(path)) as conn:
        row = conn.execute("SELECT * FROM live_tracks WHERE token = ?", (token,)).fetchone()
    if not row:
        return None
    d = dict(row)
    d["active"] = bool(d["active"])
    return d
