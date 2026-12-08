"""Het hele pad van ouder en fotograaf, plus de beveiligingsregels."""
import io
from datetime import date, timedelta

from PIL import Image

from portaal.logica import opruimen
from tests.conftest import jpeg


# ---------------------------------------------------------------------------
# Inloggen
# ---------------------------------------------------------------------------
def test_inloggen_met_code_en_email(omg):
    omg.fotodag(); omg.foto("f1")
    c = omg.client()
    omg.login(c)
    html = c.get("/fotos").text
    assert "Anna" in html and "Bram" not in html


def test_code_met_streepjes_en_kleine_letters(omg):
    omg.fotodag()
    c = omg.client()
    code = omg.codes[("fd1", "k1")]
    getypt = f"{code[:4].lower()}-{code[4:8]} {code[8:]}"
    r = c.post("/inloggen", data={"code": getypt, "email": "a@example.nl"}, follow_redirects=False)
    assert r.status_code == 303


def test_foute_code_en_afremmen(omg):
    omg.fotodag()
    c = omg.client()
    for _ in range(8):
        r = c.post("/inloggen", data={"code": "AAAA-BBBB-CCCC", "email": "a@example.nl"})
        assert r.status_code == 400 and "kennen we niet" in r.text
    # Ook de goede code werkt nu even niet meer vanaf dit adres
    r = c.post("/inloggen", data={"code": omg.codes[("fd1", "k1")], "email": "a@example.nl"})
    assert "Te veel pogingen" in r.text
    assert not omg.mailer.verstuurd


def test_link_werkt_maar_een_keer(omg):
    omg.fotodag()
    c = omg.client()
    c.post("/inloggen", data={"code": omg.codes[("fd1", "k1")], "email": "a@example.nl"})
    t = omg.laatste_link()
    assert c.post("/inloggen/bevestig", data={"t": t}, follow_redirects=False).headers["location"] == "/fotos"
    c2 = omg.client()
    r = c2.post("/inloggen/bevestig", data={"t": t}, follow_redirects=False)
    assert "link_ongeldig" in r.headers["location"]


def test_link_openen_logt_niet_direct_in(omg):
    """Mailscanners openen links automatisch; pas de knop op de pagina logt in."""
    omg.fotodag()
    c = omg.client()
    c.post("/inloggen", data={"code": omg.codes[("fd1", "k1")], "email": "a@example.nl"})
    t = omg.laatste_link()
    assert c.get(f"/inloggen/bevestig?t={t}").status_code == 200
    assert c.get("/fotos", follow_redirects=False).status_code == 303
    assert c.post("/inloggen/bevestig", data={"t": t}, follow_redirects=False).headers["location"] == "/fotos"


def test_verlopen_link(omg):
    omg.fotodag()
    c = omg.client()
    c.post("/inloggen", data={"code": omg.codes[("fd1", "k1")], "email": "a@example.nl"})
    omg.con.execute("UPDATE login_token SET verloopt = '2000-01-01T00:00:00Z'")
    r = c.post("/inloggen/bevestig", data={"t": omg.laatste_link()}, follow_redirects=False)
    assert "link_ongeldig" in r.headers["location"]


def test_terugkerende_ouder_alleen_email(omg):
    omg.fotodag()
    omg.login(omg.client(), email="a@example.nl")
    n = len(omg.mailer.verstuurd)
    c = omg.client()
    r = c.post("/inloggen/email", data={"email": "a@example.nl"}, follow_redirects=False)
    assert r.headers["location"] == "/inloggen/verstuurd"
    assert len(omg.mailer.verstuurd) == n + 1
    # Een onbekend adres krijgt hetzelfde antwoord, maar geen mail
    r = c.post("/inloggen/email", data={"email": "onbekend@example.nl"}, follow_redirects=False)
    assert r.headers["location"] == "/inloggen/verstuurd"
    assert len(omg.mailer.verstuurd) == n + 1


