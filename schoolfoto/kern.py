"""Kernlogica van Schoolfoto Sorteerder: leerlingen, kaartjes, QR-herkenning, sorteren.

Alles draait lokaal: er wordt niets naar internet gestuurd.
"""
from __future__ import annotations

import csv
import hashlib
import json
import os
import re
import shutil
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, asdict, field
from datetime import datetime
from pathlib import Path

QR_PREFIX = "SF1"            # versie van het kaartjesformaat
FOTO_EXTENSIES = {".jpg", ".jpeg", ".png", ".tif", ".tiff"}
PROJECTBESTAND = "schoolfoto_project.json"

# Speciale toewijzingen
KAARTJE = "__kaartje__"      # de foto van het naamkaartje zelf
GEEN = ""                    # nog niet toegewezen
WEG = "__weg__"              # bewust weggegooid (mislukt, ogen dicht, ...)


# ----------------------------------------------------------------------------
# Leerlingen
# ----------------------------------------------------------------------------
@dataclass
class Leerling:
    id: str
    voornaam: str
    achternaam: str
    klas: str
    tussenvoegsel: str = ""
    extra: dict = field(default_factory=dict)   # overige kolommen uit Excel

    @property
    def volledige_naam(self) -> str:
        return " ".join(p for p in (self.voornaam, self.tussenvoegsel, self.achternaam) if p)

    @property
    def sorteernaam(self) -> str:
        return f"{self.achternaam} {self.voornaam}".lower()


def _norm(s) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s or "").strip().lower())


KOLOMNAMEN = {
    "voornaam": {"voornaam", "roepnaam", "firstname", "voornamen"},
    "tussenvoegsel": {"tussenvoegsel", "tussenvoegsels", "tv", "voorvoegsel"},
    "achternaam": {"achternaam", "familienaam", "lastname", "geslachtsnaam"},
    "naam": {"naam", "leerling", "volledigenaam", "name", "leerlingnaam"},
    "klas": {"klas", "groep", "klasgroep", "class", "jaargroep", "stamgroep"},
    "id": {"leerlingnummer", "leerlingnr", "nummer", "id", "llnr", "studentnummer"},
}


def _lees_bladen(pad: Path) -> list[list[list]]:
    """Geeft per werkblad de rijen terug (een CSV heeft er een)."""
    if not pad.exists():
        raise ValueError(f"Bestand niet gevonden: {pad}")
    if pad.suffix.lower() in (".xlsx", ".xlsm"):
        import openpyxl
        try:
            wb = openpyxl.load_workbook(pad, read_only=True, data_only=True)
        except Exception as ex:
            raise ValueError(f"Dit Excel-bestand kan niet worden geopend ({ex}). "
                             "Sla het in Excel opnieuw op als .xlsx en probeer het nog eens.")
        bladen = [[list(r) for r in ws.iter_rows(values_only=True)] for ws in wb.worksheets]
        wb.close()
        return bladen
    if pad.suffix.lower() in (".csv", ".txt"):
        tekst = pad.read_bytes()
        inhoud = None
        for enc in ("utf-8-sig", "cp1252", "latin-1"):
            try:
                inhoud = tekst.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        try:
            dialect = csv.Sniffer().sniff(inhoud[:4096], delimiters=";,\t")
        except csv.Error:
            dialect = csv.excel
            dialect.delimiter = ";"
        return [[r for r in csv.reader(inhoud.splitlines(), dialect)]]
    raise ValueError("Gebruik een Excel-bestand (.xlsx) of CSV-bestand (.csv). "
                     "Een oud .xls-bestand kun je in Excel opslaan als .xlsx.")


def _zoek_koprij(rijen):
    """De eerste rij waarin we een naam- en klaskolom herkennen."""
    for i, rij in enumerate(rijen[:30]):
        gevonden = {}
        for j, cel in enumerate(rij):
            n = _norm(cel)
            for sleutel, namen in KOLOMNAMEN.items():
                if n in namen and sleutel not in gevonden:
                    gevonden[sleutel] = j
        heeft_naam = "naam" in gevonden or ("voornaam" in gevonden and "achternaam" in gevonden)
        if heeft_naam and "klas" in gevonden:
            return i, gevonden
    return None, {}


