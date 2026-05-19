"""Persistent runtime settings stored alongside the backend.

These overlay environment variables so that the user can change the
Anthropic API key and model from the UI without restarting the server.
"""

import json
from pathlib import Path

_FILE = Path(__file__).parent.parent / "runtime_settings.json"


def load() -> dict:
    if _FILE.exists():
        try:
            return json.loads(_FILE.read_text())
        except Exception:
            return {}
    return {}


def save(updates: dict) -> dict:
    current = load()
    current.update({k: v for k, v in updates.items() if v is not None})
    _FILE.write_text(json.dumps(current, indent=2))
    return current