def test_maximaal_twee_ouders_en_melding(omg):
    omg.fotodag()
    omg.login(omg.client(), email="moeder@example.nl")
    omg.login(omg.client(), email="vader@example.nl")
    melding = [m for m in omg.mailer.verstuurd if m["To"] == "moeder@example.nl" and "tweede" in m["Subject"]]
    assert melding and "va***@example.nl" in melding[0].get_content()
    r = omg.client().post("/inloggen", data={"code": omg.codes[("fd1", "k1")], "email": "derde@example.nl"})
    assert r.status_code == 400 and "al twee" in r.text


def test_zonder_inloggen_niets_zichtbaar(omg):
    omg.fotodag(); omg.foto("f1")
    fid = omg.con.execute("SELECT id FROM foto").fetchone()[0]
    c = omg.client()
    for pad in ("/fotos", "/mandje", f"/foto/{fid}", "/account", "/bestellingen"):
        r = c.get(pad, follow_redirects=False)
        assert r.status_code == 303 and r.headers["location"] == "/", pad


# ---------------------------------------------------------------------------
# Foto's en toegang
# ---------------------------------------------------------------------------
def test_ouder_ziet_alleen_eigen_kind_en_eigen_klasfoto(omg):
    omg.fotodag()
    omg.foto("anna1", kinderen="k1")
    omg.foto("bram1", kinderen="k2")
    omg.foto("klas3", soort="klas", kinderen="", klas="Groep 3")
    omg.foto("klas5", soort="klas", kinderen="", klas="Groep 5")
    ids = {r["extern"]: r["id"] for r in omg.con.execute("SELECT id, extern FROM foto")}
    c = omg.client(); omg.login(c, kind="k1")
    html = c.get("/fotos").text
    assert ids["anna1"] in html and ids["klas3"] in html
    assert ids["bram1"] not in html and ids["klas5"] not in html
    assert c.get(f"/foto/{ids['anna1']}").status_code == 200
    assert c.get(f"/foto/{ids['bram1']}").status_code == 404
    assert c.get(f"/foto/{ids['klas5']}").status_code == 404


def test_previews_zonder_metadata_en_verkleind(omg):
    omg.fotodag()
    r = omg.api.put("/api/v1/fotodagen/fd1/fotos/f1", files={"bestand": ("x.jpg", jpeg(exif_gps=True), "image/jpeg")},
                    data={"soort": "kind", "kinderen": "k1"})
    assert r.status_code == 200
    fid = omg.con.execute("SELECT id FROM foto").fetchone()[0]
    c = omg.client(); omg.login(c)
    data = c.get(f"/foto/{fid}").content
    im = Image.open(io.BytesIO(data))
    assert max(im.size) <= 1600
    assert b"GeheimeCamera" not in data


def test_bestanden_op_schijf_versleuteld(omg):
    omg.fotodag(); omg.foto("f1")
    bestanden = [p for p in (omg.cfg.data / "bestanden").rglob("*") if p.is_file()]
    assert bestanden
    for p in bestanden:
        assert not p.read_bytes().startswith(b"\xff\xd8")     # geen leesbare JPEG


def test_beveiligingsheaders(omg):
    r = omg.client().get("/")
    assert "frame-ancestors 'none'" in r.headers["content-security-policy"]
    assert r.headers["x-robots-tag"].startswith("noindex")
    assert r.headers["referrer-policy"] == "no-referrer"
    assert omg.client().get("/robots.txt").text.strip().endswith("Disallow: /")


def test_formulier_van_andere_site_geweigerd(omg):
    omg.fotodag()
    r = omg.client().post("/inloggen", data={"code": "x", "email": "a@example.nl"},
                          headers={"Origin": "https://kwaadaardig.example"})
    assert r.status_code == 403


def test_csrf_verplicht(omg):
    omg.fotodag(); omg.foto("f1")
    c = omg.client(); omg.login(c)
    fid = omg.con.execute("SELECT id FROM foto").fetchone()[0]
    r = c.post("/mandje/toevoegen", data={"foto_id": fid, "product": "13x18", "aantal": 1, "csrf": "fout"})
    assert r.status_code == 403


