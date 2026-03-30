"""JWT token creation and validation."""
from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt

from .config import get_settings


def create_player_token(player_id: int, username: str, session_code: str) -> str:
    """Create a JWT token for a player in a specific session."""
    settings = get_settings()
    expire = datetime.now(timezone.utc) + timedelta(hours=24)
    payload = {
        "sub": str(player_id),
        "username": username,
        "session": session_code,
        "exp": expire,
    }
    return jwt.encode(payload, settings.effective_secret_key, algorithm=settings.algorithm)


def verify_player_token(token: str) -> dict | None:
    """Verify a JWT token and return the payload, or None if invalid."""
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.effective_secret_key, algorithms=[settings.algorithm])
        player_id = int(payload["sub"])
        username = payload["username"]
        session_code = payload["session"]
        return {
            "player_id": player_id,
            "username": username,
            "session_code": session_code,
        }
    except (JWTError, KeyError, ValueError):
        return None
