"""Fresh, non-repeating gentle thoughts for the home banner.

Uses the configured LLM when available to generate a brand-new thought that
avoids recently shown thoughts, and falls back to a wide curated pool so the
home screen never repeats back-to-back even offline.
"""
import logging
import random

from app.safety.security import scrub_secrets
from app.services.llm import LLMClient, LLMUnavailable

logger = logging.getLogger(__name__)

FALLBACK_THOUGHTS = [
    "The world is brighter and richer with you in it.",
    "You have survived 100% of your hardest days so far. Tomorrow needs you.",
    "There are people you have not met yet and moments of joy you have not lived yet.",
    "You do not have to carry the whole future right now—just this single gentle breath.",
    "Your life has quiet, immense worth, exactly as you are right now.",
    "Even the darkest night always ends, and the morning sun always rises.",
    "Resting is not giving up; it is how your mind and body gather strength again.",
    "You are allowed to take today one small, steady hour at a time.",
    "A heavy feeling is a weather pattern passing through, not a permanent home.",
    "Someone out there is glad you exist, even on days you feel invisible.",
    "Small kindnesses to yourself—a sip of water, a deep breath—count more than you think.",
    "You do not need all the answers tonight; staying here until morning is enough.",
    "Healing rarely moves in a straight line, and every quiet pause still counts.",
    "Your story still has chapters waiting that your current pain cannot imagine yet.",
    "Letting someone else hold a corner of your burden makes you brave, not weak.",
    "The weight you feel right now is real, and so is your ability to outlast it.",
    "Not every thought that hurts is telling you the truth about your worth.",
    "Even a tiny step—opening a curtain, stretching your shoulders—changes the moment.",
    "You deserve the same gentleness you would offer a tired friend.",
    "Just being here right now is already something worth honoring.",
    "Tomorrow can bring a gentler conversation, a softer light, a little more room to breathe.",
    "You do not have to fix everything today to deserve peace tonight.",
    "There is quiet courage in asking for company when things feel too loud.",
    "Notice the ground beneath your feet; right here, right now, you are safe to pause.",
    "Good things often grow quietly long before we can see them above the surface.",
    "Your feelings are asking for care, not judgment.",
    "One honest message to someone you trust can turn an overwhelming night around.",
    "May you meet yourself with patience today—you are doing the best you can with what you have.",
    "Light does not have to fill the whole sky to show you the next step.",
    "You matter far beyond what you produce, achieve, or explain to anyone.",
]

THEMES = [
    "morning light returning after a long night",
    "taking just one small breath instead of solving the whole future",
    "quiet self-compassion on an exhausting day",
    "unseen future joys and people not yet met",
    "nature's unhurried patience and seasons changing",
    "the quiet strength of resting and pausing",
    "feeling grounded in the present moment",
    "letting trusted people share a heavy load",
    "recognizing hidden resilience from surviving hard days",
    "gentle warmth, like tea or sunlight through a window",
]

THOUGHT_SYSTEM = """You write a single gentle, grounded, comforting thought for someone visiting an emotional-support app called Amulya.
Rules:
- Write ONE original thought in 1 to 2 short sentences (under 30 words).
- Tone: warm, calm, sincere, poetic yet simple.
- Never use toxic positivity or hollow clichés like "everything will be fine" or "just cheer up".
- Return ONLY the thought text itself—no quotation marks, no numbering, no emojis, no intro or explanation."""


def _normalise(text: str) -> str:
    cleaned = " ".join(text.split()).strip()
    if len(cleaned) >= 2 and cleaned[0] in {'"', "'", "“"} and cleaned[-1] in {'"', "'", "”"}:
        cleaned = cleaned[1:-1].strip()
    return cleaned


def generate_thought(llm: LLMClient | None, exclude: list[str] | None = None) -> tuple[str, bool, str | None]:
    """Return (thought_text, ai_generated, provider_name) avoiding anything in `exclude`."""
    excluded = [_normalise(item) for item in (exclude or []) if _normalise(item)]
    excluded_lower = {item.lower() for item in excluded}

    if llm is not None:
        theme = random.choice(THEMES)
        avoid_block = ""
        if excluded:
            recent = "\n".join(f"- {item}" for item in excluded[-15:])
            avoid_block = f"\nDo NOT repeat or closely paraphrase any of these recent thoughts:\n{recent}"

        user_prompt = (
            f"Write one fresh, original comforting thought inspired by: {theme}.{avoid_block}"
        )
        try:
            raw = llm.generate(THOUGHT_SYSTEM, [{"role": "user", "content": user_prompt}])
            candidate = _normalise(scrub_secrets(raw))
            if (
                12 <= len(candidate) <= 240
                and candidate.lower() not in excluded_lower
            ):
                provider = getattr(llm, "last_used_provider", None) or getattr(llm, "name", "ai")
                return candidate, True, provider
        except LLMUnavailable as exc:
            logger.info("Thought AI fallback used (%s)", exc)
        except Exception as exc:
            logger.warning("Unexpected error generating thought: %s", exc)

    pool = [t for t in FALLBACK_THOUGHTS if t.lower() not in excluded_lower]
    if not pool:
        last = excluded[-1].lower() if excluded else ""
        pool = [t for t in FALLBACK_THOUGHTS if t.lower() != last] or FALLBACK_THOUGHTS
    return random.choice(pool), False, None