# ---------------------------------------------------------------------------
# Broertjes en zusjes
# ---------------------------------------------------------------------------
def test_broertje_toevoegen_en_gezinsfoto(omg):
    omg.fotodag()
    omg.foto("anna1", kinderen="k1"); omg.foto("bram1", kinderen="k2")
    omg.foto("gezin1", soort="gezin", kinderen="k1,k2")
    c = omg.client(); omg.login(c, kind="k1")
    r = c.post("/kind-toevoegen", data={"code": omg.codes[("fd1", "k2")], "csrf": omg.csrf(c)}, follow_redirects=False)
    assert "gekoppeld" in r.headers["location"]
    html = c.get("/fotos").text
    assert "Anna" in html and "Bram" in html and "Gezinsfoto" in html


def test_broertje_met_foute_code(omg):
    omg.fotodag()
    c = omg.client(); omg.login(c)
    r = c.post("/kind-toevoegen", data={"code": "ZZZZ-ZZZZ-ZZZZ", "csrf": omg.csrf(c)}, follow_redirects=False)
    assert "code_onbekend" in r.headers["location"]


# ---------------------------------------------------------------------------
# Bestellen en betalen
# ---------------------------------------------------------------------------
def _bestel(omg, c, regels):
    csrf = omg.csrf(c)
    for extern, product, aantal in regels:
        fid = omg.con.execute("SELECT id FROM foto WHERE extern = ?", (extern,)).fetchone()[0]
        r = c.post("/mandje/toevoegen", data={"foto_id": fid, "product": product, "aantal": aantal, "csrf": csrf},
                   follow_redirects=False)
        assert "toegevoegd" in r.headers["location"]
    r = c.post("/afrekenen", data={"fotodag_id": "fd1", "csrf": csrf, "akkoord": "ja"}, follow_redirects=False)
    assert r.status_code == 303 and "/testbetaling/" in r.headers["location"]
    return r.headers["location"].rsplit("/", 1)[1]


def test_bestellen_betalen_en_ophalen(omg):
    omg.fotodag()
    omg.foto("anna1", kinderen="k1")
    c = omg.client(); omg.login(c)
    bid = _bestel(omg, c, [("anna1", "13x18", 2), ("anna1", "dig", 3)])
    r = c.post(f"/testbetaling/{bid}", data={"status": "paid"}, follow_redirects=True)
    assert "betaling is ontvangen" in r.text
    assert "Totaal" in r.text and "€ 19,95" in r.text           # 2 x 7,50 + 1 x 4,95 (digitaal altijd 1)
    assert any("Bedankt" in m["Subject"] for m in omg.mailer.verstuurd)
    assert "leeg" in c.get("/mandje").text

    best = omg.api.get("/api/v1/fotodagen/fd1/bestellingen").json()["bestellingen"]
    assert len(best) == 1
    regels = {(x["product"], x["aantal"], tuple(x["kinderen"])) for x in best[0]["regels"]}
    assert regels == {("13x18", 2, ("k1",)), ("dig", 1, ("k1",))}

    nr = best[0]["nummer"]
    r = omg.api.put(f"/api/v1/bestellingen/{nr}/downloads/anna1",
                    files={"bestand": ("o.jpg", jpeg(grootte=(3000, 4000)), "image/jpeg")},
                    data={"bestandsnaam": "Anna_01.jpg"})
    assert r.status_code == 200, r.text
    assert omg.api.post(f"/api/v1/bestellingen/{nr}/verwerkt").json()["downloads"] == 1
    assert any("staan klaar" in m["Subject"] for m in omg.mailer.verstuurd)
    assert omg.api.get("/api/v1/fotodagen/fd1/bestellingen").json()["bestellingen"] == []

    html = c.get(f"/bestelling/{nr}").text
    assert "Anna_01.jpg" in html
    did = omg.con.execute("SELECT id FROM download").fetchone()[0]
    d = c.get(f"/download/{did}")
    assert d.status_code == 200 and "attachment" in d.headers["content-disposition"]
    assert Image.open(io.BytesIO(d.content)).size == (3000, 4000)     # volle grootte
    # Een andere ouder kan de download niet ophalen
    c2 = omg.client(); omg.login(c2, kind="k2", email="ander@example.nl")
    assert c2.get(f"/download/{did}").status_code == 404
    assert c2.get(f"/bestelling/{nr}").status_code == 404


