"""Sorteren, opnieuw inlezen, handmatige correcties, opslaan en exporteren."""
import csv
import json
import os
import shutil
from pathlib import Path

import openpyxl
import pytest

import kern
from helpers import maak_foto

T0 = 1765000000


def lijst(pad, kinderen):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["Leerlingnummer", "Voornaam", "Achternaam", "Klas"])
    for k in kinderen:
        ws.append(list(k))
    wb.save(pad)
    return pad


KINDEREN = [(1, "Jan", "Jansen", "Groep 3"), (2, "Emma", "Vries", "Groep 3"), (3, "Noah", "Bakker", "Groep 4"),
            (4, "Sophie", "Dijk", "Groep 4")]


@pytest.fixture
def proj(tmp_path):
    p = kern.Project(tmp_path / "project")
    p.importeer_leerlingen(lijst(tmp_path / "l.xlsx", KINDEREN))
    return p


def fotoreeks(map_, reeks, start=T0, seed=0, **kw):
    """reeks: lijst van QR-teksten of None; elke foto 5 s later."""
    paden = []
    for i, qr in enumerate(reeks):
        paden.append(maak_foto(Path(map_) / f"IMG_{i:04d}.jpg", qr=qr, tijd=start + 5 * i, seed=seed + i,
                               b=1500, h=1000, **kw))
    return paden


L = kern.qr_tekst_leerling


def toewijzing(p):
    return {f.naam: f.toegewezen for f in p.fotos}


def test_basisvolgorde(proj, tmp_path):
    fotoreeks(tmp_path / "f", [None, L("1"), None, None, L("2"), None, kern.qr_tekst_klas("Groep 3"), None])
    r = proj.scan_map(tmp_path / "f")
    assert r["kaartjes"] == 3
    t = toewijzing(proj)
    assert t["IMG_0000.jpg"] == kern.GEEN
    assert t["IMG_0001.jpg"] == kern.KAARTJE
    assert t["IMG_0002.jpg"] == t["IMG_0003.jpg"] == "1"
    assert t["IMG_0005.jpg"] == "2"
    assert t["IMG_0007.jpg"] == "KLAS:Groep 3"


def test_volgorde_op_tijd_niet_op_naam(proj, tmp_path):
    # Bestandsnummer loopt over van 9999 naar 0001: tijd moet winnen
    maak_foto(tmp_path / "f/IMG_9998.jpg", qr=L("1"), tijd=T0, b=1500, h=1000)
    maak_foto(tmp_path / "f/IMG_9999.jpg", tijd=T0 + 5, b=1500, h=1000)
    maak_foto(tmp_path / "f/IMG_0001.jpg", tijd=T0 + 10, b=1500, h=1000)
    proj.scan_map(tmp_path / "f")
    assert toewijzing(proj)["IMG_0001.jpg"] == "1"


def test_zonder_exif(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("3"), None, None], exif=False)
    proj.scan_map(tmp_path / "f")
    assert len(proj.fotos_van("3")) == 2


def test_submappen_en_tweede_map(proj, tmp_path):
    fotoreeks(tmp_path / "kaart1/DCIM/100CANON", [L("1"), None])
    proj.scan_map(tmp_path / "kaart1")
    fotoreeks(tmp_path / "kaart2", [L("2"), None], start=T0 + 1000, seed=50)
    r = proj.scan_map(tmp_path / "kaart2")
    assert r["nieuw"] == 2
    assert len(proj.fotos_van("1")) == 1 and len(proj.fotos_van("2")) == 1
    # Nog eens dezelfde map: niets nieuws
    assert proj.scan_map(tmp_path / "kaart1")["nieuw"] == 0


def test_onbekend_kaartje_maakt_fotos_los(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("1"), None, L("999"), None, None])
    proj.scan_map(tmp_path / "f")
    assert len(proj.los()) == 2
    assert len(proj.onbekende_kaartjes()) == 1


def test_kapotte_bestanden_stoppen_de_scan_niet(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("1"), None])
    (tmp_path / "f/leeg.jpg").write_bytes(b"")
    (tmp_path / "f/kapot.JPG").write_bytes(b"onzin")
    (tmp_path / "f/._IMG_0001.jpg").write_bytes(b"mac-rommel")
    (tmp_path / "f/notities.txt").write_text("x")
    r = proj.scan_map(tmp_path / "f")
    assert r["nieuw"] == 4


def test_handmatig_blijft_staan_na_nieuwe_scan(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("1"), None, None])
    proj.scan_map(tmp_path / "f")
    f = proj.fotos_van("1")[1]
    proj.wijs_toe([f], "2")
    fotoreeks(tmp_path / "g", [L("3"), None], start=T0 + 1000, seed=20)
    proj.scan_map(tmp_path / "g")
    assert f.toegewezen == "2" and f.handmatig


