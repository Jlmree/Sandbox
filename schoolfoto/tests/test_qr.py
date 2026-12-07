"""QR-herkenning onder lastige omstandigheden."""
import pytest

import kern
from helpers import maak_foto

TEKST = kern.qr_tekst_leerling("1234")

GEVALLEN = {
    "normaal": dict(),
    "klein_12pct": dict(kaart_frac=0.12),
    "klein_8pct": dict(kaart_frac=0.08),
    "groot_60pct": dict(kaart_frac=0.6),
    "scheef_20": dict(draai=20),
    "kwartslag": dict(draai=90),
    "ondersteboven": dict(draai=180),
    "perspectief": dict(perspectief=True),
    "wazig": dict(blur=3.0),
    "donker": dict(donker=0.35),
    "overbelicht": dict(donker=1.6),
    "24mp": dict(b=6000, h=4000, kaart_frac=0.15),
    "lage_jpeg_kwaliteit": dict(kwaliteit=30),
    "staand": dict(b=2000, h=3000),
}


@pytest.mark.parametrize("naam", list(GEVALLEN))
def test_herkenning(tmp_path, naam):
    p = maak_foto(tmp_path / f"{naam}.jpg", qr=TEKST, tijd=0, seed=1, **GEVALLEN[naam])
    assert kern.lees_qr(p) == TEKST


def test_png_en_tiff(tmp_path):
    for ext in (".png", ".tif"):
        p = maak_foto(tmp_path / f"a{ext}", qr=TEKST, tijd=0, seed=2)
        assert kern.lees_qr(p) == TEKST


def test_geen_qr(tmp_path):
    for i in range(5):
        assert kern.lees_qr(maak_foto(tmp_path / f"{i}.jpg", tijd=0, seed=i)) is None


def test_vreemde_qr_wordt_genegeerd(tmp_path):
    # bv. een QR-code op een poster in de klas
    p = maak_foto(tmp_path / "a.jpg", qr="https://www.voorbeeld.nl", tijd=0, seed=3)
    assert kern.lees_qr(p) is None


def test_kapot_bestand(tmp_path):
    p = tmp_path / "kapot.jpg"
    p.write_bytes(b"geen foto")
    assert kern.lees_qr(p) is None
    goed = maak_foto(tmp_path / "goed.jpg", qr=TEKST, tijd=0, seed=4)
    half = tmp_path / "half.jpg"
    half.write_bytes(goed.read_bytes()[: len(goed.read_bytes()) // 3])
    kern.lees_qr(half)  # mag niet crashen


def test_leeg_bestand(tmp_path):
    p = tmp_path / "leeg.jpg"
    p.write_bytes(b"")
    assert kern.lees_qr(p) is None


def test_rare_tekens_in_pad(tmp_path):
    p = maak_foto(tmp_path / "Fotodag Zoë's school #1" / "IMG 0001 (kopie).jpg", qr=TEKST, tijd=0, seed=5)
    assert kern.lees_qr(p) == TEKST


def test_klaskaartje_met_rare_klasnaam(tmp_path):
    t = kern.qr_tekst_klas("Groep 1/2A | Zoë")
    p = maak_foto(tmp_path / "a.jpg", qr=t, tijd=0, seed=6)
    assert kern.lees_qr(p) == t


def test_opnametijd_zonder_exif_valt_terug_op_bestandstijd(tmp_path):
    p = maak_foto(tmp_path / "a.jpg", tijd=1765000000, exif=False, seed=7)
    assert kern.opnametijd(p).startswith("2025-12")


def test_opnametijd_kapot_bestand(tmp_path):
    p = tmp_path / "kapot.jpg"
    p.write_bytes(b"x")
    assert kern.opnametijd(p)
