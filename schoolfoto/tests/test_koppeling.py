"""Koppeling met het ouderportaal: codes, voorbeeldfoto's, uploaden en bestellingen verwerken."""
import io
from pathlib import Path

import pytest
from PIL import Image

import kern
import koppeling as portaal
from test_project import KINDEREN, L, fotoreeks, lijst


@pytest.fixture
def proj(tmp_path):
    p = kern.Project(tmp_path / "project")
    p.schoolnaam = "De Regenboog"
    p.importeer_leerlingen(lijst(tmp_path / "l.xlsx", KINDEREN))
    # Jan (1) en Noah (3) op de foto, plus een klasfoto van groep 3; Emma en Sophie niet
    fotoreeks(tmp_path / "fotos", [L("1"), None, None, kern.qr_tekst_klas("Groep 3"), None, L("3"), None])
    p.scan_map(tmp_path / "fotos")
    return p


class NepPortaal(portaal.PortaalClient):
    """Doet alsof het het portaal is en onthoudt wat er binnenkomt."""

    def __init__(self):
        super().__init__("http://localhost:1", "sleutel")
        self.fotodag = None
        self.fotos = {}
        self.downloads = {}
        self.verwerkt = []
        self.bestellingen = []

    def verzoek(self, methode, pad, json_body=None, velden=None, bestand=None):
        delen = pad.split("?")[0].strip("/").split("/")
        if delen[-1] == "hallo":
            return {"ok": True, "naam": "Testportaal"}
        if methode == "PUT" and delen[-2] == "fotodagen":
            self.fotodag = json_body
            return {"ok": True}
        if methode == "GET" and delen[-1] == "fotos":
            return {"fotos": [{"id": k} for k in self.fotos]}
        if methode == "PUT" and delen[-2] == "fotos":
            self.fotos[delen[-1]] = (velden, bestand[1])
            return {"ok": True}
        if methode == "DELETE":
            self.fotos.pop(delen[-1], None)
            return {"ok": True}
        if methode == "GET" and delen[-1] == "bestellingen":
            return {"bestellingen": [b for b in self.bestellingen if b["nummer"] not in self.verwerkt]}
        if methode == "PUT" and delen[-2] == "downloads":
            self.downloads[(delen[-3], delen[-1])] = bestand[1]
            return {"ok": True}
        if methode == "POST" and delen[-1] == "verwerkt":
            self.verwerkt.append(delen[-2])
            return {"ok": True}
        raise AssertionError((methode, pad))


def test_codes_uniek_en_blijvend(proj):
    pp = portaal.PortaalProject.laden(proj)
    assert pp.zorg_codes(proj.leerlingen.values()) == 4
    codes = {k["code"] for k in pp.kinderen.values()}
    assert len(codes) == 4 and all(len(c) == 12 and set(c) <= set(portaal.ALFABET) for c in codes)
    pp.opslaan(proj)
    opnieuw = portaal.PortaalProject.laden(proj)
    assert opnieuw.zorg_codes(proj.leerlingen.values()) == 0
    assert opnieuw.kinderen == pp.kinderen
    oud = opnieuw.kinderen["1"]["code"]
    assert opnieuw.vervang_code("1") != oud


def test_producten_lezen():
    p = portaal.lees_producten("Afdruk 13x18 = 7,50\n\n# opmerking\nDigitaal bestand = €4.95\nFotoset = 20")
    assert [(x["naam"], x["prijs_cent"], x["digitaal"]) for x in p] == [
        ("Afdruk 13x18", 750, False), ("Digitaal bestand", 495, True), ("Fotoset", 2000, False)]
    assert portaal.lees_producten(portaal.producten_als_tekst(p)) == p
    with pytest.raises(ValueError):
        portaal.lees_producten("Afdruk zonder prijs")


