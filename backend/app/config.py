from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env.local", BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    inference_base_url: str = "http://localhost:8001/v1"
    inference_api_key: str = "not-needed"
    inference_model: str = "Qwen/Qwen3-8B"
    system_prompt: str = (
        "You are a helpful, concise assistant running inside a managed agent loop."
    )
    cors_origins: str = "http://localhost:3000"
    database_url: str = ""
    modal_app_name: str = "fully-managed-agent-vllm"
    modal_function_name: str = "serve"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
