"""Application configuration settings."""
import secrets
from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    app_name: str = "Cartographers Multiplayer"
    debug: bool = True

    # Server settings
    host: str = "0.0.0.0"
    port: int = 8000
    frontend_base_url: str = "http://127.0.0.1:3000"

    # CORS: comma-separated allowed origins (only used when debug=False)
    # Example: "https://cartographers.example.com,https://www.example.com"
    cors_origins: str = ""

    # Security
    secret_key: str = ""
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24 * 7  # 1 week

    # Admin credentials (must be set via environment in production)
    admin_username: str = "admin"
    admin_password: str = "admin123"

    # Game settings
    max_players_per_session: int = 100
    session_timeout_minutes: int = 60
    turn_time_limit_seconds: int = 0  # 0 = auto (1s debug, 60s production)
    completed_session_ttl_seconds: int = 600  # 10 minutes
    session_log_dir: str = "server/logs/sessions"

    @property
    def effective_turn_time_limit(self) -> int:
        if self.turn_time_limit_seconds > 0:
            return self.turn_time_limit_seconds
        return 1 if self.debug else 60

    @property
    def effective_secret_key(self) -> str:
        if self.secret_key:
            return self.secret_key
        if self.debug:
            return "dev-secret-key-local-only"
        raise ValueError("SECRET_KEY must be set in production (debug=False)")

    @property
    def allowed_origins(self) -> list[str]:
        if self.debug:
            return ["*"]
        if self.cors_origins:
            return [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        # Same-origin behind reverse proxy needs no CORS
        return []

    class Config:
        env_file = ".env"


@lru_cache()
def get_settings() -> Settings:
    """Get cached settings instance."""
    return Settings()
