from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """App configuration, loaded from environment variables or apps/api/.env."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "HireVue AI API"
    environment: str = "development"
    cors_origins: list[str] = ["http://localhost:3000"]

    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_service_role_key: str = ""

    whisper_model: str = "base"
    ffmpeg_path: str = "ffmpeg"
    max_upload_mb: int = 25
    hf_token: str = ""
    llm_model_id: str = "meta-llama/Llama-3.1-8B-Instruct"
    followup_max_tokens: int = Field(default=256, ge=64, le=1024)
    followup_timeout_sec: float = Field(default=25, gt=0, le=120)
    llm_queue_timeout_sec: float = Field(default=2, gt=0, le=30)
    llm_warmup: bool = False
    max_resume_text_chars: int = 20000


@lru_cache
def get_settings() -> Settings:
    return Settings()
