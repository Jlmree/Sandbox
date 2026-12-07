"""Kernlogica van Schoolfoto Sorteerder: leerlingen, kaartjes, QR-herkenning, sorteren.

Alles draait lokaal: er wordt niets naar internet gestuurd.
"""
from __future__ import annotations

import csv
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


def _lees_rijen(pad: Path) -> list[list]:
    if pad.suffix.lower() in (".xlsx", ".xlsm"):
        import openpyxl
        wb = openpyxl.load_workbook(pad, read_only=True, data_only=True)
        ws = wb.worksheets[0]
        rijen = [list(r) for r in ws.iter_rows(values_only=True)]
        wb.close()
        return rijen
    if pad.suffix.lower() in (".csv", ".txt"):
        tekst = pad.read_bytes()
        for enc in ("utf-8-sig", "cp1252"):
            try:
                inhoud = tekst.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        dialect = csv.Sniffer().sniff(inhoud[:4096], delimiters=";,\t")
        return [r for r in csv.reader(inhoud.splitlines(), dialect)]
    raise ValueError("Gebruik een Excel-bestand (.xlsx) of CSV-bestand (.csv). "
                     "Een oud .xls-bestand kun je in Excel opslaan als .xlsx.")


def lees_leerlingenlijst(pad: str | Path) -> list[Leerling]:
    """Leest een Excel/CSV-lijst. Herkent zelf de kolommen (Voornaam, Achternaam, Klas, ...)."""
    pad = Path(pad)
    rijen = _lees_rijen(pad)

    # Zoek de koprij: de eerste rij waarin we een naam- en klaskolom herkennen
    kop_idx, kolommen = None, {}
    for i, rij in enumerate(rijen[:20]):
        gevonden = {}
        for j, cel in enumerate(rij):
            n = _norm(cel)
            for sleutel, namen in KOLOMNAMEN.items():
                if n in namen and sleutel not in gevonden:
                    gevonden[sleutel] = j
        heeft_naam = "naam" in gevonden or ("voornaam" in gevonden and "achternaam" in gevonden)
        if heeft_naam and "klas" in gevonden:
            kop_idx, kolommen = i, gevonden
            break
    if kop_idx is None:
        raise ValueError("Ik kan de kolommen niet vinden. Zorg dat de eerste rij kopjes heeft zoals "
                         "'Voornaam', 'Achternaam' en 'Klas' (of 'Naam' en 'Groep').")

    kop = rijen[kop_idx]
    gebruikt = set(kolommen.values())
    leerlingen: list[Leerling] = []
    gezien_ids: set[str] = set()

    def cel(rij, sleutel):
        j = kolommen.get(sleutel)
        if j is None or j >= len(rij) or rij[j] is None:
            return ""
        v = rij[j]
        if isinstance(v, float) and v.is_integer():
            v = int(v)
        return str(v).strip()

    for rij in rijen[kop_idx + 1:]:
        if not rij or all(c in (None, "") for c in rij):
            continue
        voornaam, tv, achternaam = cel(rij, "voornaam"), cel(rij, "tussenvoegsel"), cel(rij, "achternaam")
        if not (voornaam or achternaam):
            naam = cel(rij, "naam")
            if not naam:
                continue
            if "," in naam:                       # "Jansen, Piet" of "Berg, Anouk van der"
                achternaam, voornaam = [p.strip() for p in naam.split(",", 1)]
                vd = voornaam.split()
                while len(vd) > 1 and vd[-1].islower():
                    tv = (vd.pop() + " " + tv).strip()
                voornaam = " ".join(vd)
            else:                                 # "Piet Jansen" / "Piet de Vries"
                delen = naam.split()
                voornaam, rest = delen[0], delen[1:]
                tv_delen = []
                while len(rest) > 1 and rest[0].islower():   # "van der Berg" -> tussenvoegsel "van der"
                    tv_delen.append(rest.pop(0))
                tv, achternaam = " ".join(tv_delen), " ".join(rest)
        klas = cel(rij, "klas") or "Onbekend"
        lid = cel(rij, "id")
        if not lid or lid in gezien_ids:
            lid = f"L{len(leerlingen) + 1:04d}"
        lid = re.sub(r"[^A-Za-z0-9_-]", "", lid) or f"L{len(leerlingen) + 1:04d}"
        gezien_ids.add(lid)
        extra = {str(kop[j]): ("" if rij[j] is None else str(rij[j]))
                 for j in range(min(len(kop), len(rij))) if j not in gebruikt and kop[j]}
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
        if soort == "klas":
            c.setFont("Helvetica-Bold", 16)
            c.drawCentredString(x + kw / 2, y + 12 * mm, f"KLASFOTO {klas}")
            c.setFont("Helvetica", 9)
            c.drawCentredString(x + kw / 2, y + 6 * mm, "Fotografeer dit kaartje voor de groepsfoto")
        else:
            naam = l.volledige_naam
            grootte = 16 if len(naam) <= 26 else 12
            c.setFont("Helvetica-Bold", grootte)
            c.drawCentredString(x + kw / 2, y + 12 * mm, naam)
            c.setFont("Helvetica", 11)
            c.drawCentredString(x + kw / 2, y + 6 * mm, f"{klas}   ·   {l.id}" + (f"   ·   {schoolnaam}" if schoolnaam else ""))
    c.save()
    return pad