def test_mislukte_betaling_houdt_mandje(omg):
    omg.fotodag(); omg.foto("anna1")
    c = omg.client(); omg.login(c)
    bid = _bestel(omg, c, [("anna1", "13x18", 1)])
    r = c.post(f"/testbetaling/{bid}", data={"status": "canceled"}, follow_redirects=True)
    assert "niet gelukt" in r.text
    assert "Afdruk 13x18" in c.get("/mandje").text
    assert omg.api.get("/api/v1/fotodagen/fd1/bestellingen").json()["bestellingen"] == []


def test_gezinskorting(omg):
    omg.fotodag(korting=10)
    omg.foto("anna1", kinderen="k1"); omg.foto("bram1", kinderen="k2")
    c = omg.client(); omg.login(c, kind="k1")
    c.post("/kind-toevoegen", data={"code": omg.codes[("fd1", "k2")], "csrf": omg.csrf(c)})
    bid = _bestel(omg, c, [("anna1", "13x18", 1), ("bram1", "13x18", 1)])
    best = omg.con.execute("SELECT * FROM bestelling WHERE mollie_id = ?", (bid,)).fetchone()
    assert (best["subtotaal_cent"], best["korting_cent"], best["totaal_cent"]) == (1500, 150, 1350)


def test_webhook_vraagt_status_zelf_op(omg):
    omg.fotodag(); omg.foto("anna1")
    c = omg.client(); omg.login(c)
    bid = _bestel(omg, c, [("anna1", "13x18", 1)])
    # Webhook zonder dat Mollie 'paid' zegt: blijft open
    assert omg.client().post("/mollie/webhook", data={"id": bid}).status_code == 200
    assert omg.con.execute("SELECT status FROM bestelling").fetchone()[0] == "open"
    omg.mollie.zet_status(bid, "paid")
    omg.client().post("/mollie/webhook", data={"id": bid})
    assert omg.con.execute("SELECT status FROM bestelling").fetchone()[0] == "betaald"


def test_geen_mandje_met_andermans_foto(omg):
    omg.fotodag(); omg.foto("bram1", kinderen="k2")
    c = omg.client(); omg.login(c, kind="k1")
    fid = omg.con.execute("SELECT id FROM foto").fetchone()[0]
    r = c.post("/mandje/toevoegen", data={"foto_id": fid, "product": "13x18", "aantal": 1, "csrf": omg.csrf(c)},
               follow_redirects=False)
    assert "geen_toegang" in r.headers["location"]


# ---------------------------------------------------------------------------
# API en wissen
# ---------------------------------------------------------------------------
def test_api_zonder_of_met_foute_sleutel(omg):
    c = omg.client()
    assert c.get("/api/v1/hallo").status_code == 401
    assert c.get("/api/v1/hallo", headers={"Authorization": "Bearer fout"}).status_code == 401
    assert omg.api.get("/api/v1/hallo").json()["ok"]


def test_api_weigert_nep_afbeelding(omg):
    omg.fotodag()
    r = omg.api.put("/api/v1/fotodagen/fd1/fotos/x", files={"bestand": ("x.jpg", b"<script>", "image/jpeg")},
                    data={"soort": "kind", "kinderen": "k1"})
    assert r.status_code == 422


