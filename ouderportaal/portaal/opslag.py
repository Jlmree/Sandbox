"""Bestanden op schijf: altijd versleuteld (Fernet / AES), onder een willekeurige naam."""
from __future__ import annotations

import io
import secrets
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken
from PIL import Image, ImageOps

MAX_PREVIEW = 1600          # pixels, langste zijde
MAX_UPLOAD = 60 * 1024 * 1024


class OngeldigeFoto(ValueError):
    pass


class Opslag:
    def __init__(self, map_: Path, sleutel: bytes):
        self.map = Path(map_)
        self.map.mkdir(parents=True, exist_ok=True)
        self.f = Fernet(sleutel)

    def _pad(self, naam: str) -> Path:
        if not naam or "/" in naam or "\\" in naam or naam.startswith("."):
            raise ValueError("ongeldige bestandsnaam")
        return self.map / naam[:2] / naam

    def bewaar(self, inhoud: bytes) -> str:
        naam = secrets.token_hex(16)
        pad = self._pad(naam)
        pad.parent.mkdir(parents=True, exist_ok=True)
        tmp = pad.with_suffix(".tmp")
        tmp.write_bytes(self.f.encrypt(inhoud))
        tmp.replace(pad)
        return naam

    def lees(self, naam: str) -> bytes:
        try:
            return self.f.decrypt(self._pad(naam).read_bytes())
        except (FileNotFoundError, InvalidToken) as ex:
            raise FileNotFoundError(naam) from ex

    def wis(self, naam: str | None):
        if not naam:
            return
        try:
            self._pad(naam).unlink()
        except (FileNotFoundError, ValueError):
            pass


def schone_jpeg(inhoud: bytes, max_zijde: int | None = MAX_PREVIEW, kwaliteit: int = 82) -> bytes:
    """Opent de afbeelding opnieuw en slaat hem op als JPEG zonder EXIF/GPS of andere metadata.

    Zo komt er nooit iets anders dan een foto in het portaal, en geen locatie of cameragegevens.
    """
    if len(inhoud) > MAX_UPLOAD:
        raise OngeldigeFoto("bestand te groot")
    try:
        with Image.open(io.BytesIO(inhoud)) as im:
            if im.format not in ("JPEG", "PNG", "TIFF"):
                raise OngeldigeFoto("alleen JPEG, PNG of TIFF")
            icc = im.info.get("icc_profile")
            im = ImageOps.exif_transpose(im)
            im = im.convert("RGB")
            if max_zijde:
                im.thumbnail((max_zijde, max_zijde), Image.Resampling.LANCZOS)
            uit = io.BytesIO()
            extra = {"icc_profile": icc} if icc else {}
            im.save(uit, "JPEG", quality=kwaliteit, optimize=True, **extra)
            return uit.getvalue()
    except OngeldigeFoto:
        raise
    except Exception as ex:
        raise OngeldigeFoto("geen geldige afbeelding") from ex
