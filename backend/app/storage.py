"""Storage backend abstraction."""

import os
from abc import ABC, abstractmethod
from pathlib import Path


class StorageBackend(ABC):
    @abstractmethod
    def save(self, data: bytes, filename: str) -> str:
        """Save bytes to storage and return the full path."""
        ...

    @abstractmethod
    def load(self, path: str) -> bytes:
        """Load bytes from storage path."""
        ...


class LocalStorage(StorageBackend):
    """Stores files on the local filesystem under base_dir."""

    def __init__(self, base_dir: str) -> None:
        self.base_dir = Path(base_dir)
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def save(self, data: bytes, filename: str) -> str:
        dest = self.base_dir / filename
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        return str(dest)

    def load(self, path: str) -> bytes:
        return Path(path).read_bytes()


def get_storage() -> LocalStorage:
    """Return the configured storage backend (FastAPI dependency)."""
    from .config import settings
    return LocalStorage(settings.STORAGE_DIR)
