import io
import re
import sys
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from portaal.app import maak_app  # noqa: E402
from portaal.api import nieuwe_api_sleutel  # noqa: E402
from portaal.beveiliging import nieuwe_code  # noqa: E402
from portaal.config import Config  # noqa: E402
from portaal.db import verbind  # noqa: E402
from portaal.mail import Mailer  # noqa: E402
from portaal.mollie import NepMollie  # noqa: E402

URL = "http://testserver"


def jpeg(kleur=(200, 100, 50), grootte=(2400, 3000), exif_gps=False) -> bytes:
    im = Image.new("RGB", grootte, kleur)
    b = io.BytesIO()
    extra = {}
    if exif_gps:
        ex = Image.Exif()
        ex[0x010F] = "GeheimeCamera"     # Make
        extra["exif"] = ex.tobytes()
    im.save(b, "JPEG", **extra)
    return b.getvalue()


class Omgeving:
    def __init__(self, tmp_path):
        self.cfg = Config.uit_omgeving({"PORTAAL_OMGEVING": "ontwikkeling", "PORTAAL_DATA": str(tmp_path / "data"),
                                        "PORTAAL_URL": URL, "PORTAAL_NAAM": "Fotografie Test",
                                        "PORTAAL_CONTACT_EMAIL": "info@example.nl"})
        self.mailer = Mailer(self.cfg)
        self.mollie = NepMollie(URL)
        self.app = maak_app(self.cfg, self.mollie, self.mailer)
        self.con = verbind(self.cfg.data / "portaal.db")
        self.sleutel = nieuwe_api_sleutel(self.con, "test")
        self.codes = {}

    def client(self) -> TestClient:
        return TestClient(self.app, base_url=URL)

    @property
    def api(self):
        c = self.client()
        c.headers["Authorization"] = f"Bearer {self.sleutel}"
        return c

    def fotodag(self, fid="fd1", kinderen=None, wisdatum=None, korting=10):
        kinderen = kinderen or [("k1", "Anna", "Groep 3"), ("k2", "Bram", "Groep 5"), ("k3", "Cas", "Groep 3")]
        for kid, *_ in kinderen:
            self.codes.setdefault((fid, kid), nieuwe_code())
        body = {"naam": "Schoolfoto 2026", "school": "De Regenboog", "sluitdatum": str(date.today() + timedelta(days=14)),
                "wisdatum": str(wisdatum or date.today() + timedelta(days=100)), "gezinskorting": korting,
                "producten": [{"code": "13x18", "naam": "Afdruk 13x18", "prijs_cent": 750},
                              {"code": "dig", "naam": "Digitaal bestand", "prijs_cent": 495, "digitaal": True}],
                "kinderen": [{"id": k, "code": self.codes[(fid, k)], "voornaam": v, "klas": kl} for k, v, kl in kinderen]}
        r = self.api.put(f"/api/v1/fotodagen/{fid}", json=body)
        assert r.status_code == 200, r.text
        return r

    def foto(self, extern, soort="kind", kinderen="k1", klas="", fid="fd1", kleur=(200, 100, 50)):
        r = self.api.put(f"/api/v1/fotodagen/{fid}/fotos/{extern}",
                         files={"bestand": ("x.jpg", jpeg(kleur), "image/jpeg")},
                         data={"soort": soort, "kinderen": kinderen, "klas": klas})
        assert r.status_code == 200, r.text
        return r

    def laatste_link(self, aan=None) -> str:
        for m in reversed(self.mailer.verstuurd):
            if aan is None or m["To"] == aan:
                t = re.search(r"/inloggen/bevestig\?t=(\S+)", m.get_content())
                if t:
                    return t.group(1)
        raise AssertionError("geen inlogmail")

    def login(self, client, kind="k1", email="ouder@example.nl", fid="fd1"):
        r = client.post("/inloggen", data={"code": self.codes[(fid, kind)], "email": email}, follow_redirects=False)
        assert r.status_code == 303, r.text
        t = self.laatste_link(email)
        r = client.post("/inloggen/bevestig", data={"t": t}, follow_redirects=False)
        assert r.status_code == 303 and r.headers["location"].startswith("/fotos"), r.headers
        return r

    def csrf(self, client) -> str:
        html = client.get("/fotos").text
        return re.search(r'name="csrf" value="([^"]+)"', html).group(1)


@pytest.fixture
def omg(tmp_path):
    o = Omgeving(tmp_path)
    yield o
    o.con.close()
