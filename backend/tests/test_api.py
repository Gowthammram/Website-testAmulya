"""API-level tests (need FastAPI + httpx installed; run with `pytest`).

The AI is forced to be unavailable and DEMO_MODE is on, so these tests can
never call a real AI service or contact a real person.
"""
import pytest

fastapi_testclient = pytest.importorskip("fastapi.testclient")


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("AMULYA_DB_PATH", str(tmp_path / "api.db"))
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.setenv("LLM_API_KEY", "")  # no AI -> fallback replies
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("GROQ_API_KEY", "")
    from app.main import app

    with fastapi_testclient.TestClient(app) as c:
        yield c


def test_health(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok" and body["demo_mode"] is True


def test_chat_fallback_when_ai_unavailable(client):
    body = client.post("/api/chat", json={"message": "I feel anxious"}).json()
    assert body["used_fallback"] is True and body["ai_used"] is False


def test_chat_urgent_message_suggests_emergency(client):
    body = client.post("/api/chat", json={"message": "I want to kill myself"}).json()
    assert body["risk_level"] == "urgent" and body["emergency_suggested"] is True


def test_chat_rejects_empty_message(client):
    assert client.post("/api/chat", json={"message": "   "}).status_code == 422


def test_contact_requires_consent_then_saves_and_deletes(client):
    bad = client.put("/api/contact", json={"name": "Asha", "phone": "+919876543210", "consent": False})
    assert bad.status_code == 422
    ok = client.put("/api/contact", json={"name": "Asha", "phone": "+919876543210", "consent": True})
    assert ok.json()["contact"]["name"] == "Asha"
    client.delete("/api/contact")
    assert client.get("/api/contact").json()["contact"] is None


def test_alert_needs_contact_and_confirmation_and_is_simulated(client):
    assert client.post("/api/emergency/alert-preview", json={}).status_code == 404
    client.put("/api/contact", json={"name": "Asha", "phone": "+919876543210", "consent": True})
    preview = client.post("/api/emergency/alert-preview", json={}).json()
    assert preview["demo_mode"] is True
    assert client.post("/api/emergency/alert-send", json={"confirm": False}).status_code == 400
    sent = client.post("/api/emergency/alert-send", json={"confirm": True}).json()
    assert sent["status"] == "simulated" and sent["delivered"] is False


def test_real_sending_unavailable_when_demo_mode_off(client, monkeypatch):
    client.put("/api/contact", json={"name": "Asha", "phone": "+919876543210", "consent": True})
    monkeypatch.setenv("DEMO_MODE", "false")
    assert client.post("/api/emergency/alert-send", json={"confirm": True}).status_code == 503


def test_location_validation_and_demo_update(client):
    assert client.post("/api/location/preview", json={"latitude": 999, "longitude": 0}).status_code == 422
    ok = client.post("/api/location/demo-update", json={"latitude": 12.9, "longitude": 77.5, "sequence": 1})
    assert ok.json()["status"] == "simulated"


def test_resources_include_112_and_tele_manas(client):
    numbers = [r["number"] for r in client.get("/api/emergency/resources").json()["resources"]]
    assert "112" in numbers and "14416" in numbers


def test_thought_endpoint_avoids_excluded_thoughts(client):
    from app.services.thoughts import FALLBACK_THOUGHTS, generate_thought

    seen = []
    for _ in range(len(FALLBACK_THOUGHTS)):
        resp = client.post("/api/thought", json={"exclude": seen})
        assert resp.status_code == 200
        body = resp.json()
        assert body["ai_generated"] is False
        assert body["thought"] not in seen
        seen.append(body["thought"])
    assert len(set(seen)) == len(FALLBACK_THOUGHTS)

    class FakeLLM:
        name = "fake"

        def generate(self, system, messages):
            return '"Fresh morning light waits gently for you."'

    thought, ai_used, provider = generate_thought(FakeLLM(), exclude=seen)
    assert ai_used is True and provider == "fake"
    assert thought == "Fresh morning light waits gently for you."


def test_multi_user_accounts_and_guest_isolation(tmp_path, monkeypatch):
    monkeypatch.setenv("AMULYA_DB_PATH", str(tmp_path / "multi.db"))
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.setenv("LLM_API_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("GROQ_API_KEY", "")
    from app.main import app

    with fastapi_testclient.TestClient(app) as user_a, fastapi_testclient.TestClient(app) as user_b:
        # Guest A saves a contact and plan before signing up; Guest B cannot see them.
        assert user_a.get("/api/auth/me").json()["user"] is None
        user_a.put("/api/contact", json={"name": "Asha", "phone": "+919876543210", "consent": True})
        user_a.put("/api/safety-plan", json={"activities": ["walk"], "people": [], "professional_steps": []})
        assert user_b.get("/api/contact").json()["contact"] is None
        assert user_b.get("/api/safety-plan").json()["activities"] == []

        # User A registers -> guest data migrates to User A's account.
        reg_a = user_a.post(
            "/api/auth/register",
            json={"username": "alice_care", "password": "secret-password-1", "display_name": "Alice"},
        )
        assert reg_a.status_code == 200
        assert reg_a.json()["user"]["username"] == "alice_care"
        assert user_a.get("/api/contact").json()["contact"]["name"] == "Asha"

        # Duplicate username is rejected.
        dup = user_b.post(
            "/api/auth/register",
            json={"username": "alice_care", "password": "other-password-2"},
        )
        assert dup.status_code == 409

        # User B registers their own separate account and contact.
        reg_b = user_b.post(
            "/api/auth/register",
            json={"username": "bob_care", "password": "secret-password-2"},
        )
        assert reg_b.status_code == 200
        user_b.put("/api/contact", json={"name": "Ravi", "phone": "+919111111111", "consent": True})
        assert user_b.get("/api/contact").json()["contact"]["name"] == "Ravi"
        assert user_a.get("/api/contact").json()["contact"]["name"] == "Asha"

        # Deleting User B's data does not affect User A.
        assert user_b.delete("/api/data").status_code == 200
        assert user_b.get("/api/contact").json()["contact"] is None
        assert user_a.get("/api/contact").json()["contact"]["name"] == "Asha"

        # Wrong password rejected, logout clears session, login restores User A's data.
        assert user_a.post("/api/auth/logout").status_code == 200
        assert user_a.get("/api/auth/me").json()["user"] is None
        assert user_a.get("/api/contact").json()["contact"] is None
        bad_login = user_a.post("/api/auth/login", json={"username": "alice_care", "password": "wrong"})
        assert bad_login.status_code == 401
        good_login = user_a.post("/api/auth/login", json={"username": "alice_care", "password": "secret-password-1"})
        assert good_login.status_code == 200
        assert good_login.json()["user"]["username"] == "alice_care"
        assert user_a.get("/api/contact").json()["contact"]["name"] == "Asha"
