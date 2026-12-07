"""Hulpmiddelen voor de tests: nepfoto's met en zonder QR-kaartje."""
import os
import random
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import numpy as np
import qrcode
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

BASIS_TIJD = 1765000000


def qr_beeld(tekst, maat):
    q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=10, border=2)
    q.add_data(tekst)
    q.make(fit=True)
    return q.make_image().get_image().convert("RGB").resize((maat, maat), Image.NEAREST)


def kaartje(tekst, maat):
    """Wit kaartje met QR en wat 'tekst'-balken eronder, zoals het geprinte kaartje."""
    k = Image.new("RGB", (int(maat * 1.4), int(maat * 1.35)), "white")
    k.paste(qr_beeld(tekst, maat), (int(maat * 0.2), int(maat * 0.05)))
    d = ImageDraw.Draw(k)
    d.rectangle([maat * 0.3, maat * 1.12, maat * 1.1, maat * 1.2], fill="black")
    return k


def achtergrond(b, h, rnd):
    arr = rnd.integers(60, 200, size=(h // 40 + 1, b // 40 + 1, 3), dtype=np.uint8)
    im = Image.fromarray(arr).resize((b, h), Image.BILINEAR)
    d = ImageDraw.Draw(im)
    for _ in range(12):
        x, y = int(rnd.integers(0, b)), int(rnd.integers(0, h))
        r = int(rnd.integers(b // 30, b // 6))
        d.ellipse([x, y, x + r, y + r], fill=tuple(int(v) for v in rnd.integers(0, 255, 3)))
    return im


def maak_foto(pad, qr=None, tijd=None, b=3000, h=2000, kaart_frac=0.25, draai=0, blur=0.0,
              donker=1.0, perspectief=False, exif=True, oriëntatie=None, seed=None, kwaliteit=85):
    rnd = np.random.default_rng(seed)
    im = achtergrond(b, h, rnd)
    if qr:
        maat = int(min(b, h) * kaart_frac)
        k = kaartje(qr, maat)
        if perspectief:
            w, hh = k.size
            # licht scheef gefotografeerd kaartje
            k = k.transform((w, hh), Image.Transform.PERSPECTIVE,
                            (1, 0.15, -40, 0.05, 1, -20, 0.0002, 0.0001), fillcolor=(120, 120, 120))
        if draai:
            k = k.rotate(draai, expand=True, fillcolor=(120, 120, 120))
        im.paste(k, ((b - k.width) // 2, (h - k.height) // 2))
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    if donker != 1.0:
        im = ImageEnhance.Brightness(im).enhance(donker)
    pad = Path(pad)
    pad.parent.mkdir(parents=True, exist_ok=True)
    kw = {}
    if exif and tijd is not None:
        ex = Image.Exif()
        ex[306] = time.strftime("%Y:%m:%d %H:%M:%S", time.gmtime(tijd))
        if oriëntatie:
            ex[274] = oriëntatie
        kw["exif"] = ex
    if pad.suffix.lower() in (".jpg", ".jpeg"):
        im.save(pad, quality=kwaliteit, **kw)
    else:
        im.save(pad, **kw)
    if tijd is not None:
        os.utime(pad, (tijd, tijd))
    return pad
