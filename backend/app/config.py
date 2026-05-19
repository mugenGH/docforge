"""Application configuration using pydantic-settings."""

from pydantic_settings import BaseSettings
from pydantic import ConfigDict


class Settings(BaseSettings):
    model_config = ConfigDict(env_file=".env", env_file_encoding="utf-8")

    LLM_PROVIDER: str = "anthropic"  # anthropic | openai | custom
    ANTHROPIC_API_KEY: str = ""
    ANTHROPIC_MODEL: str = "claude-haiku-4-5-20251001"
    OPENAI_API_KEY: str = ""
    LLM_BASE_URL: str = ""  # for custom / self-hosted endpoints
    DATABASE_URL: str = "sqlite:///./quoteforge.db"
    STORAGE_DIR: str = "./storage"


settings = Settings()
