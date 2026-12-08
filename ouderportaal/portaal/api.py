"""Koppeling met het sorteerprogramma. Alleen met een API-sleutel (zie: python -m portaal sleutel)."""
from __future__ import annotations

import hashlib
import re
import secrets
from datetime import date, timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field, field_validator

from . import beveiliging as bv
from . import logica as lg
from .db import log, nu, tijd
from .opslag import MAX_UPLOAD, OngeldigeFoto, schone_jpeg

ID_RE = r"^[A-Za-z0-9_-]{1,64}$"


def sleutel_hash(sleutel: str) -> str:
    return hashlib.sha256(b"api:" + sleutel.encode()).hexdigest()


def nieuwe_api_sleutel(con, naam: str) -> str:
    sleutel = "sfp_" + secrets.token_urlsafe(32)
    con.execute("INSERT INTO api_sleutel (hash, naam, aangemaakt) VALUES (?, ?, ?)",
                (sleutel_hash(sleutel), naam, tijd()))
    return sleutel


class Product(BaseModel):
    code: str = Field(pattern=ID_RE)
    naam: str = Field(min_length=1, max_length=80)
    prijs_cent: int = Field(ge=0, le=100_000)
    digitaal: bool = False


class Kind(BaseModel):
    id: str = Field(pattern=ID_RE)
    code: str
    voornaam: str = Field(min_length=1, max_length=60)
    klas: str = Field(min_length=1, max_length=40)

    @field_validator("code")
    @classmethod
    def _code(cls, v):
        c = bv.normaliseer_code(v)
        if not bv.geldig_formaat(c):
            raise ValueError("toegangscode heeft niet het juiste formaat")
        return c


class Fotodag(BaseModel):
    naam: str = Field(min_length=1, max_length=80)
    school: str = Field(default="", max_length=120)
    sluitdatum: date
    wisdatum: date
    gezinskorting: int = Field(default=0, ge=0, le=50)
    producten: list[Product] = Field(max_length=50)
    kinderen: list[Kind] = Field(max_length=5000)

    @field_validator("wisdatum")
    @classmethod
    def _wis(cls, v):
        if v > date.today() + timedelta(days=400):
            raise ValueError("wisdatum mag hooguit ruim een jaar vooruit liggen")
        return v