def test_preview_klein_met_watermerk_zonder_exif(tmp_path):
    from helpers import maak_foto
    pad = maak_foto(tmp_path / "a.jpg", tijd=1765000000, b=3000, h=2000, seed=1)
    zonder = Image.open(io.BytesIO(portaal.maak_preview(pad, watermerk="")))
    met = Image.open(io.BytesIO(portaal.maak_preview(pad, watermerk="VOORBEELD")))
    assert max(met.size) == 1600 and not met.getexif()
    # Het watermerk verandert de foto zichtbaar
    verschil = sum(abs(a - b) for a, b in zip(zonder.convert("L").getdata(), met.convert("L").getdata()))
    assert verschil / (met.size[0] * met.size[1]) > 2


def test_uploaden_alleen_wat_nodig_is(proj):
    pp = portaal.PortaalProject.laden(proj)
    neppe = NepPortaal()
    r = portaal.uploaden(proj, pp, neppe)
    assert r["kinderen"] == 2                         # Emma en Sophie hebben geen foto's
    kinderen = neppe.fotodag["kinderen"]
    assert {k["voornaam"] for k in kinderen} == {"Jan", "Noah"}
    assert all(set(k) == {"id", "code", "voornaam", "klas"} for k in kinderen)    # geen achternaam of nummer
    assert "Jansen" not in str(neppe.fotodag) and '"1"' not in str(neppe.fotodag)
    soorten = sorted(v[0]["soort"] for v in neppe.fotos.values())
    assert soorten == ["kind", "kind", "kind", "klas"]          # 2 Jan, 1 Noah, 1 klasfoto groep 3
    for _, data in neppe.fotos.values():
        assert max(Image.open(io.BytesIO(data)).size) <= 1600
    # Tweede keer: niets veranderd, niets opnieuw
    assert portaal.uploaden(proj, pp, neppe)["geupload"] == 0
    # Foto bewust weggegooid: verdwijnt ook online
    f = proj.fotos_van("1")[0]
    proj.wijs_toe([f], kern.WEG)
    r = portaal.uploaden(proj, pp, neppe)
    assert r["verwijderd"] == 1 and portaal.foto_id(f.pad) not in neppe.fotos


def test_bestellingen_verwerken(proj, tmp_path):
    pp = portaal.PortaalProject.laden(proj)
    neppe = NepPortaal()
    portaal.uploaden(proj, pp, neppe)
    jan, noah = pp.kinderen["1"]["pid"], pp.kinderen["3"]["pid"]
    f_jan = portaal.foto_id(proj.fotos_van("1")[0].pad)
    f_noah = portaal.foto_id(proj.fotos_van("3")[0].pad)
    f_klas = portaal.foto_id(proj.fotos_van("KLAS:Groep 3")[0].pad)
    neppe.bestellingen = [{"nummer": "26-AAAAAA", "regels": [
        {"foto": f_jan, "kinderen": [jan], "product": "13x18", "productnaam": "Afdruk 13x18", "aantal": 2, "digitaal": False},
        {"foto": f_klas, "kinderen": [jan], "product": "20x30", "productnaam": "Afdruk 20x30", "aantal": 1, "digitaal": False},
        {"foto": f_noah, "kinderen": [noah], "product": "digitaal", "productnaam": "Digitaal bestand", "aantal": 1, "digitaal": True},
    ]}]
    uit = tmp_path / "bestellingen"
    r = portaal.bestellingen_verwerken(proj, pp, neppe, uit)
    assert r == {"bestellingen": 1, "afdrukken": 3, "digitaal": 1, "problemen": []}
    bestanden = sorted(p.relative_to(uit).as_posix() for p in (uit / "Afdrukken").rglob("*.jpg"))
    assert len(bestanden) == 2
    assert bestanden[0].startswith("Afdrukken/Afdruk_13x18/Groep_3/Groep_3_Jansen_Jan_26-AAAAAA_") and bestanden[0].endswith("_2x.jpg")
    assert bestanden[1].startswith("Afdrukken/Afdruk_20x30/Groep_3/")
    # Envelop gaat naar Jan (laagste groep), ook voor Noah's digitale foto
    lijst_tekst = (uit / "Uitdeellijst.csv").read_text(encoding="utf-8-sig")
    assert lijst_tekst.count("Jan Jansen") >= 3
    assert ("26-AAAAAA", f_noah) in neppe.downloads
    assert neppe.verwerkt == ["26-AAAAAA"]
    # Nog een keer ophalen: niets nieuws
    assert portaal.bestellingen_verwerken(proj, pp, neppe, uit)["bestellingen"] == 0