def test_herimport_lijst_behoudt_toewijzing(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("1"), None, L("2"), None])
    proj.scan_map(tmp_path / "f")
    proj.wijs_toe(proj.fotos_van("2"), "4")
    # nieuwe lijst: kind 2 is vertrokken, er is een nieuw kind bij
    proj.importeer_leerlingen(lijst(tmp_path / "l2.xlsx", [KINDEREN[0], KINDEREN[2], KINDEREN[3], (5, "Nieuw", "Kind", "Groep 3")]))
    assert len(proj.fotos_van("1")) == 1
    assert len(proj.fotos_van("4")) == 1        # handmatig naar een kind dat er nog is: blijft
    # handmatig toegewezen aan een kind dat verdwijnt -> weer los, niet onzichtbaar
    proj.wijs_toe(proj.fotos_van("4"), "3")
    proj.importeer_leerlingen(lijst(tmp_path / "l3.xlsx", [KINDEREN[0]]))
    zichtbaar = len(proj.los()) + sum(len(proj.fotos_van(x)) for x in proj.leerlingen) + \
        len(proj.fotos_van(kern.KAARTJE))
    assert zichtbaar == len(proj.fotos)


def test_wijs_toe_vanaf_niet_herkend_kaartje(proj, tmp_path):
    # kaartje van kind 2 niet gefotografeerd: diens foto's staan bij kind 1
    fotoreeks(tmp_path / "f", [L("1"), None, None, None, None, L("3"), None])
    proj.scan_map(tmp_path / "f")
    fs = proj.fotos_van("1")
    assert len(fs) == 4
    n = proj.wijs_toe_vanaf(fs[2], "2")
    assert n == 2
    assert len(proj.fotos_van("1")) == 2 and len(proj.fotos_van("2")) == 2 and len(proj.fotos_van("3")) == 1


def test_verdacht_veel_fotos(tmp_path):
    p = kern.Project(tmp_path / "p")
    p.importeer_leerlingen(lijst(tmp_path / "l.xlsx", [(i, f"K{i}", "X", "1") for i in range(1, 8)]))
    reeks = []
    for i in range(1, 8):
        if i == 4:
            reeks += [None, None, None]             # kaartje van kind 4 niet gefotografeerd
            continue
        reeks += [L(str(i)), None, None, None]
    fotoreeks(tmp_path / "f", reeks)
    p.scan_map(tmp_path / "f")
    assert [l.id for l in p.verdacht()] == ["3"]


def test_stoppen(proj, tmp_path):
    fotoreeks(tmp_path / "f", [None] * 30)
    teller = {"n": 0}

    def stop():
        teller["n"] += 1
        return teller["n"] >= 3
    r = proj.scan_map(tmp_path / "f", stop=stop)
    assert r["gestopt"] and r["nieuw"] < 30
    assert proj.scan_map(tmp_path / "f")["nieuw"] == 30 - r["nieuw"]   # verder waar je was


def test_opslaan_laden_en_beschadigd(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("1"), None])
    proj.scan_map(tmp_path / "f")
    proj.fotos[1].favoriet = True
    proj.opslaan()
    proj.opslaan()
    q = kern.Project.laden(proj.map)
    assert len(q.fotos) == 2 and q.fotos[1].favoriet and q.fotomappen
    proj.bestand.write_text("{kapot", encoding="utf-8")       # bv. stroom uitgevallen
    r = kern.Project.laden(proj.map)
    assert len(r.fotos) == 2


def test_projectmap_in_fotomap_wordt_overgeslagen(tmp_path):
    p = kern.Project(tmp_path / "f" / "project")
    p.importeer_leerlingen(lijst(tmp_path / "l.xlsx", KINDEREN))
    fotoreeks(tmp_path / "f", [L("1"), None])
    p.opslaan()
    (p.map / ".miniaturen").mkdir()
    maak_foto(p.map / ".miniaturen" / "abc.jpg", tijd=T0, b=100, h=100)
    assert p.scan_map(tmp_path / "f")["nieuw"] == 2


