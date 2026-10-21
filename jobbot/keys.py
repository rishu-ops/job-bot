"""Decrypt API keys the website stored (AES-256-GCM, base64(iv | ciphertext | tag))."""

import base64
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def decrypt(stored: str) -> str:
    key = base64.b64decode(os.environ["ENCRYPTION_KEY"])
    raw = base64.b64decode(stored)
    return AESGCM(key).decrypt(raw[:12], raw[12:], None).decode()