_detector = None


def _cv2():
    import cv2
    return cv2


def lees_qr(pad: str | Path) -> str | None:
    """Zoekt een Schoolfoto-QR-code in een foto. Geeft de tekst terug of None."""
    cv2 = _cv2()
    import numpy as np
    data = np.fromfile(str(pad), dtype=np.uint8)   # werkt ook met rare tekens in Windows-paden
    # Eerst snel op lage resolutie, daarna groter als dat niets oplevert
    for vlag in (cv2.IMREAD_REDUCED_GRAYSCALE_4, cv2.IMREAD_REDUCED_GRAYSCALE_2, cv2.IMREAD_GRAYSCALE):
        img = cv2.imdecode(data, vlag)
        if img is None:
            return None
        for det in (cv2.QRCodeDetectorAruco(), cv2.QRCodeDetector()):
            try:
                tekst, punten, _ = det.detectAndDecode(img)
            except cv2.error:
                continue
            if tekst and tekst.startswith(QR_PREFIX + "|"):
                return tekst
        if max(img.shape) < 1600 and vlag == cv2.IMREAD_GRAYSCALE:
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
        self.map = Path(map_)
        self.schoolnaam = ""
        self.leerlingen: dict[str, Leerling] = {}
        self.fotos: list[Foto] = []

    # ---- opslaan / laden ----
    @property
    def bestand(self) -> Path:
        return self.map / PROJECTBESTAND

    def opslaan(self):
        self.map.mkdir(parents=True, exist_ok=True)
        data = {
            "versie": 1,
            "schoolnaam": self.schoolnaam,
            "leerlingen": [asdict(l) for l in self.leerlingen.values()],
            "fotos": [asdict(f) for f in self.fotos],
        }
        tmp = self.bestand.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, self.bestand)

    @classmethod
    def laden(cls, map_: str | Path) -> "Project":
        p = cls(map_)
        if p.bestand.exists():
            data = json.loads(p.bestand.read_text(encoding="utf-8"))
            p.schoolnaam = data.get("schoolnaam", "")
            p.leerlingen = {d["id"]: Leerling(**d) for d in data.get("leerlingen", [])}
            p.fotos = [Foto(**d) for d in data.get("fotos", [])]
        return p

    # ---- leerlingen ----
    def importeer_leerlingen(self, pad) -> int:
        nieuw = lees_leerlingenlijst(pad)
        self.leerlingen = {l.id: l for l in nieuw}
        return len(nieuw)

    def klassen(self) -> list[str]:
        return sorted({l.klas for l in self.leerlingen.values()}, key=klas_sorteersleutel)

    def leerlingen_gesorteerd(self) -> list[Leerling]:
        return sorted(self.leerlingen.values(), key=lambda l: (klas_sorteersleutel(l.klas), l.sorteernaam))

    # ---- foto's ----
    def scan_map(self, fotomap, voortgang=None, stop=None) -> dict:
        """Leest alle foto's in een map (ook submappen), zoekt QR-codes en wijst foto's toe.

        voortgang(i, totaal) wordt tijdens het scannen aangeroepen. Al gescande foto's
        worden niet opnieuw gelezen, zodat je later extra mappen kunt toevoegen.
        """
        fotomap = Path(fotomap).resolve()
        bekend = {f.pad for f in self.fotos}
        nieuwe = [p for p in sorted(fotomap.rglob("*"))
                  if p.suffix.lower() in FOTO_EXTENSIES and p.is_file() and str(p) not in bekend
                  and self.map not in p.parents]
        totaal = len(nieuwe)
        klaar = 0

        def verwerk(p: Path) -> Foto:
            return Foto(pad=str(p), tijd=opnametijd(p), qr=lees_qr(p))

        resultaten = []
        with ThreadPoolExecutor(max_workers=max(2, (os.cpu_count() or 4) - 1)) as pool:
            for f in pool.map(verwerk, nieuwe):
                resultaten.append(f)
                klaar += 1
                if voortgang:
                    voortgang(klaar, totaal)
                if stop and stop():
                    break
        self.fotos.extend(resultaten)
        self.wijs_automatisch_toe()
        return {"nieuw": len(resultaten), "kaartjes": sum(1 for f in resultaten if f.qr)}

    def wijs_automatisch_toe(self):
        """Loop alle foto's langs op opnametijd: na een kaartje horen de foto's bij dat kind,
        tot het volgende kaartje. Handmatige keuzes blijven altijd staan."""
        self.fotos.sort(key=lambda f: (f.tijd, f.naam))
        huidig = GEEN
        for f in self.fotos:
            if f.qr:
                _, soort, waarde = f.qr.split("|", 2)
                if soort == "L":
                    huidig = waarde if waarde in self.leerlingen else GEEN
                elif soort == "K":
                    huidig = f"KLAS:{waarde}"
                if not f.handmatig:
                    f.toegewezen = KAARTJE
                continue
            if not f.handmatig:
                f.toegewezen = huidig

    def wijs_toe(self, fotos: list[Foto], doel: str):
        for f in fotos:
            f.toegewezen = doel
            f.handmatig = True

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

    # ---- exporteren ----
    def exporteer(self, doelmap, voortgang=None) -> dict:
        """Kopieert (nooit verplaatsen!) de foto's naar doelmap/Klas/Naam/... en maakt een overzicht."""
        doelmap = Path(doelmap)
        doelmap.mkdir(parents=True, exist_ok=True)
        taken = []
        for l in self.leerlingen_gesorteerd():
            fs = self.fotos_van(l.id)
            if not fs:
                continue
            klas = veilig(l.klas)
            naam = veilig("_".join(p for p in (l.achternaam, l.tussenvoegsel, l.voornaam) if p))
            submap = doelmap / klas / f"{naam}_{l.id}"
            for n, f in enumerate(fs, 1):
                taken.append((f, submap / f"{klas}_{naam}_{n:02d}{Path(f.pad).suffix.lower()}", l, l.klas))
        for klas in self.klassen():
            for n, f in enumerate(self.fotos_van(f"KLAS:{klas}"), 1):
                taken.append((f, doelmap / veilig(klas) / "_Groepsfoto" /
                              f"{veilig(klas)}_groepsfoto_{n:02d}{Path(f.pad).suffix.lower()}", None, klas))

        rijen = []
        for i, (f, doel, l, klasnaam) in enumerate(taken, 1):
            doel.parent.mkdir(parents=True, exist_ok=True)
            if not doel.exists() or doel.stat().st_size != Path(f.pad).stat().st_size:
                shutil.copy2(f.pad, doel)
            rijen.append([l.id if l else "", l.volledige_naam if l else "Groepsfoto",
                          klasnaam, doel.name,
                          str(doel.relative_to(doelmap)), "ja" if f.favoriet else "", f.naam])
            if voortgang:
                voortgang(i, len(taken))

        with open(doelmap / "overzicht_fotos.csv", "w", newline="", encoding="utf-8-sig") as fh:
            w = csv.writer(fh, delimiter=";")
            w.writerow(["Leerlingnummer", "Naam", "Klas", "Bestand", "Pad", "Favoriet", "Origineel"])
            w.writerows(rijen)
        zonder = self.zonder_fotos()
        with open(doelmap / "leerlingen_zonder_foto.csv", "w", newline="", encoding="utf-8-sig") as fh:
            w = csv.writer(fh, delimiter=";")
            w.writerow(["Leerlingnummer", "Naam", "Klas"])
            w.writerows([[l.id, l.volledige_naam, l.klas] for l in zonder])
        return {"gekopieerd": len(taken), "zonder_foto": len(zonder)}


def veilig(s: str) -> str:
    """Maakt een nette bestandsnaam: geen accenten, spaties of verboden tekens."""
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = re.sub(r"[^A-Za-z0-9-]+", "_", s).strip("_")
    return s or "onbekend"
