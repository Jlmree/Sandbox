"""Het echte sorteerprogramma tegen het echte portaal: van fotodag tot download."""
import re
import sys
from pathlib import Path

import pytest

SORTEER = Path(__file__).resolve().parents[2] / "schoolfoto"
sys.path.insert(0, str(SORTEER))
sys.path.insert(0, str(SORTEER / "tests"))

kern = pytest.importorskip("kern")
sp = pytest.importorskip("koppeling")

from test_project import KINDEREN, L, fotoreeks, lijst  # noqa: E402


class TestClientPortaal(sp.PortaalClient):
    """Gebruikt de echte code van het programma, maar praat met het portaal in dit proces."""

    def __init__(self, client, sleutel):
        super().__init__("http://localhost", sleutel)
        self.client = client

    def verzoek(self, methode, pad, json_body=None, velden=None, bestand=None):
        kw = {"headers": {"Authorization": f"Bearer {self.sleutel}"}}
        if json_body is not None:
            kw["json"] = json_body
        if velden is not None or bestand is not None:
            kw["data"] = velden or {}
            if bestand:
                kw["files"] = {"bestand": (bestand[0], bestand[1], "image/jpeg")}
        r = self.client.request(methode, pad, **kw)
        if r.status_code >= 400:
            raise sp.PortaalFout(f"{r.status_code}: {r.text}")
        return r.json()


def test_van_fotodag_tot_download(omg, tmp_path):
    p = kern.Project(tmp_path / "project")
    p.schoolnaam = "De Regenboog"
    p.importeer_leerlingen(lijst(tmp_path / "l.xlsx", KINDEREN))
    fotoreeks(tmp_path / "fotos", [L("1"), None, None, kern.qr_tekst_klas("Groep 3"), None, L("2"), None])
    p.scan_map(tmp_path / "fotos")

    pp = sp.PortaalProject.laden(p)
    pp.producten = sp.lees_producten("Afdruk 13x18 = 7,50\nDigitaal bestand = 4,95")
    client = TestClientPortaal(omg.client(), omg.sleutel)
    r = sp.uploaden(p, pp, client)
    assert r["kinderen"] == 2 and r["geupload"] == 4

    # Jan en Emma zijn broer en zus; ouder logt in met Jan's kaartje en voegt Emma toe
    c = omg.client()
    c.post("/inloggen", data={"code": sp.opmaak_code(pp.kinderen["1"]["code"]), "email": "ouder@example.nl"})
    c.post("/inloggen/bevestig", data={"t": omg.laatste_link()})
    csrf = re.search(r'name="csrf" value="([^"]+)"', c.get("/fotos").text).group(1)
    c.post("/kind-toevoegen", data={"code": pp.kinderen["2"]["code"], "csrf": csrf})
    html = c.get("/fotos").text
    assert "Jan" in html and "Emma" in html and "Jansen" not in html
    foto_ids = re.findall(r'name="foto_id" value="([^"]+)"', html)
    assert len(set(foto_ids)) == 4          # 2 van Jan, 1 van Emma, 1 klasfoto
    klasfoto = omg.con.execute("SELECT id FROM foto WHERE soort = 'klas'").fetchone()[0]
    for fid in set(foto_ids):
        product = "afdruk_13x18" if fid != klasfoto else "digitaal_bestand"
        c.post("/mandje/toevoegen", data={"foto_id": fid, "product": product, "aantal": 1, "csrf": csrf})
    loc = c.post("/afrekenen", data={"fotodag_id": pp.fotodag_id, "csrf": csrf, "akkoord": "ja"}, follow_redirects=False).headers["location"]
    c.post(f"/testbetaling/{loc.rsplit('/', 1)[1]}", data={"status": "paid"})
    b = omg.con.execute("SELECT * FROM bestelling").fetchone()
    assert b["status"] == "betaald" and b["korting_cent"] > 0      # gezinskorting: twee kinderen

    uit = tmp_path / "bestellingen"
    r = sp.bestellingen_verwerken(p, pp, client, uit)
    assert r["problemen"] == [] and r["afdrukken"] == 3 and r["digitaal"] == 1
    assert len(list((uit / "Afdrukken").rglob("*.jpg"))) == 3
    lijst_csv = (uit / "Uitdeellijst.csv").read_text(encoding="utf-8-sig")
    assert "Klasfoto" not in lijst_csv and lijst_csv.count(b["nummer"]) == 4

    html = c.get(f"/bestelling/{b['nummer']}").text
    did = re.search(r'href="/download/([^"]+)"', html).group(1)
    d = c.get(f"/download/{did}")
    assert d.status_code == 200 and len(d.content) > 10_000