def _splits_naam(naam: str) -> tuple[str, str, str]:
    """'Jansen, Piet' / 'Berg, Anouk van der' / 'Anouk van der Berg' -> (voornaam, tv, achternaam)."""
    naam = " ".join(naam.split())
    tv = ""
    if "," in naam:
        achternaam, voornaam = [p.strip() for p in naam.split(",", 1)]
        vd = voornaam.split()
        while len(vd) > 1 and vd[-1].islower():
            tv = (vd.pop() + " " + tv).strip()
        return " ".join(vd), tv, achternaam
    delen = naam.split()
    voornaam, rest = delen[0], delen[1:]
    tv_delen = []
    while len(rest) > 1 and rest[0].islower():
        tv_delen.append(rest.pop(0))
    return voornaam, " ".join(tv_delen), " ".join(rest)


def _code_uit_naam(voornaam, tv, achternaam, klas) -> str:
    """Vaste code voor een kind zonder leerlingnummer: blijft gelijk als de lijst opnieuw
    wordt ingelezen, ook als er kinderen bijkomen of de volgorde verandert."""
    sleutel = "|".join(_norm(x) for x in (voornaam, tv, achternaam, klas))
    return "N" + hashlib.sha1(sleutel.encode("utf-8")).hexdigest()[:7].upper()


def lees_leerlingenlijst(pad: str | Path) -> list[Leerling]:
    """Leest een Excel/CSV-lijst. Herkent zelf de kolommen (Voornaam, Achternaam, Klas, ...)
    en zoekt de koprij op elk werkblad."""
    pad = Path(pad)
    rijen, kop_idx, kolommen = [], None, {}
    for blad in _lees_bladen(pad):
        kop_idx, kolommen = _zoek_koprij(blad)
        if kop_idx is not None:
            rijen = blad
            break
    if kop_idx is None:
        raise ValueError("Ik kan de kolommen niet vinden. Zorg dat er een rij met kopjes is zoals "
                         "'Voornaam', 'Achternaam' en 'Klas' (of 'Naam' en 'Groep').")

    kop = rijen[kop_idx]
    gebruikt = set(kolommen.values())

    def cel(rij, sleutel):
        j = kolommen.get(sleutel)
        if j is None or j >= len(rij) or rij[j] is None:
            return ""
        v = rij[j]
        if isinstance(v, float) and v.is_integer():
            v = int(v)
        return " ".join(str(v).split())

    ruw = []
    for rij in rijen[kop_idx + 1:]:
        if not rij or all(c is None or str(c).strip() == "" for c in rij):
            continue
        voornaam, tv, achternaam = cel(rij, "voornaam"), cel(rij, "tussenvoegsel"), cel(rij, "achternaam")
        if not (voornaam or achternaam):
            naam = cel(rij, "naam")
            if not naam:
                continue
            voornaam, tv, achternaam = _splits_naam(naam)
        klas = cel(rij, "klas") or "Onbekend"
        nummer = re.sub(r"[^A-Za-z0-9_-]", "", cel(rij, "id"))
        extra = {str(kop[j]): ("" if rij[j] is None else str(rij[j]))
                 for j in range(min(len(kop), len(rij))) if j not in gebruikt and kop[j]}
        ruw.append([nummer, voornaam, achternaam, klas, tv, extra])

    # Eerst de echte leerlingnummers vastleggen, daarna codes maken voor wie er geen (unieke) heeft
    tellingen: dict[str, int] = {}
    for r in ruw:
        if r[0]:
            tellingen[r[0]] = tellingen.get(r[0], 0) + 1
    bezet = {n for n, c in tellingen.items() if c == 1}
    leerlingen: list[Leerling] = []
    for nummer, voornaam, achternaam, klas, tv, extra in ruw:
        if nummer and tellingen[nummer] == 1:
            lid = nummer
        else:
            basis = _code_uit_naam(voornaam, tv, achternaam, klas)
            lid, k = basis, 2
            while lid in bezet:
                lid, k = f"{basis}-{k}", k + 1
            bezet.add(lid)
        leerlingen.append(Leerling(lid, voornaam, achternaam, klas, tv, extra))

    if not leerlingen:
        raise ValueError("De lijst bevat geen leerlingen onder de koprij.")
    return leerlingen


