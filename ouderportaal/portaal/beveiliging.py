"""Codes, tokens en het afremmen van raadpogingen."""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import sqlite3
from datetime import timedelta

from .db import nu, tijd

# Zelfde alfabet als het sorteerprogramma: geen O/0, I/1/L, zodat overtypen niet misgaat.
ALFABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTE = 12          # 31^12 ≈ 2^59 mogelijkheden


def normaliseer_code(code: str) -> str:
    """Hoofdletters, zonder spaties of streepjes."""
    return re.sub(r"[\s\-_.]", "", str(code or "")).upper()[:40]


def geldig_formaat(code: str) -> bool:
    return len(code) == CODE_LENGTE and all(t in ALFABET for t in code)


def code_hmac(geheim: bytes, code: str) -> str:
    return hmac.new(geheim, b"code:" + normaliseer_code(code).encode(), hashlib.sha256).hexdigest()


def nieuwe_code() -> str:
    return "".join(secrets.choice(ALFABET) for _ in range(CODE_LENGTE))


def opmaak_code(code: str) -> str:
    c = normaliseer_code(code)
    return "-".join(c[i:i + 4] for i in range(0, len(c), 4))


def token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(t: str) -> str:
    return hashlib.sha256(t.encode()).hexdigest()


def gelijk(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


# ---- afremmen -----------------------------------------------------------------
GRENZEN = {
    # soort: (aantal, minuten)
    "code": (8, 15),        # foute toegangscodes per IP
    "mail": (4, 60),        # inlogmails per e-mailadres
    "mail-ip": (20, 60),    # inlogmails per IP
    "api": (10, 15),        # foute API-sleutels per IP
}


def te_veel(con: sqlite3.Connection, soort: str, wie: str) -> bool:
    aantal, minuten = GRENZEN[soort]
    sinds = tijd(nu() - timedelta(minutes=minuten))
    n = con.execute("SELECT COUNT(*) FROM poging WHERE sleutel = ? AND tijd >= ?",
                    (f"{soort}:{wie}", sinds)).fetchone()[0]
    return n >= aantal


def tel(con: sqlite3.Connection, soort: str, wie: str):
    con.execute("INSERT INTO poging (sleutel, tijd) VALUES (?, ?)", (f"{soort}:{wie}", tijd()))


def ruim_pogingen_op(con: sqlite3.Connection):
    con.execute("DELETE FROM poging WHERE tijd < ?", (tijd(nu() - timedelta(days=1)),))
