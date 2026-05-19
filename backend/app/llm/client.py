"""Multi-provider LLM client.

Reads provider/model/key from runtime_settings.json first (set via the
Settings UI), falling back to env vars from config.py.

Supported providers:
  anthropic  — Anthropic Claude (uses anthropic SDK)
  openai     — OpenAI (uses openai SDK)
  custom     — Any OpenAI-compatible endpoint (Ollama, Together AI, LM Studio…)
               Requires base_url to be set.
"""

from __future__ import annotations
from ..config import settings
from ..settings_store import load as _load_runtime


def _resolve() -> dict:
    """Return resolved {provider, model, api_key, base_url} from runtime then env."""
    rt = _load_runtime()

    provider = rt.get("provider") or settings.LLM_PROVIDER or "anthropic"
    model = rt.get("model") or rt.get("anthropic_model") or settings.ANTHROPIC_MODEL
    base_url = rt.get("base_url") or settings.LLM_BASE_URL or None

    if provider == "anthropic":
        api_key = rt.get("api_key") or rt.get("anthropic_api_key") or settings.ANTHROPIC_API_KEY
    else:
        api_key = rt.get("api_key") or settings.OPENAI_API_KEY

    return {
        "provider": provider,
        "model": model,
        "api_key": api_key,
        "base_url": base_url or None,
    }


class LLMClient:
    """Abstract interface — subclasses implement `complete`."""

    def complete(self, system: str, user: str) -> str:
        raise NotImplementedError


class _AnthropicClient(LLMClient):
    def __init__(self, api_key: str, model: str) -> None:
        import anthropic
        self._client = anthropic.Anthropic(api_key=api_key)
        self._model = model

    def complete(self, system: str, user: str) -> str:
        msg = self._client.messages.create(
            model=self._model,
            max_tokens=4096,
            system=system,
            messages=[{"role": "user", "content": user}],
        )
        return msg.content[0].text


class _OpenAIClient(LLMClient):
    def __init__(self, api_key: str, model: str, base_url: str | None = None) -> None:
        from openai import OpenAI
        kwargs: dict = {"api_key": api_key or "none"}
        if base_url:
            # Strip /chat/completions suffix — the SDK appends it automatically
            clean = base_url.rstrip("/")
            if clean.endswith("/chat/completions"):
                clean = clean[: -len("/chat/completions")]
            kwargs["base_url"] = clean
        self._client = OpenAI(**kwargs)
        self._model = model

    def complete(self, system: str, user: str) -> str:
        resp = self._client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        )
        return resp.choices[0].message.content or ""


def get_llm_client() -> LLMClient:
    """Return a fresh LLMClient using the current runtime settings."""
    cfg = _resolve()
    if cfg["provider"] == "anthropic":
        return _AnthropicClient(api_key=cfg["api_key"], model=cfg["model"])
    else:
        return _OpenAIClient(
            api_key=cfg["api_key"],
            model=cfg["model"],
            base_url=cfg["base_url"],
        )