def test_inlogkaartjes_pdf(proj, tmp_path):
    pp = portaal.PortaalProject.laden(proj)
    pad = portaal.maak_inlogkaartjes_pdf(proj, pp, "https://fotos.example.nl", tmp_path / "kaartjes.pdf")
    data = pad.read_bytes()
    assert data.startswith(b"%PDF") and len(data) > 2000
    assert len(pp.kinderen) == 4


def test_alleen_https(proj):
    with pytest.raises(portaal.PortaalFout):
        portaal.PortaalClient("http://fotos.example.nl", "x")
    portaal.PortaalClient("https://fotos.example.nl", "x")


def test_nieuwe_code_ontkoppelt_en_oude_bestellingen_blijven_vindbaar(proj):
    pp = portaal.PortaalProject.laden(proj)
    neppe = NepPortaal()
    portaal.uploaden(proj, pp, neppe)
    oud_pid, oud_code = pp.kinderen["1"]["pid"], pp.kinderen["1"]["code"]
    pp.vervang_code("1")
    assert pp.kinderen["1"]["pid"] != oud_pid and pp.kinderen["1"]["code"] != oud_code
    r = portaal.uploaden(proj, pp, neppe)
    assert r["geupload"] == 2                         # Jan's foto's horen nu bij het nieuwe id
    assert {k["id"] for k in neppe.fotodag["kinderen"]} >= {pp.kinderen["1"]["pid"]}
    assert oud_pid not in {k["id"] for k in neppe.fotodag["kinderen"]}
    assert pp.leerling_van_pid(proj, oud_pid).voornaam == "Jan"


def test_bestelling_met_probleem_tweede_keer_niet_dubbel_op_lijst(proj, tmp_path):
    pp = portaal.PortaalProject.laden(proj)
    neppe = NepPortaal()
    portaal.uploaden(proj, pp, neppe)
    jan = pp.kinderen["1"]["pid"]
    f_jan = portaal.foto_id(proj.fotos_van("1")[0].pad)
    neppe.bestellingen = [{"nummer": "26-BBBBBB", "mogelijk_dubbel_met": "26-AAAAAA", "regels": [
        {"foto": f_jan, "kinderen": [jan], "product": "13x18", "productnaam": "Afdruk 13x18", "aantal": 1, "digitaal": False},
        {"foto": "bestaatniet", "kinderen": [jan], "product": "13x18", "productnaam": "Afdruk 13x18", "aantal": 1, "digitaal": False},
    ]}]
    uit = tmp_path / "bestellingen"
    r = portaal.bestellingen_verwerken(proj, pp, neppe, uit)
    assert any("twee keer betaald" in p for p in r["problemen"])
    assert any("niet gevonden" in p for p in r["problemen"])
    assert neppe.verwerkt == []                      # blijft openstaan tot het probleem is opgelost
    r = portaal.bestellingen_verwerken(proj, pp, neppe, uit)
    assert r["afdrukken"] == 0                       # Jan's afdruk was er al
    assert (uit / "Uitdeellijst.csv").read_text(encoding="utf-8-sig").count("26-BBBBBB") == 1
    assert portaal.PortaalProject.laden(proj).klaargezet == [f"26-BBBBBB|{f_jan}|13x18"]