def klas_sorteersleutel(klas: str):
    """'Groep 2' < 'Groep 10': getallen netjes op volgorde."""
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", klas)]


# ----------------------------------------------------------------------------
# QR-codes en naamkaartjes
# ----------------------------------------------------------------------------
def qr_tekst_leerling(lid: str) -> str:
    return f"{QR_PREFIX}|L|{lid}"


def qr_tekst_klas(klas: str) -> str:
    return f"{QR_PREFIX}|K|{klas}"


_LETTERTYPEN = [
    ("C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/arialbd.ttf"),
    ("/System/Library/Fonts/Supplemental/Arial.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"),
    ("/Library/Fonts/Arial.ttf", "/Library/Fonts/Arial Bold.ttf"),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
]


def _lettertype() -> tuple[str, str]:
    """Een lettertype met Turkse, Poolse enz. letters (ş, ı, ł). Valt terug op Helvetica."""
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    if "SF-Normaal" in pdfmetrics.getRegisteredFontNames():
        return "SF-Normaal", "SF-Vet"
    windir = os.environ.get("WINDIR")
    kandidaten = ([(f"{windir}/Fonts/arial.ttf", f"{windir}/Fonts/arialbd.ttf")] if windir else []) + _LETTERTYPEN
    for normaal, vet in kandidaten:
        if os.path.exists(normaal) and os.path.exists(vet):
            try:
                pdfmetrics.registerFont(TTFont("SF-Normaal", normaal))
                pdfmetrics.registerFont(TTFont("SF-Vet", vet))
                return "SF-Normaal", "SF-Vet"
            except Exception:
                continue
    return "Helvetica", "Helvetica-Bold"


