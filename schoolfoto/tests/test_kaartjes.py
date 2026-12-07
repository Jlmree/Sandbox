"""Naamkaartjes-PDF: alle kaartjes leesbaar, lastige namen, grote school."""
import shutil
import subprocess
import sys

import pytest
from PIL import Image

import kern

heeft_poppler = pytest.mark.skipif(shutil.which("pdftoppm") is None, reason="pdftoppm niet aanwezig")


def render(pdf, map_, dpi=100):
    subprocess.run(["pdftoppm", "-r", str(dpi), "-png", str(pdf), str(map_ / "p")], check=True)
    return sorted(map_.glob("p-*.png"))


def kaartjes_op_pagina(png):
    pg = Image.open(png).convert("RGB")
    w, h = pg.size
    m = int(w * 10 / 210)
    kw, kh = (w - 2 * m) // 2, (h - 2 * m) // 4
    for r in range(4):
        for k in range(2):
            yield pg.crop((m + k * kw, m + r * kh, m + (k + 1) * kw, m + (r + 1) * kh))


@heeft_poppler
def test_alle_kaartjes_leesbaar(tmp_path):
    ll = [kern.Leerling(f"{i}", "Şükrü" if i == 3 else f"Kind{i}", "Yılmaz-Łukasiewicz van den Broeke-Achternaam",
                        "Groep 1/2A" if i < 6 else "Groep 8") for i in range(1, 12)]
    pdf = kern.maak_kaartjes_pdf(ll, tmp_path / "k.pdf", "Basisschool De Lange Schoolnaam Om Te Testen")
    pngs = render(pdf, tmp_path)
    assert len(pngs) == 2                                  # elke klas een nieuwe pagina
    gelezen = []
    for i, png in enumerate(pngs):
        for j, kaart in enumerate(kaartjes_op_pagina(png)):
            p = tmp_path / f"kaart_{i}_{j}.jpg"
            kaart.save(p)
            t = kern.lees_qr(p)
            if t:
                gelezen.append(t)
    verwacht = {kern.qr_tekst_leerling(l.id) for l in ll} | {kern.qr_tekst_klas("Groep 1/2A"), kern.qr_tekst_klas("Groep 8")}
    assert set(gelezen) == verwacht


def test_unicode_lettertype_aanwezig():
    assert kern._lettertype()[0] == "SF-Normaal", "geen lettertype met ş/ı/ł gevonden"


def test_lettertekens_in_pdf(tmp_path):
    if shutil.which("pdftotext") is None:
        pytest.skip()
    pdf = kern.maak_kaartjes_pdf([kern.Leerling("1", "Şükrü", "Yılmaz", "4"), kern.Leerling("2", "Łucja", "Wójcik", "4")],
                                 tmp_path / "k.pdf")
    tekst = subprocess.run(["pdftotext", str(pdf), "-"], capture_output=True, text=True).stdout
    assert "Şükrü Yılmaz" in tekst and "Łucja Wójcik" in tekst


def test_grote_school(tmp_path):
    ll = [kern.Leerling(str(i), f"Voornaam{i}", f"Achternaam{i}", f"Groep {1 + i % 16}") for i in range(420)]
    pdf = kern.maak_kaartjes_pdf(ll, tmp_path / "k.pdf")
    assert pdf.stat().st_size < 15_000_000