# ---------------------------------------------------------------- export
def test_export_structuur_en_csv(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("1"), None, None, L("2"), None, kern.qr_tekst_klas("Groep 3"), None])
    proj.scan_map(tmp_path / "f")
    proj.fotos_van("1")[0].favoriet = True
    r = proj.exporteer(tmp_path / "uit")
    assert r == {"gekopieerd": 4, "zonder_foto": 2, "ontbreekt": 0, "opgeruimd": 0}
    assert (tmp_path / "uit/Groep_3/Jansen_Jan_1/Groep_3_Jansen_Jan_01.jpg").exists()
    assert (tmp_path / "uit/Groep_3/_Groepsfoto/Groep_3_groepsfoto_01.jpg").exists()
    rijen = list(csv.reader(open(tmp_path / "uit/overzicht_fotos.csv", encoding="utf-8-sig"), delimiter=";"))
    assert rijen[1][5] == "ja" and rijen[-1][1] == "Groepsfoto" and rijen[-1][2] == "Groep 3"
    # originelen onaangeroerd
    assert len(list((tmp_path / "f").iterdir())) == 7


def test_herexport_ruimt_verkeerde_fotos_op(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("1"), None, None, L("2"), None])
    proj.scan_map(tmp_path / "f")
    proj.exporteer(tmp_path / "uit")
    # foto 2 van Jan blijkt van Emma te zijn
    proj.wijs_toe([proj.fotos_van("1")[1]], "2")
    eigen = tmp_path / "uit/eigen_notitie.txt"
    eigen.write_text("van de fotograaf")
    r = proj.exporteer(tmp_path / "uit")
    jan = sorted(p.name for p in (tmp_path / "uit/Groep_3/Jansen_Jan_1").iterdir())
    emma = sorted(p.name for p in (tmp_path / "uit/Groep_3/Vries_Emma_2").iterdir())
    assert jan == ["Groep_3_Jansen_Jan_01.jpg"]
    assert emma == ["Groep_3_Vries_Emma_01.jpg", "Groep_3_Vries_Emma_02.jpg"]
    assert r["opgeruimd"] == 1 and eigen.exists()
    # en de inhoud klopt echt (niet alleen de naam)
    m = json.loads((tmp_path / "uit/.schoolfoto_export.json").read_text())
    assert m["Groep_3/Jansen_Jan_1/Groep_3_Jansen_Jan_01.jpg"].split("|")[0].endswith("IMG_0001.jpg")


def test_herexport_kind_zonder_fotos_meer(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("1"), None])
    proj.scan_map(tmp_path / "f")
    proj.exporteer(tmp_path / "uit")
    proj.wijs_toe(proj.fotos_van("1"), kern.WEG)
    proj.exporteer(tmp_path / "uit")
    assert not (tmp_path / "uit/Groep_3/Jansen_Jan_1").exists()


def test_exportmap_niet_opnieuw_inlezen(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("1"), None])
    proj.scan_map(tmp_path / "f")
    with pytest.raises(ValueError):
        proj.exporteer(tmp_path / "f" / "export")        # in de fotomap: geweigerd
    proj.exporteer(tmp_path / "uit")
    assert proj.scan_map(tmp_path)["nieuw"] == 0           # bovenliggende map: export niet dubbel


def test_ontbrekend_origineel(proj, tmp_path):
    fotoreeks(tmp_path / "f", [L("1"), None, None])
    proj.scan_map(tmp_path / "f")
    os.remove(proj.fotos_van("1")[0].pad)
    assert len(proj.ontbrekende_originelen()) == 1
    r = proj.exporteer(tmp_path / "uit")
    assert r["ontbreekt"] == 1 and r["gekopieerd"] == 1


def test_lastige_namen_in_export(tmp_path):
    p = kern.Project(tmp_path / "p")
    p.importeer_leerlingen(lijst(tmp_path / "l.xlsx", [
        ("CON", "Şükrü", "Yılmaz", "Groep 1/2A"), (None, "Zoë", "O'Brien", "Groep 1/2A"),
        (None, "Jan", "Jansen", "AUX"), (None, "Jan", "Jansen", "AUX"),
        (None, "A" * 80, "B" * 80, "Groep 8")]))
    reeks = []
    for l in p.leerlingen_gesorteerd():
        reeks += [L(l.id), None]
    fotoreeks(tmp_path / "f", reeks)
    p.scan_map(tmp_path / "f")
    r = p.exporteer(tmp_path / "uit")
    assert r["gekopieerd"] == 5
    for pad in (tmp_path / "uit").rglob("*"):
        rel = pad.relative_to(tmp_path / "uit")
        for deel in rel.parts:
            assert deel.split(".")[0].upper() not in {"CON", "AUX", "NUL", "PRN"}
            assert len(deel) <= 150
            assert all(c.isalnum() or c in "_-." for c in deel), deel
    jansens = list((tmp_path / "uit/_AUX").glob("Jansen_Jan_*"))
    assert len(jansens) == 2                                 # twee Jan Jansens: twee mappen