def test_kind_uit_lijst_verdwijnt_en_nieuwe_code(omg):
    omg.fotodag(); omg.foto("anna1")
    c = omg.client(); omg.login(c)
    oude = omg.codes[("fd1", "k1")]
    omg.codes[("fd1", "k1")] = "ABCDEFGHJKMN"         # kaartje kwijt: nieuwe code
    omg.fotodag()
    r = omg.client().post("/inloggen", data={"code": oude, "email": "x@example.nl"})
    assert "kennen we niet" in r.text
    omg.fotodag(kinderen=[("k2", "Bram", "Groep 5")])  # Anna uit de lijst
    assert "Anna" not in c.get("/fotos").text


def test_wissen_na_bewaartermijn(omg):
    omg.fotodag(); omg.foto("anna1")
    c = omg.client(); omg.login(c)
    bid = _bestel(omg, c, [("anna1", "13x18", 1)])
    c.post(f"/testbetaling/{bid}", data={"status": "paid"})
    t = opruimen(omg.con, omg.app.state.opslag, vandaag=date.today() + timedelta(days=101))
    assert t["fotodagen"] == 1 and t["fotos"] == 1 and t["ouders"] == 1
    assert not [p for p in (omg.cfg.data / "bestanden").rglob("*") if p.is_file()]
    for tabel in ("kind", "foto", "ouder", "ouder_kind", "sessie", "mandje"):
        assert omg.con.execute(f"SELECT COUNT(*) FROM {tabel}").fetchone()[0] == 0, tabel
    b = omg.con.execute("SELECT * FROM bestelling").fetchone()
    assert b["email"] is None and b["totaal_cent"] == 750        # boekhouding blijft, zonder persoon
    assert omg.con.execute("SELECT kind_externen FROM bestelregel").fetchone()[0] is None
    assert c.get("/fotos", follow_redirects=False).status_code == 303


def test_account_verwijderen(omg):
    omg.fotodag()
    c = omg.client(); omg.login(c)
    r = c.post("/account/verwijderen", data={"csrf": omg.csrf(c), "bevestig": "ja"}, follow_redirects=False)
    assert "account_weg" in r.headers["location"]
    assert omg.con.execute("SELECT COUNT(*) FROM ouder").fetchone()[0] == 0
    assert c.get("/fotos", follow_redirects=False).status_code == 303


def test_productie_weigert_zonder_geheimen():
    import pytest
    from portaal.config import Config
    with pytest.raises(RuntimeError):
        Config.uit_omgeving({"PORTAAL_OMGEVING": "productie"})


# ---------------------------------------------------------------------------
# Uit de audit van december 2026
# ---------------------------------------------------------------------------
def test_na_sluitdatum_niet_meer_bestellen(omg):
    omg.fotodag(); omg.foto("anna1")
    c = omg.client(); omg.login(c)
    csrf = omg.csrf(c)
    fid = omg.con.execute("SELECT id FROM foto").fetchone()[0]
    c.post("/mandje/toevoegen", data={"foto_id": fid, "product": "13x18", "aantal": 1, "csrf": csrf})
    omg.con.execute("UPDATE fotodag SET sluitdatum = ?", (str(date.today() - timedelta(days=1)),))
    html = c.get("/fotos").text
    assert "gesloten" in html and 'action="/mandje/toevoegen"' not in html
    r = c.post("/mandje/toevoegen", data={"foto_id": fid, "product": "13x18", "aantal": 1, "csrf": csrf},
               follow_redirects=False)
    assert "gesloten" in r.headers["location"]
    r = c.post("/afrekenen", data={"fotodag_id": "fd1", "csrf": csrf, "akkoord": "ja"}, follow_redirects=False)
    assert "gesloten" in r.headers["location"]
    assert omg.con.execute("SELECT COUNT(*) FROM bestelling").fetchone()[0] == 0
    # Op de sluitdatum zelf kan het nog
    omg.con.execute("UPDATE fotodag SET sluitdatum = ?", (str(date.today()),))
    assert "/testbetaling/" in c.post("/afrekenen", data={"fotodag_id": "fd1", "csrf": csrf, "akkoord": "ja"},
                                      follow_redirects=False).headers["location"]


