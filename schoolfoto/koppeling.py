"""Koppeling tussen Schoolfoto Sorteerder en het ouderportaal.

Het programma blijft lokaal. Naar het portaal gaat alleen wat ouders nodig hebben:
- per kind een willekeurig id, de toegangscode, voornaam en klas (geen achternaam of leerlingnummer);
- per foto een verkleinde voorbeeldfoto met watermerk, zonder metadata.
Volle originelen gaan alleen naar het portaal als ze digitaal besteld en betaald zijn.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import secrets
import shutil
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field, asdict
from datetime import date, timedelta
from pathlib import Path

from kern import KAARTJE, WEG, Leerling, Project, klas_sorteersleutel, veilig, _lettertype

PORTAALBESTAND = "ouderportaal.json"
ALFABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"     # zonder O/0, I/1/L
CODE_LENGTE = 12
PREVIEW_MAAT = 1600

STANDAARD_PRODUCTEN = [
    {"code": "13x18", "naam": "Afdruk 13x18", "prijs_cent": 750, "digitaal": False},
    {"code": "20x30", "naam": "Afdruk 20x30", "prijs_cent": 1250, "digitaal": False},
    {"code": "digitaal", "naam": "Digitaal bestand", "prijs_cent": 495, "digitaal": True},
]


class PortaalFout(Exception):
    pass


def nieuwe_code() -> str:
    return "".join(secrets.choice(ALFABET) for _ in range(CODE_LENGTE))


def opmaak_code(code: str) -> str:
    return "-".join(code[i:i + 4] for i in range(0, len(code), 4))


def _willekeurig_id() -> str:
    return secrets.token_hex(8)


def foto_id(pad: str) -> str:
    """Vast id per origineel, zonder dat de bestandsnaam of map naar buiten gaat."""
    return hashlib.sha256(("sf:" + pad).encode("utf-8")).hexdigest()[:20]


# ---------------------------------------------------------------------------
# Instellingen per project (in de projectmap) en per computer (url + sleutel)
# ---------------------------------------------------------------------------
@dataclass
class PortaalProject:
    fotodag_id: str = field(default_factory=lambda: secrets.token_hex(8))
    naam: str = "Schoolfoto"
    sluitdatum: str = field(default_factory=lambda: (date.today() + timedelta(days=21)).isoformat())
    wisdatum: str = field(default_factory=lambda: (date.today() + timedelta(days=111)).isoformat())
    gezinskorting: int = 10
    watermerk: str = "VOORBEELD"
    producten: list = field(default_factory=lambda: [dict(p) for p in STANDAARD_PRODUCTEN])
    kinderen: dict = field(default_factory=dict)      # leerling-id -> {"pid": ..., "code": ...}
    geupload: dict = field(default_factory=dict)      # foto-id -> vingerafdruk van wat er online staat
    verwerkt: list = field(default_factory=list)      # bestelnummers die al verwerkt zijn
    klaargezet: list = field(default_factory=list)    # "nummer|foto|product" al gekopieerd en op de uitdeellijst

    @classmethod
    def laden(cls, project: Project) -> "PortaalProject":
        pad = project.map / PORTAALBESTAND
        if pad.exists():
            d = json.loads(pad.read_text(encoding="utf-8"))
            return cls(**{k: v for k, v in d.items() if k in cls.__dataclass_fields__})
        pp = cls()
        if project.schoolnaam:
            pp.naam = f"Schoolfoto {project.schoolnaam}"
        return pp

    def opslaan(self, project: Project):
        project.map.mkdir(parents=True, exist_ok=True)
        pad = project.map / PORTAALBESTAND
        tmp = pad.with_suffix(".tmp")
        tmp.write_text(json.dumps(asdict(self), ensure_ascii=False, indent=1), encoding="utf-8")
        tmp.replace(pad)

    # ---- codes ----
    def zorg_codes(self, leerlingen) -> int:
        """Geeft elk kind een id en toegangscode (alleen als het er nog geen heeft)."""
        nieuw = 0
        gebruikt = {k["code"] for k in self.kinderen.values()}
        for l in leerlingen:
            if l.id not in self.kinderen:
                code = nieuwe_code()
                while code in gebruikt:
                    code = nieuwe_code()
                gebruikt.add(code)
                self.kinderen[l.id] = {"pid": _willekeurig_id(), "code": code}
                nieuw += 1
        return nieuw

    def vervang_code(self, leerling_id: str) -> str:
        """Kaartje kwijt of in verkeerde handen: nieuwe code én een nieuw id. Na uploaden werkt de oude
        code niet meer en verliest iedereen die al gekoppeld was de toegang (ook een vreemde)."""
        code = nieuwe_code()
        oud = self.kinderen.get(leerling_id)
        self.kinderen[leerling_id] = {"pid": _willekeurig_id(), "code": code,
                                      "oud": ([*oud.get("oud", []), oud["pid"]] if oud else [])}
        return code

    def leerling_van_pid(self, project: Project, pid: str) -> Leerling | None:
        for lid, k in self.kinderen.items():
            if k["pid"] == pid or pid in k.get("oud", []):
                return project.leerlingen.get(lid)
        return None


def lees_producten(tekst: str) -> list[dict]:
    """Eén product per regel: 'Afdruk 13x18 = 7,50'. Staat 'digitaal' in de naam, dan is het een download."""
    uit, codes = [], set()
    for n, regel in enumerate(tekst.splitlines(), 1):
        regel = regel.strip()
        if not regel or regel.startswith("#"):
            continue
        if "=" not in regel:
            raise ValueError(f"Regel {n}: gebruik 'naam = prijs', bijvoorbeeld 'Afdruk 13x18 = 7,50'.")
        naam, prijs = (d.strip() for d in regel.rsplit("=", 1))
        try:
            euro = float(prijs.replace("€", "").replace(",", ".").strip())
        except ValueError:
            raise ValueError(f"Regel {n}: '{prijs}' is geen prijs.")
        if not naam or euro < 0 or euro > 1000:
            raise ValueError(f"Regel {n}: naam of prijs klopt niet.")
        code = veilig(naam).lower()[:40] or f"product{n}"
        while code in codes:
            code += "_"
        codes.add(code)
        uit.append({"code": code, "naam": naam[:80], "prijs_cent": int(round(euro * 100)),
                    "digitaal": "digitaal" in naam.lower()})
    if not uit:
        raise ValueError("Vul minstens één product in.")
    return uit


def producten_als_tekst(producten: list[dict]) -> str:
    return "\n".join(f"{p['naam']} = {p['prijs_cent'] // 100},{p['prijs_cent'] % 100:02d}" for p in producten)


def instellingenbestand() -> Path:
    import os
    basis = os.environ.get("APPDATA") or str(Path.home() / ".config")
    return Path(basis) / "Schoolfoto Sorteerder" / "ouderportaal.json"


def lees_verbinding() -> tuple[str, str]:
    try:
        d = json.loads(instellingenbestand().read_text(encoding="utf-8"))
        return d.get("url", ""), d.get("sleutel", "")
    except Exception:
        return "", ""


def bewaar_verbinding(url: str, sleutel: str):
    pad = instellingenbestand()
    pad.parent.mkdir(parents=True, exist_ok=True)
    pad.write_text(json.dumps({"url": url, "sleutel": sleutel}), encoding="utf-8")


# ---------------------------------------------------------------------------
# Voorbeeldfoto met watermerk
# ---------------------------------------------------------------------------
def maak_preview(pad: str | Path, watermerk: str = "VOORBEELD", maat: int = PREVIEW_MAAT) -> bytes:
    """Verkleinde JPEG met een watermerk over de hele foto en zonder EXIF/GPS."""
    from PIL import Image, ImageDraw, ImageFont, ImageOps
    with Image.open(pad) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((maat, maat), Image.Resampling.LANCZOS)
    b, h = im.size
    if watermerk:
        grootte = max(18, int(min(b, h) / 9))
        try:
            font = ImageFont.truetype(_lettertype_pad(), grootte)
        except Exception:
            font = ImageFont.load_default(size=grootte)
        laag = Image.new("RGBA", (b * 2, h * 2), (0, 0, 0, 0))
        teken = ImageDraw.Draw(laag)
        tb = teken.textlength(watermerk, font=font)
        stap_x, stap_y = int(tb + grootte * 1.5), int(grootte * 2.6)
        for rij, y in enumerate(range(0, h * 2, stap_y)):
            for x in range(-stap_x + (rij % 2) * stap_x // 2, b * 2, stap_x):
                teken.text((x, y), watermerk, font=font, fill=(255, 255, 255, 95),
                           stroke_width=max(1, grootte // 22), stroke_fill=(0, 0, 0, 55))
        laag = laag.rotate(30, resample=Image.Resampling.BICUBIC)
        laag = laag.crop((b // 2, h // 2, b // 2 + b, h // 2 + h))
        im = Image.alpha_composite(im.convert("RGBA"), laag).convert("RGB")
    uit = io.BytesIO()
    im.save(uit, "JPEG", quality=80, optimize=True)
    return uit.getvalue()


def _lettertype_pad() -> str:
    import os
    windir = os.environ.get("WINDIR")
    for p in ([f"{windir}/Fonts/arialbd.ttf"] if windir else []) + [
            "C:/Windows/Fonts/arialbd.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]:
        if os.path.exists(p):
            return p
    raise FileNotFoundError("geen lettertype")


# ---------------------------------------------------------------------------
# Verbinding met het portaal (alleen standaardbibliotheek, werkt in de exe)
# ---------------------------------------------------------------------------
class PortaalClient:
    def __init__(self, url: str, sleutel: str, timeout: int = 60):
        url = url.strip().rstrip("/")
        if not url.startswith("https://") and not url.startswith(("http://localhost", "http://127.0.0.1")):
            raise PortaalFout("Het portaaladres moet met https:// beginnen.")
        self.url, self.sleutel, self.timeout = url, sleutel.strip(), timeout

    def verzoek(self, methode: str, pad: str, json_body=None, velden: dict | None = None,
                bestand: tuple[str, bytes] | None = None) -> dict:
        headers = {"Authorization": f"Bearer {self.sleutel}", "Accept": "application/json"}
        data = None
        if json_body is not None:
            data = json.dumps(json_body).encode()
            headers["Content-Type"] = "application/json"
        elif velden is not None or bestand is not None:
            grens = "----schoolfoto" + secrets.token_hex(12)
            delen = []
            for k, v in (velden or {}).items():
                delen.append(f'--{grens}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
            if bestand:
                naam, inhoud = bestand
                delen.append(f'--{grens}\r\nContent-Disposition: form-data; name="bestand"; filename="{naam}"\r\n'
                             f"Content-Type: image/jpeg\r\n\r\n".encode() + inhoud + b"\r\n")
            delen.append(f"--{grens}--\r\n".encode())
            data = b"".join(delen)
            headers["Content-Type"] = f"multipart/form-data; boundary={grens}"
        req = urllib.request.Request(self.url + pad, data=data, method=methode, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                return json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as ex:
            try:
                fout = json.loads(ex.read()).get("fout") or ex.reason
            except Exception:
                fout = ex.reason
            if ex.code == 401:
                raise PortaalFout("De API-sleutel klopt niet.")
            raise PortaalFout(f"Het portaal gaf een fout ({ex.code}): {fout}")
        except urllib.error.URLError as ex:
            raise PortaalFout(f"Kan het portaal niet bereiken: {ex.reason}")

    def hallo(self) -> dict:
        return self.verzoek("GET", "/api/v1/hallo")


# ---------------------------------------------------------------------------
# Uploaden
# ---------------------------------------------------------------------------
def _gewenste_fotos(project: Project, pp: PortaalProject) -> tuple[list, dict]:
    """Welke kinderen en foto's horen online. Alleen kinderen met foto's gaan mee."""
    kinderen, fotos = [], {}
    klassen_online = set()
    for l in project.leerlingen_gesorteerd():
        eigen = [f for f in project.fotos_van(l.id) if f.toegewezen not in (KAARTJE, WEG)]
        if not eigen or l.id not in pp.kinderen:
            continue
        k = pp.kinderen[l.id]
        kinderen.append({"id": k["pid"], "code": k["code"], "voornaam": l.voornaam or l.volledige_naam, "klas": l.klas})
        klassen_online.add(l.klas)
        for n, f in enumerate(eigen):
            fotos[foto_id(f.pad)] = (f, {"soort": "kind", "kinderen": k["pid"], "klas": "", "volgorde": str(n)})
    for klas in klassen_online:
        for n, f in enumerate(project.fotos_van(f"KLAS:{klas}")):
            fotos[foto_id(f.pad)] = (f, {"soort": "klas", "kinderen": "", "klas": klas, "volgorde": str(n)})
    return kinderen, fotos


def _vingerafdruk(f, velden, watermerk) -> str:
    p = Path(f.pad)
    st = p.stat()
    return hashlib.sha256(json.dumps([str(p), st.st_size, int(st.st_mtime), velden, watermerk]).encode()).hexdigest()[:24]


def uploaden(project: Project, pp: PortaalProject, client: PortaalClient, voortgang=None, stop=None) -> dict:
    pp.zorg_codes(project.leerlingen.values())
    kinderen, gewenst = _gewenste_fotos(project, pp)
    if not kinderen:
        raise PortaalFout("Er zijn nog geen kinderen met foto's. Lees eerst de foto's in en controleer ze.")
    client.verzoek("PUT", f"/api/v1/fotodagen/{pp.fotodag_id}", json_body={
        "naam": pp.naam, "school": project.schoolnaam, "sluitdatum": pp.sluitdatum, "wisdatum": pp.wisdatum,
        "gezinskorting": pp.gezinskorting, "producten": pp.producten, "kinderen": kinderen})
    pp.opslaan(project)
    online = {f["id"] for f in client.verzoek("GET", f"/api/v1/fotodagen/{pp.fotodag_id}/fotos")["fotos"]}
    pp.geupload = {k: v for k, v in pp.geupload.items() if k in online}

    weg = online - set(gewenst)
    for fid in weg:
        client.verzoek("DELETE", f"/api/v1/fotodagen/{pp.fotodag_id}/fotos/{fid}")
        pp.geupload.pop(fid, None)

    te_doen = []
    for fid, (f, velden) in gewenst.items():
        if not Path(f.pad).exists():
            continue
        va = _vingerafdruk(f, velden, pp.watermerk)
        if pp.geupload.get(fid) != va:
            te_doen.append((fid, f, velden, va))
    klaar = 0
    for i, (fid, f, velden, va) in enumerate(te_doen, 1):
        if stop and stop():
            break
        client.verzoek("PUT", f"/api/v1/fotodagen/{pp.fotodag_id}/fotos/{fid}", velden=velden,
                       bestand=("foto.jpg", maak_preview(f.pad, pp.watermerk)))
        pp.geupload[fid] = va
        klaar += 1
        if i % 20 == 0:
            pp.opslaan(project)
        if voortgang:
            voortgang(i, len(te_doen))
    pp.opslaan(project)
    ontbreekt = sum(1 for f, _ in gewenst.values() if not Path(f.pad).exists())
    return {"kinderen": len(kinderen), "geupload": klaar, "verwijderd": len(weg), "ongewijzigd": len(gewenst) - len(te_doen),
            "ontbreekt": ontbreekt, "gestopt": klaar < len(te_doen)}


# ---------------------------------------------------------------------------
# Bestellingen verwerken
# ---------------------------------------------------------------------------
def bestellingen_verwerken(project: Project, pp: PortaalProject, client: PortaalClient, doelmap,
                           voortgang=None) -> dict:
    """Haalt betaalde bestellingen op en maakt:
    - Afdrukken/<product>/<klas>/...: de originelen per formaat en klas, klaar voor het printlab;
    - Uitdeellijst.csv en per klas een lijst: welke envelop naar welk kind;
    - zet digitale bestellingen op volle kwaliteit klaar in het portaal (30 dagen te downloaden).
    """
    doelmap = Path(doelmap)
    bestellingen = client.verzoek("GET", f"/api/v1/fotodagen/{pp.fotodag_id}/bestellingen?status=betaald")["bestellingen"]
    if not bestellingen:
        return {"bestellingen": 0, "afdrukken": 0, "digitaal": 0, "problemen": []}
    per_id = {foto_id(f.pad): f for f in project.fotos}
    problemen, rijen = [], []
    n_afdruk = n_digitaal = 0
    for i, b in enumerate(bestellingen, 1):
        kinderen_b = []
        for r in b["regels"]:
            for pid in r["kinderen"]:
                l = pp.leerling_van_pid(project, pid)
                if l and l not in kinderen_b:
                    kinderen_b.append(l)
        # De envelop gaat mee met het kind in de laagste groep (bij broertjes en zusjes)
        kinderen_b.sort(key=lambda l: (klas_sorteersleutel(l.klas), l.sorteernaam))
        afleveren = kinderen_b[0] if kinderen_b else None
        if not afleveren:
            problemen.append(f"Bestelling {b['nummer']}: kind niet gevonden in dit project.")
        if b.get("mogelijk_dubbel_met"):
            problemen.append(f"Bestelling {b['nummer']} is precies hetzelfde als {b['mogelijk_dubbel_met']}: "
                             f"waarschijnlijk twee keer betaald. Controleer dit in Mollie en betaal er één terug.")
        fout_hier = False
        for r in b["regels"]:
            sleutel = f"{b['nummer']}|{r['foto']}|{r['product']}"
            if sleutel in pp.klaargezet:
                continue        # bij een eerdere keer al gedaan (bestelling had toen een probleem)
            f = per_id.get(r["foto"])
            if not f or not Path(f.pad).exists():
                problemen.append(f"Bestelling {b['nummer']}: origineel van een foto niet gevonden.")
                fout_hier = True
                continue
            kind = next((l for l in kinderen_b if pp.leerling_van_pid(project, r["kinderen"][0]) is l), afleveren) \
                if r["kinderen"] else afleveren
            naam = veilig("_".join(x for x in ((kind.achternaam, kind.voornaam) if kind else ("onbekend",)) if x))
            klas = veilig(afleveren.klas) if afleveren else "onbekend"
            basis = f"{klas}_{naam}_{b['nummer']}_{r['foto'][:6]}"
            if r["digitaal"]:
                with open(f.pad, "rb") as fh:
                    client.verzoek("PUT", f"/api/v1/bestellingen/{b['nummer']}/downloads/{r['foto']}",
                                   velden={"bestandsnaam": f"{naam}_{r['foto'][:6]}.jpg"},
                                   bestand=("foto.jpg", fh.read()))
                n_digitaal += 1
            else:
                doel = doelmap / "Afdrukken" / veilig(r["productnaam"]) / klas / f"{basis}_{r['aantal']}x{Path(f.pad).suffix.lower()}"
                doel.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f.pad, doel)
                n_afdruk += r["aantal"]
            pp.klaargezet.append(sleutel)
            rijen.append([afleveren.klas if afleveren else "", afleveren.volledige_naam if afleveren else "",
                          b["nummer"], kind.volledige_naam if kind else "", r["productnaam"], r["aantal"],
                          "ja" if r["digitaal"] else "", r["foto"][:6]])
        if not fout_hier:
            client.verzoek("POST", f"/api/v1/bestellingen/{b['nummer']}/verwerkt")
            pp.verwerkt.append(b["nummer"])
        if voortgang:
            voortgang(i, len(bestellingen))
    pp.opslaan(project)
    _schrijf_uitdeellijsten(doelmap, rijen)
    return {"bestellingen": len(bestellingen), "afdrukken": n_afdruk, "digitaal": n_digitaal, "problemen": problemen}


def _schrijf_uitdeellijsten(doelmap: Path, rijen: list):
    if not rijen:
        return
    kop = ["Klas", "Envelop voor", "Bestelling", "Foto van", "Product", "Aantal", "Digitaal", "Foto"]
    doelmap.mkdir(parents=True, exist_ok=True)
    rijen.sort(key=lambda r: (klas_sorteersleutel(r[0]), r[1], r[2]))
    bestaand = doelmap / "Uitdeellijst.csv"
    nieuw = not bestaand.exists()
    with open(bestaand, "a", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh, delimiter=";")
        if nieuw:
            w.writerow(kop)
        w.writerows(rijen)


# ---------------------------------------------------------------------------
# Inlogkaartjes voor ouders
# ---------------------------------------------------------------------------
def maak_inlogkaartjes_pdf(project: Project, pp: PortaalProject, portaal_url: str, pad, alleen_met_fotos=True) -> Path:
    """A4 met 8 kaartjes (per klas op een nieuwe pagina): naam, klas, adres, code en QR-code."""
    import qrcode
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import mm
    from reportlab.lib.utils import ImageReader
    from reportlab.pdfbase.pdfmetrics import stringWidth
    from reportlab.pdfgen import canvas

    pp.zorg_codes(project.leerlingen.values())
    pp.opslaan(project)
    url = portaal_url.strip().rstrip("/")
    leerlingen = [l for l in project.leerlingen_gesorteerd()
                  if not alleen_met_fotos or project.fotos_van(l.id)]
    normaal, vet = _lettertype()
    pad = Path(pad)
    c = canvas.Canvas(str(pad), pagesize=A4)
    c.setTitle("Inlogkaartjes ouderportaal")
    pb, ph = A4
    kol, rij_n, marge = 2, 4, 10 * mm
    kw, kh = (pb - 2 * marge) / kol, (ph - 2 * marge) / rij_n
    per_pagina = kol * rij_n

    geplaatst = []
    vorige_klas = None
    for l in leerlingen:
        if vorige_klas is not None and l.klas != vorige_klas and len(geplaatst) % per_pagina:
            geplaatst += [None] * (per_pagina - len(geplaatst) % per_pagina)
        geplaatst.append(l)
        vorige_klas = l.klas

    def passend(t, font, grootte, x, y, breedte, midden=False):
        while grootte > 6 and stringWidth(t, font, grootte) > breedte:
            grootte -= 0.5
        c.setFont(font, grootte)
        (c.drawCentredString if midden else c.drawString)(x, y, t)

    for i, l in enumerate(geplaatst):
        pos = i % per_pagina
        if i and pos == 0:
            c.showPage()
        if l is None:
            continue
        code = pp.kinderen[l.id]["code"]
        x = marge + (pos % kol) * kw
        y = ph - marge - (pos // kol + 1) * kh
        c.setDash(2, 3); c.setStrokeGray(0.6); c.rect(x, y, kw, kh); c.setDash(); c.setStrokeGray(0)
        q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=10, border=2)
        q.add_data(f"{url}/c/{code}")
        q.make(fit=True)
        qr_maat = min(kh - 20 * mm, kw * 0.42)
        c.drawImage(ImageReader(q.make_image(fill_color="black", back_color="white").get_image()),
                    x + kw - qr_maat - 5 * mm, y + (kh - qr_maat) / 2, qr_maat, qr_maat)
        tb = kw - qr_maat - 14 * mm
        tx = x + 6 * mm
        passend(project.schoolnaam or pp.naam, normaal, 9, tx, y + kh - 10 * mm, tb)
        passend(l.voornaam or l.volledige_naam, vet, 16, tx, y + kh - 18 * mm, tb)
        passend(l.klas, normaal, 10, tx, y + kh - 23 * mm, tb)
        passend("Foto's bekijken en bestellen:", normaal, 9, tx, y + 24 * mm, tb)
        passend(url.replace("https://", ""), vet, 10, tx, y + 19 * mm, tb)
        passend("Jouw code:", normaal, 8.5, tx, y + 12 * mm, tb)
        passend(opmaak_code(code), vet, 14, tx, y + 6 * mm, tb)
    if not geplaatst:
        c.setFont(normaal, 12)
        c.drawString(marge, ph - 30 * mm, "Er zijn nog geen kinderen met foto's.")
    c.save()
    return pad