def maak_kaartjes_pdf(leerlingen: list[Leerling], pad: str | Path, schoolnaam: str = "",
                      met_klaskaartjes: bool = True) -> Path:
    """Maakt een A4-PDF met 8 naamkaartjes per pagina (2 x 4), gesorteerd op klas en naam.

    Per klas komt eerst een klaskaartje (voor groepsfoto's), daarna de leerlingen.
    """
    import qrcode
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import mm
    from reportlab.lib.utils import ImageReader
    from reportlab.pdfgen import canvas

    from reportlab.pdfbase.pdfmetrics import stringWidth

    normaal, vet = _lettertype()
    pad = Path(pad)
    c = canvas.Canvas(str(pad), pagesize=A4)
    c.setTitle("Naamkaartjes schoolfoto")
    pb, ph = A4
    kol, rij_n = 2, 4
    marge = 10 * mm
    kw, kh = (pb - 2 * marge) / kol, (ph - 2 * marge) / rij_n

    def qr_img(tekst):
        q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=10, border=2)
        q.add_data(tekst)
        q.make(fit=True)
        return ImageReader(q.make_image(fill_color="black", back_color="white").get_image())

    kaartjes = []
    for klas in sorted({l.klas for l in leerlingen}, key=klas_sorteersleutel):
        if met_klaskaartjes:
            kaartjes.append(("klas", klas, None))
        for l in sorted((l for l in leerlingen if l.klas == klas), key=lambda l: l.sorteernaam):
            kaartjes.append(("leerling", klas, l))

    # Elke klas begint op een nieuwe pagina, zodat je per klas kunt uitdelen
    per_pagina = kol * rij_n
    geplaatst = []
    for k in kaartjes:
        if geplaatst and k[0] == "klas" and len(geplaatst) % per_pagina:
            geplaatst += [None] * (per_pagina - len(geplaatst) % per_pagina)
        geplaatst.append(k)

    for i, k in enumerate(geplaatst):
        pos = i % per_pagina
        if i and pos == 0:
            c.showPage()
        if k is None:
            continue
        soort, klas, l = k
        x = marge + (pos % kol) * kw
        y = ph - marge - (pos // kol + 1) * kh
        # snijlijnen
        c.setDash(2, 3)
        c.setStrokeGray(0.6)
        c.rect(x, y, kw, kh)
        c.setDash()
        c.setStrokeGray(0)
        qr_maat = min(kh - 22 * mm, kw * 0.6)
        tekst = qr_tekst_klas(klas) if soort == "klas" else qr_tekst_leerling(l.id)
        c.drawImage(qr_img(tekst), x + (kw - qr_maat) / 2, y + kh - qr_maat - 4 * mm, qr_maat, qr_maat)
        def tekst_passend(t, lettertype, grootte, y_pos):
            ruimte = kw - 8 * mm
            while grootte > 6 and stringWidth(t, lettertype, grootte) > ruimte:
                grootte -= 0.5
            while stringWidth(t, lettertype, grootte) > ruimte and len(t) > 4:
                t = t[:-2] + "…"
            c.setFont(lettertype, grootte)
            c.drawCentredString(x + kw / 2, y_pos, t)

        if soort == "klas":
            tekst_passend(f"KLASFOTO {klas}", vet, 16, y + 12 * mm)
            tekst_passend("Fotografeer dit kaartje voor de groepsfoto", normaal, 9, y + 6 * mm)
        else:
            tekst_passend(l.volledige_naam, vet, 16, y + 12 * mm)
            tekst_passend(f"{klas}   ·   {l.id}" + (f"   ·   {schoolnaam}" if schoolnaam else ""),
                          normaal, 11, y + 6 * mm)
    c.save()
    return pad


_detector = None


def _cv2():
    import cv2
    return cv2


def lees_qr(pad: str | Path) -> str | None:
    """Zoekt een Schoolfoto-QR-code in een foto. Geeft de tekst terug of None (ook bij een kapot bestand)."""
    try:
        return _lees_qr(pad)
    except Exception:
        return None


def _lees_qr(pad):
    cv2 = _cv2()
    import numpy as np
    data = np.fromfile(str(pad), dtype=np.uint8)   # werkt ook met rare tekens in Windows-paden
    if data.size == 0:
        return None
    # Eerst snel op lage resolutie, daarna groter als dat niets oplevert. Volledige resolutie
    # alleen bij kleine foto's: bij grote foto's levert dat niets extra op en kost het veel tijd.
    for vlag in (cv2.IMREAD_REDUCED_GRAYSCALE_4, cv2.IMREAD_REDUCED_GRAYSCALE_2, cv2.IMREAD_GRAYSCALE):
        img = cv2.imdecode(data, vlag)
        if img is None:
            continue
        for det in (cv2.QRCodeDetectorAruco(), cv2.QRCodeDetector()):
            try:
                tekst, punten, _ = det.detectAndDecode(img)
            except cv2.error:
                continue
            if tekst and tekst.startswith(QR_PREFIX + "|"):
                return tekst
        if vlag == cv2.IMREAD_REDUCED_GRAYSCALE_2 and max(img.shape[:2]) > 1600:
            break
    return None


def opnametijd(pad: Path) -> str:
    """Opnametijd uit EXIF (DateTimeOriginal), anders de wijzigingsdatum van het bestand."""
    try:
        from PIL import Image
        with Image.open(pad) as im:
            exif = im.getexif()
            t = exif.get_ifd(0x8769).get(36867) or exif.get(306)
            if t:
                sub = exif.get_ifd(0x8769).get(37521) or "0"
                return datetime.strptime(str(t).strip(), "%Y:%m:%d %H:%M:%S").isoformat() + f".{str(sub)[:3]:0<3}"
    except Exception:
        pass
    return datetime.fromtimestamp(pad.stat().st_mtime).isoformat()


# ----------------------------------------------------------------------------
# Project (alles wat bij één fotodag hoort)
# ----------------------------------------------------------------------------
@dataclass
class Foto:
    pad: str               # volledig pad naar het origineel
    tijd: str              # opnametijd (voor de volgorde)
    qr: str | None = None  # gevonden QR-tekst als dit een kaartje is
    toegewezen: str = GEEN # leerling-id, 'KLAS:<klas>', KAARTJE, WEG of GEEN
    handmatig: bool = False
    favoriet: bool = False

    @property
    def naam(self) -> str:
        return Path(self.pad).name


class Project:
    def __init__(self, map_: str | Path):
        self.map = Path(map_).resolve()
        self.schoolnaam = ""
        self.leerlingen: dict[str, Leerling] = {}
        self.fotos: list[Foto] = []
        self.exportmappen: list[str] = []
        self.fotomappen: list[str] = []

    # ---- opslaan / laden ----
    @property
    def bestand(self) -> Path:
        return self.map / PROJECTBESTAND

    def opslaan(self):
        self.map.mkdir(parents=True, exist_ok=True)
        data = {
            "versie": 1,
            "schoolnaam": self.schoolnaam,
            "fotomappen": self.fotomappen,
            "exportmappen": self.exportmappen,
            "leerlingen": [asdict(l) for l in self.leerlingen.values()],
            "fotos": [asdict(f) for f in self.fotos],
        }
        tmp = self.bestand.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        if self.bestand.exists():                       # vorige versie als reservekopie bewaren
            shutil.copy2(self.bestand, self.bestand.with_suffix(".backup.json"))
        os.replace(tmp, self.bestand)

    @classmethod
    def laden(cls, map_: str | Path) -> "Project":
        p = cls(map_)
        if p.bestand.exists():
            try:
                data = json.loads(p.bestand.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, UnicodeDecodeError):
                reserve = p.bestand.with_suffix(".backup.json")
                if not reserve.exists():
                    raise ValueError("Het projectbestand is beschadigd en er is geen reservekopie.")
                data = json.loads(reserve.read_text(encoding="utf-8"))
            p.schoolnaam = data.get("schoolnaam", "")
            p.fotomappen = data.get("fotomappen", [])
            p.exportmappen = data.get("exportmappen", [])
            p.leerlingen = {d["id"]: Leerling(**d) for d in data.get("leerlingen", [])}
            p.fotos = [Foto(**d) for d in data.get("fotos", [])]
        return p

    # ---- leerlingen ----
    def importeer_leerlingen(self, pad) -> int:
        nieuw = lees_leerlingenlijst(pad)
        self.leerlingen = {l.id: l for l in nieuw}
        self.wijs_automatisch_toe()
        return len(nieuw)

    def klassen(self) -> list[str]:
        return sorted({l.klas for l in self.leerlingen.values()}, key=klas_sorteersleutel)

    def leerlingen_gesorteerd(self) -> list[Leerling]:
        return sorted(self.leerlingen.values(), key=lambda l: (klas_sorteersleutel(l.klas), l.sorteernaam))

    # ---- foto's ----
    def _overslaan(self, p: Path) -> bool:
        """Niet inlezen: de projectmap zelf en eerdere exportmappen (anders tellen foto's dubbel)."""
        ouders = set(p.parents)
        if self.map in ouders:
            return True
        return any(Path(e) in ouders for e in self.exportmappen)

    def scan_map(self, fotomap, voortgang=None, stop=None) -> dict:
        """Leest alle foto's in een map (ook submappen), zoekt QR-codes en wijst foto's toe.

        voortgang(i, totaal) wordt tijdens het scannen aangeroepen. Al gescande foto's
        worden niet opnieuw gelezen, zodat je later extra mappen kunt toevoegen.
        """
        fotomap = Path(fotomap).resolve()
        if not fotomap.is_dir():
            raise ValueError(f"Map niet gevonden: {fotomap}")
        bekend = {f.pad for f in self.fotos}
        nieuwe = []
        for p in sorted(fotomap.rglob("*")):
            if (p.suffix.lower() in FOTO_EXTENSIES and not p.name.startswith("._")
                    and str(p) not in bekend and p.is_file() and not self._overslaan(p)):
                nieuwe.append(p)
        totaal = len(nieuwe)
        if voortgang:
            voortgang(0, totaal)

        def verwerk(p: Path) -> Foto:
            try:
                return Foto(pad=str(p), tijd=opnametijd(p), qr=lees_qr(p))
            except Exception:
                return Foto(pad=str(p), tijd="9999", qr=None)

        resultaten: list[Foto] = []
        gestopt = False
        pool = ThreadPoolExecutor(max_workers=max(2, (os.cpu_count() or 4) - 1))
        try:
            for f in pool.map(verwerk, nieuwe):
                resultaten.append(f)
                if voortgang:
                    voortgang(len(resultaten), totaal)
                if stop and stop():
                    gestopt = True
                    break
        finally:
            pool.shutdown(wait=True, cancel_futures=True)
        self.fotos.extend(resultaten)
        if str(fotomap) not in self.fotomappen:
            self.fotomappen.append(str(fotomap))
        self.wijs_automatisch_toe()
        return {"nieuw": len(resultaten), "kaartjes": sum(1 for f in resultaten if f.qr),
                "gestopt": gestopt, "totaal": totaal}

    def wijs_automatisch_toe(self):
        """Loop alle foto's langs op opnametijd: na een kaartje horen de foto's bij dat kind,
        tot het volgende kaartje. Handmatige keuzes blijven staan, behalve als het kind
        niet meer in de lijst staat (dan wordt de foto weer los)."""
        self.fotos.sort(key=lambda f: (f.tijd, f.naam))
        geldig = set(self.leerlingen) | {f"KLAS:{k}" for k in self.klassen()} | {GEEN, WEG, KAARTJE}
        huidig = GEEN
        for f in self.fotos:
            if f.handmatig and f.toegewezen not in geldig:
                f.handmatig = False
            if f.qr:
                _, soort, waarde = f.qr.split("|", 2)
                if soort == "L":
                    huidig = waarde if waarde in self.leerlingen else GEEN
                elif soort == "K":
                    huidig = f"KLAS:{waarde}" if f"KLAS:{waarde}" in geldig else GEEN
                if not f.handmatig:
                    f.toegewezen = KAARTJE
                continue
            if not f.handmatig:
                f.toegewezen = huidig

    def onbekende_kaartjes(self) -> list[Foto]:
        """Kaartjes waarvan het kind (of de klas) niet in de huidige lijst staat."""
        uit = []
        for f in self.fotos:
            if f.qr:
                _, soort, waarde = f.qr.split("|", 2)
                if (soort == "L" and waarde not in self.leerlingen) or (soort == "K" and waarde not in self.klassen()):
                    uit.append(f)
        return uit

    def wijs_toe(self, fotos: list[Foto], doel: str):
        for f in fotos:
            f.toegewezen = doel
            f.handmatig = True

    def wijs_toe_vanaf(self, start: Foto, doel: str) -> int:
        """Voor een kaartje dat niet herkend werd: deze foto en de foto's erna die bij
        hetzelfde kind stonden, tot het volgende kaartje, naar een ander kind."""
        self.fotos.sort(key=lambda f: (f.tijd, f.naam))
        i = next(j for j, f in enumerate(self.fotos) if f is start)
        oud, n = start.toegewezen, 0
        for j, f in enumerate(self.fotos[i:]):
            if j and (f.qr or f.toegewezen != oud):
                break
            f.toegewezen, f.handmatig = doel, True
            n += 1
        return n

    def fotos_van(self, doel: str) -> list[Foto]:
        return [f for f in self.fotos if f.toegewezen == doel]

    def los(self) -> list[Foto]:
        return [f for f in self.fotos if f.toegewezen == GEEN]

    def zonder_fotos(self) -> list[Leerling]:
        met = {f.toegewezen for f in self.fotos}
        return [l for l in self.leerlingen_gesorteerd() if l.id not in met]

    def telling(self) -> dict[str, int]:
        t: dict[str, int] = {}
        for f in self.fotos:
            t[f.toegewezen] = t.get(f.toegewezen, 0) + 1
        return t

    def verdachten(self) -> dict[str, str]:
        """Kinderen bij wie waarschijnlijk foto's van een ander kind staan, met de reden.

        Meestal is dan een kaartje niet gefotografeerd of niet leesbaar (bewogen), waardoor
        de foto's van het volgende kind bij het vorige terechtkomen. Twee aanwijzingen:
        1. Een kind zonder foto's zat in de lijst tussen twee kinderen van wie de kaartjes
           direct na elkaar zijn gefotografeerd: dan zitten zijn foto's waarschijnlijk bij
           het eerste van die twee.
        2. Een kind heeft opvallend veel foto's vergeleken met de rest.
        """
        uit: dict[str, str] = {}
        t = self.telling()
        volgorde = []                                   # leerling-ids in de volgorde van de kaartjes
        for f in sorted(self.fotos, key=lambda f: (f.tijd, f.naam)):
            if f.qr and f.qr.split("|", 2)[1] == "L":
                lid = f.qr.split("|", 2)[2]
                if lid in self.leerlingen:
                    volgorde.append(lid)
        direct_na = {}
        for a, b in zip(volgorde, volgorde[1:]):
            direct_na.setdefault(a, set()).add(b)
        lijst = self.leerlingen_gesorteerd()
        for i, l in enumerate(lijst):
            if t.get(l.id):
                continue
            # zoek het vorige en volgende kind in de lijst (zelfde klas) dat wel foto's heeft
            vorige = next((x for x in reversed(lijst[:i]) if t.get(x.id)), None)
            volgende = next((x for x in lijst[i + 1:] if t.get(x.id)), None)
            wie = f"{l.volledige_naam} ({l.id})"
            if vorige and volgende and volgende.id in direct_na.get(vorige.id, ()):
                uit[vorige.id] = f"bevat misschien de foto's van {wie}"
            elif vorige and not volgende and vorige.id == (volgorde[-1] if volgorde else None):
                uit[vorige.id] = f"bevat misschien de foto's van {wie}"
        aantallen = sorted(t[l.id] for l in self.leerlingen.values() if t.get(l.id))
        if len(aantallen) >= 5:
            mediaan = aantallen[len(aantallen) // 2]
            grens = max(6, round(1.7 * mediaan))
            for l in lijst:
                if t.get(l.id, 0) >= grens and l.id not in uit:
                    uit[l.id] = f"heeft veel foto's ({t[l.id]}, meestal {mediaan})"
        return uit

    def verdacht(self) -> list[Leerling]:
        v = self.verdachten()
        return [l for l in self.leerlingen_gesorteerd() if l.id in v]

    def ontbrekende_originelen(self) -> list[Foto]:
        return [f for f in self.fotos if not Path(f.pad).exists()]

    # ---- exporteren ----
    def exportplan(self, doelmap) -> list[tuple[Foto, Path, "Leerling | None", str]]:
        doelmap = Path(doelmap)
        taken = []
        for l in self.leerlingen_gesorteerd():
            fs = self.fotos_van(l.id)
            if not fs:
                continue
            klas = veilig(l.klas)
            naam = veilig("_".join(p for p in (l.achternaam, l.tussenvoegsel, l.voornaam) if p))
            submap = doelmap / klas / f"{naam}_{veilig(l.id)}"
            for n, f in enumerate(fs, 1):
                taken.append((f, submap / f"{klas}_{naam}_{n:02d}{Path(f.pad).suffix.lower()}", l, l.klas))
        for klas in self.klassen():
            for n, f in enumerate(self.fotos_van(f"KLAS:{klas}"), 1):
                taken.append((f, doelmap / veilig(klas) / "_Groepsfoto" /
                              f"{veilig(klas)}_groepsfoto_{n:02d}{Path(f.pad).suffix.lower()}", None, klas))
        return taken

    def exporteer(self, doelmap, voortgang=None) -> dict:
        """Kopieert (nooit verplaatsen!) de foto's naar doelmap/Klas/Naam/... en maakt een overzicht.

        Opnieuw exporteren naar dezelfde map werkt de map bij: foto's die inmiddels bij een
        ander kind horen, worden daar weggehaald (alleen bestanden die dit programma zelf maakte).
        """
        doelmap = Path(doelmap).resolve()
        for bron in self.fotomappen:
            if doelmap == Path(bron) or Path(bron) in doelmap.parents:
                raise ValueError("Kies een exportmap buiten de map met originele foto's.")
        if doelmap == self.map or self.map in doelmap.parents:
            raise ValueError("Kies een exportmap buiten de projectmap.")
        doelmap.mkdir(parents=True, exist_ok=True)
        if str(doelmap) not in self.exportmappen:
            self.exportmappen.append(str(doelmap))

        manifest_pad = doelmap / ".schoolfoto_export.json"
        try:
            vorig = json.loads(manifest_pad.read_text(encoding="utf-8"))
        except Exception:
            vorig = {}

        taken = self.exportplan(doelmap)
        nieuw_manifest, rijen, ontbreekt = {}, [], []
        for i, (f, doel, l, klasnaam) in enumerate(taken, 1):
            bron = Path(f.pad)
            if not bron.exists():
                ontbreekt.append(f)
                continue
            st = bron.stat()
            sleutel = f"{bron}|{st.st_size}|{int(st.st_mtime)}"
            rel = doel.relative_to(doelmap).as_posix()
            if vorig.get(rel) != sleutel or not doel.exists():
                doel.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(bron, doel)
            nieuw_manifest[rel] = sleutel
            rijen.append([l.id if l else "", l.volledige_naam if l else "Groepsfoto", klasnaam,
                          doel.name, rel, "ja" if f.favoriet else "", f.naam])
            if voortgang:
                voortgang(i, len(taken))

        # Oude exportbestanden opruimen die nu niet meer kloppen
        opgeruimd = 0
        for rel in set(vorig) - set(nieuw_manifest):
            p = doelmap / rel
            if p.is_file():
                p.unlink()
                opgeruimd += 1
                for ouder in p.parents:
                    if ouder == doelmap:
                        break
                    try:
                        ouder.rmdir()          # alleen als de map leeg is
                    except OSError:
                        break
        manifest_pad.write_text(json.dumps(nieuw_manifest, ensure_ascii=False, indent=0), encoding="utf-8")

        with open(doelmap / "overzicht_fotos.csv", "w", newline="", encoding="utf-8-sig") as fh:
            w = csv.writer(fh, delimiter=";")
            w.writerow(["Leerlingnummer", "Naam", "Klas", "Bestand", "Pad", "Favoriet", "Origineel"])
            w.writerows(rijen)
        zonder = self.zonder_fotos()
        with open(doelmap / "leerlingen_zonder_foto.csv", "w", newline="", encoding="utf-8-sig") as fh:
            w = csv.writer(fh, delimiter=";")
            w.writerow(["Leerlingnummer", "Naam", "Klas"])
            w.writerows([[l.id, l.volledige_naam, l.klas] for l in zonder])
        return {"gekopieerd": len(rijen), "zonder_foto": len(zonder), "ontbreekt": len(ontbreekt),
                "opgeruimd": opgeruimd}


_TRANSLIT = str.maketrans({"ł": "l", "Ł": "L", "ı": "i", "İ": "I", "ø": "o", "Ø": "O", "đ": "d", "Đ": "D",
                           "ß": "ss", "æ": "ae", "Æ": "Ae", "œ": "oe", "Œ": "Oe", "þ": "th", "ð": "d",
                           "'": "", "’": "", "`": ""})
_WINDOWS_VERBODEN = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(10)), *(f"LPT{i}" for i in range(10))}


def veilig(s: str) -> str:
    """Maakt een nette bestandsnaam: geen accenten, spaties of verboden tekens (ook niet voor Windows)."""
    s = unicodedata.normalize("NFKD", str(s).translate(_TRANSLIT)).encode("ascii", "ignore").decode()
    s = re.sub(r"[^A-Za-z0-9-]+", "_", s).strip("_-")[:60].strip("_-")
    if s.upper() in _WINDOWS_VERBODEN:
        s = "_" + s
    return s or "onbekend"