def test_afrekenen_vraagt_akkoord_en_afstand_herroepingsrecht(omg):
    omg.fotodag(); omg.foto("anna1")
    c = omg.client(); omg.login(c)
    csrf = omg.csrf(c)
    fid = omg.con.execute("SELECT id FROM foto").fetchone()[0]
    c.post("/mandje/toevoegen", data={"foto_id": fid, "product": "dig", "aantal": 1, "csrf": csrf})
    html = c.get("/mandje").text
    assert "/voorwaarden" in html and "herroepingsrecht" in html and "incl. btw" in html
    r = c.post("/afrekenen", data={"fotodag_id": "fd1", "csrf": csrf}, follow_redirects=False)
    assert "akkoord" in r.headers["location"]
    assert omg.con.execute("SELECT COUNT(*) FROM bestelling").fetchone()[0] == 0
    assert "herroepingsrecht" in omg.client().get("/voorwaarden").text


def test_kind_zonder_toestemming_foto_weg_ook_uit_mandje(omg):
    omg.fotodag(); omg.foto("anna1", kinderen="k1"); omg.foto("bram1", kinderen="k2")
    omg.foto("klas3", soort="klas", kinderen="", klas="Groep 3")
    c = omg.client(); omg.login(c, kind="k1")
    c.post("/kind-toevoegen", data={"code": omg.codes[("fd1", "k2")], "csrf": omg.csrf(c)})
    _bestel_zonder_afrekenen = [r["id"] for r in omg.con.execute("SELECT id FROM foto WHERE soort = 'kind'")]
    for fid in _bestel_zonder_afrekenen:
        c.post("/mandje/toevoegen", data={"foto_id": fid, "product": "13x18", "aantal": 1, "csrf": omg.csrf(c)})
    bestanden_voor = [p for p in (omg.cfg.data / "bestanden").rglob("*") if p.is_file()]
    omg.fotodag(kinderen=[("k2", "Bram", "Groep 5"), ("k3", "Cas", "Groep 3")])   # Anna: geen toestemming meer
    assert omg.con.execute("SELECT COUNT(*) FROM foto WHERE extern = 'anna1'").fetchone()[0] == 0
    assert omg.con.execute("SELECT COUNT(*) FROM foto WHERE extern = 'klas3'").fetchone()[0] == 1
    bestanden_na = [p for p in (omg.cfg.data / "bestanden").rglob("*") if p.is_file()]
    assert len(bestanden_na) == len(bestanden_voor) - 1
    html = c.get("/mandje").text
    assert html.count('name="foto_id"') == 1            # alleen Bram nog


def test_dubbel_betaald_wordt_gemeld(omg):
    omg.fotodag(); omg.foto("anna1")
    c = omg.client(); omg.login(c)
    b1 = _bestel(omg, c, [("anna1", "13x18", 1)])
    r = c.post("/afrekenen", data={"fotodag_id": "fd1", "csrf": omg.csrf(c), "akkoord": "ja"}, follow_redirects=False)
    b2 = r.headers["location"].rsplit("/", 1)[1]
    c.post(f"/testbetaling/{b1}", data={"status": "paid"})
    c.post(f"/testbetaling/{b2}", data={"status": "paid"})
    best = omg.api.get("/api/v1/fotodagen/fd1/bestellingen").json()["bestellingen"]
    assert len(best) == 2 and best[1]["mogelijk_dubbel_met"] == best[0]["nummer"]


def test_backup_maakt_leesbare_kopie(omg, monkeypatch):
    import sqlite3
    from portaal import __main__ as beheer
    omg.fotodag()
    for k, v in {"PORTAAL_OMGEVING": "ontwikkeling", "PORTAAL_DATA": str(omg.cfg.data)}.items():
        monkeypatch.setenv(k, v)
    pad = beheer.backup()
    with sqlite3.connect(pad) as kopie:
        assert kopie.execute("SELECT COUNT(*) FROM kind").fetchone()[0] == 3