def maak_api(cfg, db, opslag, mailer, ip_van) -> APIRouter:
    r = APIRouter(prefix="/api/v1")

    def sleutel(request: Request, con=Depends(db)):
        ip = ip_van(request)
        kop = request.headers.get("authorization", "")
        if bv.te_veel(con, "api", ip):
            raise HTTPException(429, "te veel foute pogingen")
        if not kop.startswith("Bearer ") or not con.execute(
                "SELECT 1 FROM api_sleutel WHERE hash = ?", (sleutel_hash(kop[7:].strip()),)).fetchone():
            bv.tel(con, "api", ip)
            raise HTTPException(401, "ongeldige API-sleutel")
        return True

    def fotodag_of_404(con, fid):
        if not re.match(ID_RE, fid) or not con.execute("SELECT 1 FROM fotodag WHERE id = ?", (fid,)).fetchone():
            raise HTTPException(404, "onbekende fotodag")

    @r.get("/hallo")
    def hallo(_=Depends(sleutel)):
        return {"ok": True, "naam": cfg.naam}

    @r.put("/fotodagen/{fid}")
    def fotodag_bijwerken(fid: str, fd: Fotodag, _=Depends(sleutel), con=Depends(db)):
        """Zet fotodag, producten en kinderen klaar. Kinderen die niet meer in de lijst staan,
        worden verwijderd (bijvoorbeeld als er toch geen toestemming is)."""
        if not re.match(ID_RE, fid):
            raise HTTPException(422, "ongeldig id")
        if len({k.id for k in fd.kinderen}) != len(fd.kinderen):
            raise HTTPException(422, "dubbel kind-id")
        con.execute("BEGIN IMMEDIATE")
        try:
            con.execute("INSERT INTO fotodag (id, naam, school, sluitdatum, wisdatum, gezinskorting, bijgewerkt) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET naam = excluded.naam, "
                        "school = excluded.school, sluitdatum = excluded.sluitdatum, wisdatum = excluded.wisdatum, "
                        "gezinskorting = excluded.gezinskorting, bijgewerkt = excluded.bijgewerkt",
                        (fid, fd.naam, fd.school, fd.sluitdatum.isoformat(), fd.wisdatum.isoformat(),
                         fd.gezinskorting, tijd()))
            con.execute("DELETE FROM product WHERE fotodag_id = ?", (fid,))
            for i, p in enumerate(fd.producten):
                con.execute("INSERT INTO product (fotodag_id, code, naam, prijs_cent, digitaal, volgorde) "
                            "VALUES (?, ?, ?, ?, ?, ?)", (fid, p.code, p.naam, p.prijs_cent, int(p.digitaal), i))
            bestaand = {row["extern"]: row["id"] for row in
                        con.execute("SELECT id, extern FROM kind WHERE fotodag_id = ?", (fid,))}
            nieuw = {k.id for k in fd.kinderen}
            weg_bestanden = []
            for extern, kid in bestaand.items():
                if extern not in nieuw:
                    con.execute("DELETE FROM kind WHERE id = ?", (kid,))
            # Foto's van kinderen die uit de lijst zijn (bv. geen toestemming meer) direct wissen,
            # ook uit mandjes. Klasfoto's blijven: die horen bij de klas.
            for f in con.execute("SELECT id, bestand FROM foto f WHERE fotodag_id = ? AND soort != 'klas' AND NOT EXISTS "
                                 "(SELECT 1 FROM foto_kind fk WHERE fk.foto_id = f.id)", (fid,)).fetchall():
                con.execute("DELETE FROM foto WHERE id = ?", (f["id"],))
                weg_bestanden.append(f["bestand"])
            for k in fd.kinderen:
                h = bv.code_hmac(cfg.geheim, k.code)
                ander = con.execute("SELECT fotodag_id, extern FROM kind WHERE code_hmac = ?", (h,)).fetchone()
                if ander and (ander["fotodag_id"], ander["extern"]) != (fid, k.id):
                    raise HTTPException(409, f"toegangscode van kind {k.id} is al in gebruik")
                if k.id in bestaand:
                    con.execute("UPDATE kind SET code_hmac = ?, voornaam = ?, klas = ? WHERE id = ?",
                                (h, k.voornaam, k.klas, bestaand[k.id]))
                else:
                    con.execute("INSERT INTO kind (fotodag_id, extern, code_hmac, voornaam, klas) "
                                "VALUES (?, ?, ?, ?, ?)", (fid, k.id, h, k.voornaam, k.klas))
            # Producten die niet meer bestaan uit mandjes halen
            con.execute("DELETE FROM mandje WHERE foto_id IN (SELECT id FROM foto WHERE fotodag_id = ?) AND "
                        "product_code NOT IN (SELECT code FROM product WHERE fotodag_id = ?)", (fid, fid))
            log(con, "api", f"fotodag {fid} bijgewerkt: {len(fd.kinderen)} kinderen")
            con.execute("COMMIT")
        except Exception:
            con.execute("ROLLBACK")
            raise
        for naam in weg_bestanden:
            opslag.wis(naam)
        return {"ok": True, "kinderen": len(fd.kinderen)}

    @r.get("/fotodagen/{fid}/fotos")
    def fotolijst(fid: str, _=Depends(sleutel), con=Depends(db)):
        fotodag_of_404(con, fid)
        rijen = con.execute("SELECT f.extern, f.soort, f.klas, (SELECT group_concat(k.extern) FROM foto_kind fk "
                            "JOIN kind k ON k.id = fk.kind_id WHERE fk.foto_id = f.id) AS kinderen "
                            "FROM foto f WHERE f.fotodag_id = ?", (fid,)).fetchall()
        return {"fotos": [{"id": x["extern"], "soort": x["soort"], "klas": x["klas"],
                           "kinderen": sorted((x["kinderen"] or "").split(",")) if x["kinderen"] else []}
                          for x in rijen]}

    @r.put("/fotodagen/{fid}/fotos/{extern}")
    async def foto_uploaden(fid: str, extern: str, bestand: UploadFile = File(...), soort: str = Form(...),
                            kinderen: str = Form(""), klas: str = Form(""), volgorde: int = Form(0),
                            _=Depends(sleutel), con=Depends(db)):
        fotodag_of_404(con, fid)
        if not re.match(ID_RE, extern) or soort not in ("kind", "klas", "gezin"):
            raise HTTPException(422, "ongeldige foto")
        inhoud = await bestand.read(MAX_UPLOAD + 1)
        try:
            jpeg = schone_jpeg(inhoud)
        except OngeldigeFoto as ex:
            raise HTTPException(422, str(ex))
        externen = [x for x in kinderen.split(",") if x]
        kind_ids = []
        for x in externen:
            row = con.execute("SELECT id FROM kind WHERE fotodag_id = ? AND extern = ?", (fid, x)).fetchone()
            if not row:
                raise HTTPException(422, f"onbekend kind {x}")
            kind_ids.append(row["id"])
        if soort in ("kind", "gezin") and not kind_ids:
            raise HTTPException(422, "foto zonder kind")
        if soort == "klas" and not klas:
            raise HTTPException(422, "klasfoto zonder klas")
        naam = opslag.bewaar(jpeg)
        oud = con.execute("SELECT id, bestand FROM foto WHERE fotodag_id = ? AND extern = ?", (fid, extern)).fetchone()
        con.execute("BEGIN IMMEDIATE")
        if oud:
            foto_id = oud["id"]
            con.execute("UPDATE foto SET soort = ?, klas = ?, volgorde = ?, bestand = ? WHERE id = ?",
                        (soort, klas[:40], volgorde, naam, foto_id))
            con.execute("DELETE FROM foto_kind WHERE foto_id = ?", (foto_id,))
        else:
            foto_id = secrets.token_urlsafe(16)
            con.execute("INSERT INTO foto (id, fotodag_id, extern, soort, klas, volgorde, bestand) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?)", (foto_id, fid, extern, soort, klas[:40], volgorde, naam))
        for kid in kind_ids:
            con.execute("INSERT INTO foto_kind (foto_id, kind_id) VALUES (?, ?)", (foto_id, kid))
        con.execute("COMMIT")
        if oud:
            opslag.wis(oud["bestand"])
        return {"ok": True}

    @r.delete("/fotodagen/{fid}/fotos/{extern}")
    def foto_verwijderen(fid: str, extern: str, _=Depends(sleutel), con=Depends(db)):
        fotodag_of_404(con, fid)
        oud = con.execute("SELECT id, bestand FROM foto WHERE fotodag_id = ? AND extern = ?", (fid, extern)).fetchone()
        if oud:
            con.execute("DELETE FROM foto WHERE id = ?", (oud["id"],))
            opslag.wis(oud["bestand"])
        return {"ok": True}

    @r.delete("/fotodagen/{fid}")
    def fotodag_wissen(fid: str, _=Depends(sleutel), con=Depends(db)):
        fotodag_of_404(con, fid)
        n = lg.wis_fotodag(con, opslag, fid)
        return {"ok": True, "fotos": n}

    @r.get("/fotodagen/{fid}/bestellingen")
    def bestellingen(fid: str, status: str = "betaald", _=Depends(sleutel), con=Depends(db)):
        if status not in ("betaald", "verwerkt"):
            raise HTTPException(422, "status moet betaald of verwerkt zijn")
        uit = []
        for b in con.execute("SELECT * FROM bestelling WHERE fotodag_id = ? AND status = ? ORDER BY betaald",
                             (fid, status)).fetchall():
            regels = con.execute("SELECT * FROM bestelregel WHERE bestelling_nummer = ?", (b["nummer"],)).fetchall()
            uit.append({"nummer": b["nummer"], "betaald": b["betaald"], "totaal_cent": b["totaal_cent"],
                        "korting_cent": b["korting_cent"], "mogelijk_dubbel_met": lg.mogelijk_dubbel(con, b["nummer"]),
                        "regels": [{"foto": x["foto_extern"], "kinderen": [k for k in (x["kind_externen"] or "").split(",") if k],
                                    "product": x["product_code"], "productnaam": x["productnaam"],
                                    "aantal": x["aantal"], "digitaal": bool(x["digitaal"])} for x in regels]})
        return {"bestellingen": uit}

    @r.put("/bestellingen/{nummer}/downloads/{foto_extern}")
    async def download_uploaden(nummer: str, foto_extern: str, bestand: UploadFile = File(...),
                                bestandsnaam: str = Form("foto.jpg"), _=Depends(sleutel), con=Depends(db)):
        b = con.execute("SELECT * FROM bestelling WHERE nummer = ? AND status IN ('betaald', 'verwerkt')",
                        (nummer,)).fetchone()
        if not b:
            raise HTTPException(404, "onbekende of onbetaalde bestelling")
        if not con.execute("SELECT 1 FROM bestelregel WHERE bestelling_nummer = ? AND foto_extern = ? AND digitaal = 1",
                           (nummer, foto_extern)).fetchone():
            raise HTTPException(422, "deze foto is niet digitaal besteld")
        inhoud = await bestand.read(MAX_UPLOAD + 1)
        try:
            jpeg = schone_jpeg(inhoud, max_zijde=None, kwaliteit=95)
        except OngeldigeFoto as ex:
            raise HTTPException(422, str(ex))
        naam = re.sub(r"[^A-Za-z0-9_.-]", "_", bestandsnaam)[:80]
        if not naam.lower().endswith((".jpg", ".jpeg")):
            naam += ".jpg"
        oud = con.execute("SELECT bestand FROM download WHERE bestelling_nummer = ? AND foto_extern = ?",
                          (nummer, foto_extern)).fetchone()
        opgeslagen = opslag.bewaar(jpeg)
        con.execute("INSERT INTO download (id, bestelling_nummer, foto_extern, bestandsnaam, bestand, verloopt) "
                    "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (bestelling_nummer, foto_extern) DO UPDATE SET "
                    "bestand = excluded.bestand, bestandsnaam = excluded.bestandsnaam, verloopt = excluded.verloopt",
                    (secrets.token_urlsafe(16), nummer, foto_extern, naam, opgeslagen,
                     tijd(nu() + timedelta(days=cfg.download_dagen))))
        if oud:
            opslag.wis(oud["bestand"])
        return {"ok": True}

    @r.post("/bestellingen/{nummer}/verwerkt")
    def verwerkt(nummer: str, _=Depends(sleutel), con=Depends(db)):
        b = con.execute("SELECT * FROM bestelling WHERE nummer = ? AND status IN ('betaald', 'verwerkt')",
                        (nummer,)).fetchone()
        if not b:
            raise HTTPException(404, "onbekende of onbetaalde bestelling")
        con.execute("UPDATE bestelling SET status = 'verwerkt' WHERE nummer = ?", (nummer,))
        n = con.execute("SELECT COUNT(*) FROM download WHERE bestelling_nummer = ?", (nummer,)).fetchone()[0]
        if b["status"] == "betaald" and n and b["email"]:
            mailer.stuur(b["email"], f"Je digitale foto's staan klaar ({nummer})",
                         f"Hallo,\n\nJe digitale foto's van bestelling {nummer} staan klaar. Log in om ze te "
                         f"downloaden; dat kan {cfg.download_dagen} dagen.\n\n{cfg.url}/bestelling/{nummer}\n\n"
                         f"Groeten,\n{cfg.naam}\n")
        log(con, "api", f"bestelling {nummer} verwerkt")
        return {"ok": True, "downloads": n}

    return r
