# -*- coding: utf-8 -*-
"""Password hashing (salted PBKDF2, stdlib-only) and a simple in-process login
throttle. Single-process, in-memory — same scope as the ACTIVE_TOKENS store in
main.py; a multi-worker deployment needs a shared store (Redis) for both."""
import hashlib
import hmac
import os
import time

PBKDF2_ITERATIONS = 310_000
_LEGACY_SALT = "mcnv_propoor_salt_"  # old hash_password() format, kept only to verify existing hashes


def hash_password(password: str, salt: bytes = None) -> str:
    salt = salt or os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def _verify_legacy(password: str, stored: str) -> bool:
    legacy = hashlib.sha256(f"{_LEGACY_SALT}{password}".encode("utf-8")).hexdigest()
    return hmac.compare_digest(legacy, stored)


def verify_password(password: str, stored: str) -> tuple:
    """Return (valid, needs_rehash). Accepts both the current PBKDF2 format and
    the legacy unsalted-SHA256 format so existing accounts keep working; a
    successful legacy login is reported as needing a rehash so the caller can
    upgrade it transparently."""
    if stored.startswith("pbkdf2_sha256$"):
        try:
            _, iters, salt_hex, hash_hex = stored.split("$")
            digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iters))
            return hmac.compare_digest(digest.hex(), hash_hex), int(iters) < PBKDF2_ITERATIONS
        except (ValueError, TypeError):
            return False, False
    return _verify_legacy(password, stored), True


class LoginThrottle:
    """Blocks further attempts for a username+client key after too many failures
    in a sliding window, to slow down password-guessing. Not a substitute for
    a WAF/reverse-proxy rate limiter in production."""

    def __init__(self, max_attempts=5, window_seconds=600, lockout_seconds=600):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self.lockout_seconds = lockout_seconds
        self._fails: dict = {}  # key -> [timestamps]

    def _prune(self, key, now):
        self._fails[key] = [ts for ts in self._fails.get(key, []) if now - ts < self.window_seconds]

    def blocked_seconds(self, key: str) -> int:
        now = time.time()
        self._prune(key, now)
        fails = self._fails.get(key, [])
        if len(fails) < self.max_attempts:
            return 0
        remaining = self.lockout_seconds - (now - fails[-1])
        return max(0, int(remaining))

    def register_failure(self, key: str):
        now = time.time()
        self._prune(key, now)
        self._fails.setdefault(key, []).append(now)

    def clear(self, key: str):
        self._fails.pop(key, None)
