"""Wat het portaal doet, los van de webpagina's: inloggen, koppelen, mandje, bestellen, wissen."""
from __future__ import annotations

import re
import secrets
import sqlite3
from dataclasses import dataclass
from datetime import date, timedelta

from . import beveiliging as bv
from .config import Config
from .db import log, nu, tijd
from .mail import Mailer

EMAIL_RE = re.compile(r"^[^@\s<>\"',;]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$")
LOGIN_MINUTEN = 15
MAX_AANTAL = 20


def normaliseer_email(email: str) -> str | None:
    e = str(email or "").strip().lower()
    if len(e) > 254 or not EMAIL_RE.match(e):
        return None
    return e


def euro(cent: int) -> str:
    return f"€ {cent // 100},{cent % 100:02d}"


# ---------------------------------------------------------------------------
# Inloggen
# ---------------------------------------------------------------------------
def vind_kind(con: sqlite3.Connection, cfg: Config, code: str):
    c = bv.normaliseer_code(code)
    if not bv.geldig_formaat(c):
        return None
    return con.execute("SELECT * FROM kind WHERE code_hmac = ?", (bv.code_hmac(cfg.geheim, c),)).fetchone()


def _aantal_ouders(con, kind_id: int) -> int:
    return con.execute("SELECT COUNT(*) FROM ouder_kind WHERE kind_id = ?", (kind_id,)).fetchone()[0]


def _is_gekoppeld(con, email: str, kind_id: int) -> bool:
    return con.execute("SELECT 1 FROM ouder_kind ok JOIN ouder o ON o.id = ok.ouder_id "
                       "WHERE o.email = ? AND ok.kind_id = ?", (email, kind_id)).fetchone() is not None


def _login_mail(cfg: Config, mailer: Mailer, email: str, t: str):
    link = f"{cfg.url}/inloggen/bevestig?t={t}"
    mailer.stuur(email, f"Inloggen bij {cfg.naam}",
                 f"Hallo,\n\nKlik op de link hieronder om in te loggen en de schoolfoto's te bekijken. "
                 f"De link werkt {LOGIN_MINUTEN} minuten en maar één keer.\n\n{link}\n\n"
                 f"Heb je dit niet zelf aangevraagd? Dan kun je deze mail negeren.\n\n"
                 f"Groeten,\n{cfg.naam}\n")


def _maak_login_token(con, email: str, kind_id: int | None) -> str:
    t = bv.token()
    con.execute("INSERT INTO login_token (hash, email, kind_id, verloopt) VALUES (?, ?, ?, ?)",
                (bv.token_hash(t), email, kind_id, tijd(nu() + timedelta(minutes=LOGIN_MINUTEN))))
    return t


def start_login_met_code(con, cfg: Config, mailer: Mailer, code: str, email: str, ip: str) -> str:
    """Eerste keer: toegangscode van het kaartje + e-mailadres. Geeft een statuswoord terug."""
    email_n = normaliseer_email(email)
    if not email_n:
        return "email_ongeldig"
    if bv.te_veel(con, "code", ip):
        return "te_veel"
    kind = vind_kind(con, cfg, code)
    if not kind:
        bv.tel(con, "code", ip)
        log(con, f"ip:{ip}", "onbekende toegangscode")
        return "code_onbekend"
    if not _is_gekoppeld(con, email_n, kind["id"]) and _aantal_ouders(con, kind["id"]) >= cfg.max_ouders_per_kind:
        log(con, f"ip:{ip}", f"kind {kind['id']} heeft al het maximum aantal ouders")
        return "vol"
    if bv.te_veel(con, "mail", email_n) or bv.te_veel(con, "mail-ip", ip):
        return "te_veel"
    bv.tel(con, "mail", email_n)
    bv.tel(con, "mail-ip", ip)
    _login_mail(cfg, mailer, email_n, _maak_login_token(con, email_n, kind["id"]))
    return "ok"


def start_login_met_email(con, cfg: Config, mailer: Mailer, email: str, ip: str) -> str:
    """Terugkerende ouder. Antwoordt altijd hetzelfde, zodat niemand kan zien welke adressen bestaan."""
    email_n = normaliseer_email(email)
    if not email_n:
        return "email_ongeldig"
    if bv.te_veel(con, "mail", email_n) or bv.te_veel(con, "mail-ip", ip):
        return "te_veel"
    bv.tel(con, "mail", email_n)
    bv.tel(con, "mail-ip", ip)
    if con.execute("SELECT 1 FROM ouder WHERE email = ?", (email_n,)).fetchone():
        _login_mail(cfg, mailer, email_n, _maak_login_token(con, email_n, None))
    return "ok"


def _koppel(con, cfg: Config, mailer: Mailer, ouder_id: int, email: str, kind) -> str:
    if con.execute("SELECT 1 FROM ouder_kind WHERE ouder_id = ? AND kind_id = ?",
                   (ouder_id, kind["id"])).fetchone():
        return "al_gekoppeld"
    anderen = [r["email"] for r in con.execute(
        "SELECT o.email FROM ouder_kind ok JOIN ouder o ON o.id = ok.ouder_id WHERE ok.kind_id = ?", (kind["id"],))]
    if len(anderen) >= cfg.max_ouders_per_kind:
        return "vol"
    con.execute("INSERT INTO ouder_kind (ouder_id, kind_id, gekoppeld) VALUES (?, ?, ?)",
                (ouder_id, kind["id"], tijd()))
    log(con, f"ouder:{ouder_id}", f"kind {kind['id']} gekoppeld")
    for ander in anderen:     # de andere ouder weet zo altijd dat er iemand bij is gekomen
        mailer.stuur(ander, f"Er is een tweede ouder toegevoegd bij {cfg.naam}",
                     f"Hallo,\n\nOp {nu():%d-%m-%Y} heeft een tweede e-mailadres toegang gekregen tot de "
                     f"schoolfoto's van {kind['voornaam']}. Het gaat om: {_maskeer(email)}\n\n"
                     f"Klopt dit niet? Neem dan contact op met {cfg.contact_email or cfg.naam}, "
                     f"dan zetten we de toegang direct stop.\n\nGroeten,\n{cfg.naam}\n")
    return "ok"


def _maskeer(email: str) -> str:
    naam, _, domein = email.partition("@")
    return f"{naam[:2]}{'*' * max(1, len(naam) - 2)}@{domein}"


def bevestig_login(con, cfg: Config, mailer: Mailer, t: str) -> tuple[str, str] | None:
    """Klik op de link in de mail. Geeft (sessietoken, kindstatus) terug, of None als de link ongeldig is."""
    h = bv.token_hash(str(t or ""))
    con.execute("BEGIN IMMEDIATE")
    try:
        rij = con.execute("SELECT * FROM login_token WHERE hash = ?", (h,)).fetchone()
        con.execute("DELETE FROM login_token WHERE hash = ?", (h,))        # altijd maar één keer bruikbaar
        if not rij or rij["verloopt"] < tijd():
            con.execute("COMMIT")
            return None
        email = rij["email"]
        o = con.execute("SELECT id FROM ouder WHERE email = ?", (email,)).fetchone()
        ouder_id = o["id"] if o else con.execute("INSERT INTO ouder (email, aangemaakt) VALUES (?, ?)",
                                                 (email, tijd())).lastrowid
        status = "geen"
        if rij["kind_id"]:
            kind = con.execute("SELECT * FROM kind WHERE id = ?", (rij["kind_id"],)).fetchone()
            status = _koppel(con, cfg, mailer, ouder_id, email, kind) if kind else "geen"
        if not con.execute("SELECT 1 FROM ouder_kind WHERE ouder_id = ?", (ouder_id,)).fetchone():
            # Geen enkel kind (bv. koppeling geweigerd): geen account aanmaken.
            con.execute("DELETE FROM ouder WHERE id = ? AND NOT EXISTS "
                        "(SELECT 1 FROM bestelling WHERE ouder_id = ?)", (ouder_id, ouder_id))
            con.execute("COMMIT")
            return None
        sessie = bv.token()
        con.execute("INSERT INTO sessie (hash, ouder_id, csrf, verloopt) VALUES (?, ?, ?, ?)",
                    (bv.token_hash(sessie), ouder_id, secrets.token_urlsafe(24),
                     tijd(nu() + timedelta(hours=cfg.sessie_uren))))
        log(con, f"ouder:{ouder_id}", "ingelogd")
        con.execute("COMMIT")
        return sessie, status
    except Exception:
        con.execute("ROLLBACK")
        raise


def koppel_met_code(con, cfg: Config, mailer: Mailer, ouder_id: int, code: str, ip: str) -> str:
    """Ingelogde ouder voegt een broertje of zusje toe met de code van diens kaartje."""
    if bv.te_veel(con, "code", ip):
        return "te_veel"
    kind = vind_kind(con, cfg, code)
    if not kind:
        bv.tel(con, "code", ip)
        return "code_onbekend"
    email = con.execute("SELECT email FROM ouder WHERE id = ?", (ouder_id,)).fetchone()["email"]
    return _koppel(con, cfg, mailer, ouder_id, email, kind)


def sessie(con, t: str | None):
    if not t:
        return None
    return con.execute("SELECT s.ouder_id, s.csrf, s.hash, o.email FROM sessie s JOIN ouder o ON o.id = s.ouder_id "
                       "WHERE s.hash = ? AND s.verloopt > ?", (bv.token_hash(t), tijd())).fetchone()


def uitloggen(con, t: str | None):
    if t:
        con.execute("DELETE FROM sessie WHERE hash = ?", (bv.token_hash(t),))


def verwijder_account(con, ouder_id: int):
    """Recht op vergetelheid: account, koppelingen en mandje weg. Bestellingen blijven voor de
    boekhouding, maar zonder e-mailadres."""
    con.execute("BEGIN IMMEDIATE")
    con.execute("UPDATE bestelling SET email = NULL, ouder_id = NULL WHERE ouder_id = ?", (ouder_id,))
    con.execute("DELETE FROM ouder WHERE id = ?", (ouder_id,))
    log(con, f"ouder:{ouder_id}", "account verwijderd")
    con.execute("COMMIT")


# ---------------------------------------------------------------------------
# Foto's bekijken
# ---------------------------------------------------------------------------
def kinderen_van(con, ouder_id: int):
    return con.execute(
        "SELECT k.*, f.naam AS fotodag_naam, f.school, f.sluitdatum FROM ouder_kind ok "
        "JOIN kind k ON k.id = ok.kind_id JOIN fotodag f ON f.id = k.fotodag_id "
        "WHERE ok.ouder_id = ? ORDER BY f.sluitdatum DESC, k.voornaam", (ouder_id,)).fetchall()


def fotos_van_kind(con, kind) -> dict[str, list]:
    eigen = con.execute("SELECT f.* FROM foto f JOIN foto_kind fk ON fk.foto_id = f.id "
                        "WHERE fk.kind_id = ? ORDER BY f.soort = 'gezin', f.volgorde", (kind["id"],)).fetchall()
    klas = con.execute("SELECT * FROM foto WHERE fotodag_id = ? AND soort = 'klas' AND klas = ? ORDER BY volgorde",
                       (kind["fotodag_id"], kind["klas"])).fetchall()
    return {"portret": [f for f in eigen if f["soort"] == "kind"],
            "gezin": [f for f in eigen if f["soort"] == "gezin"],
            "klas": klas}


def mag_foto_zien(con, ouder_id: int, foto_id: str) -> bool:
    return con.execute(
        "SELECT 1 FROM foto f WHERE f.id = ? AND ("
        " EXISTS (SELECT 1 FROM foto_kind fk JOIN ouder_kind ok ON ok.kind_id = fk.kind_id "
        "         WHERE fk.foto_id = f.id AND ok.ouder_id = ?)"
        " OR (f.soort = 'klas' AND EXISTS (SELECT 1 FROM ouder_kind ok JOIN kind k ON k.id = ok.kind_id "
        "         WHERE ok.ouder_id = ? AND k.fotodag_id = f.fotodag_id AND k.klas = f.klas)))",
        (foto_id, ouder_id, ouder_id)).fetchone() is not None


def fotodag_open(con, fotodag_id: str, vandaag: date | None = None) -> bool:
    """Bestellen kan tot en met de sluitdatum."""
    r = con.execute("SELECT sluitdatum FROM fotodag WHERE id = ?", (fotodag_id,)).fetchone()
    return bool(r) and (vandaag or date.today()).isoformat() <= r["sluitdatum"]


def producten(con, fotodag_id: str):
    return con.execute("SELECT * FROM product WHERE fotodag_id = ? ORDER BY volgorde, naam", (fotodag_id,)).fetchall()


# ---------------------------------------------------------------------------
# Mandje en bestellen
# ---------------------------------------------------------------------------
def mandje_toevoegen(con, ouder_id: int, foto_id: str, product_code: str, aantal: int) -> str:
    if not mag_foto_zien(con, ouder_id, foto_id):
        return "geen_toegang"
    foto = con.execute("SELECT fotodag_id FROM foto WHERE id = ?", (foto_id,)).fetchone()
    if not fotodag_open(con, foto["fotodag_id"]):
        return "gesloten"
    p = con.execute("SELECT * FROM product WHERE fotodag_id = ? AND code = ?",
                    (foto["fotodag_id"], product_code)).fetchone()
    if not p:
        return "onbekend_product"
    aantal = 1 if p["digitaal"] else max(1, min(MAX_AANTAL, int(aantal)))
    con.execute("INSERT INTO mandje (ouder_id, foto_id, product_code, aantal) VALUES (?, ?, ?, ?) "
                "ON CONFLICT (ouder_id, foto_id, product_code) DO UPDATE SET aantal = "
                "CASE WHEN ? THEN 1 ELSE MIN(?, mandje.aantal + excluded.aantal) END",
                (ouder_id, foto_id, product_code, aantal, p["digitaal"], MAX_AANTAL))
    return "ok"


def mandje_verwijderen(con, ouder_id: int, foto_id: str, product_code: str):
    con.execute("DELETE FROM mandje WHERE ouder_id = ? AND foto_id = ? AND product_code = ?",
                (ouder_id, foto_id, product_code))


@dataclass
class Mandje:
    fotodag_id: str
    fotodag_naam: str
    regels: list
    subtotaal: int
    korting: int
    korting_pct: int
    kinderen: int

    @property
    def totaal(self) -> int:
        return self.subtotaal - self.korting


def mandjes(con, ouder_id: int) -> list[Mandje]:
    """Het mandje, per fotodag (een bestelling hoort altijd bij één fotodag)."""
    rijen = con.execute(
        "SELECT m.foto_id, m.product_code, m.aantal, f.fotodag_id, f.soort, f.klas, p.naam AS productnaam, "
        "p.prijs_cent, p.digitaal, fd.naam AS fotodag_naam, fd.gezinskorting, "
        "(SELECT group_concat(k.voornaam, ' en ') FROM foto_kind fk JOIN kind k ON k.id = fk.kind_id "
        "  JOIN ouder_kind ok ON ok.kind_id = k.id AND ok.ouder_id = m.ouder_id WHERE fk.foto_id = f.id) AS namen, "
        "(SELECT group_concat(fk.kind_id) FROM foto_kind fk JOIN ouder_kind ok ON ok.kind_id = fk.kind_id "
        "  AND ok.ouder_id = m.ouder_id WHERE fk.foto_id = f.id) AS kind_ids "
        "FROM mandje m JOIN foto f ON f.id = m.foto_id JOIN fotodag fd ON fd.id = f.fotodag_id "
        "JOIN product p ON p.fotodag_id = f.fotodag_id AND p.code = m.product_code "
        "WHERE m.ouder_id = ? ORDER BY fd.naam, f.soort, f.volgorde, p.volgorde", (ouder_id,)).fetchall()
    # Alleen foto's die deze ouder (nog) mag zien: is een kind uit de lijst gehaald, dan kan zijn foto
    # niet meer besteld worden, ook niet als hij al in het mandje lag.
    rijen = [r for r in rijen if mag_foto_zien(con, ouder_id, r["foto_id"])]
    per: dict[str, list] = {}
    for r in rijen:
        per.setdefault(r["fotodag_id"], []).append(r)
    uit = []
    for fid, regels in per.items():
        sub = sum(r["prijs_cent"] * r["aantal"] for r in regels)
        kinderen = {k for r in regels for k in (r["kind_ids"] or "").split(",") if k}
        pct = regels[0]["gezinskorting"] if len(kinderen) >= 2 else 0
        uit.append(Mandje(fid, regels[0]["fotodag_naam"], regels, sub, sub * pct // 100, pct, len(kinderen)))
    return uit


def _nummer(con) -> str:
    while True:
        n = f"{nu():%y}-" + "".join(secrets.choice(bv.ALFABET) for _ in range(6))
        if not con.execute("SELECT 1 FROM bestelling WHERE nummer = ?", (n,)).fetchone():
            return n


def maak_bestelling(con, cfg: Config, mollie, ouder_id: int, fotodag_id: str) -> tuple[str, str] | None:
    m = next((m for m in mandjes(con, ouder_id) if m.fotodag_id == fotodag_id), None)
    if not m or m.totaal <= 0 or not fotodag_open(con, fotodag_id):
        return None
    email = con.execute("SELECT email FROM ouder WHERE id = ?", (ouder_id,)).fetchone()["email"]
    nummer = _nummer(con)
    con.execute("BEGIN IMMEDIATE")
    try:
        con.execute("INSERT INTO bestelling (nummer, ouder_id, email, fotodag_id, status, subtotaal_cent, "
                    "korting_cent, totaal_cent, aangemaakt) VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?)",
                    (nummer, ouder_id, email, fotodag_id, m.subtotaal, m.korting, m.totaal, tijd()))
        for r in m.regels:
            foto = con.execute("SELECT extern, soort, klas, fotodag_id FROM foto WHERE id = ?",
                               (r["foto_id"],)).fetchone()
            if foto["soort"] == "klas":
                # Een klasfoto hoort bij de eigen kinderen in die klas: zo weet de fotograaf bij wie
                # de afdruk in de envelop moet.
                externen = [x["extern"] for x in con.execute(
                    "SELECT k.extern FROM ouder_kind ok JOIN kind k ON k.id = ok.kind_id "
                    "WHERE ok.ouder_id = ? AND k.fotodag_id = ? AND k.klas = ?",
                    (ouder_id, foto["fotodag_id"], foto["klas"]))]
            else:
                externen = [x["extern"] for x in con.execute(
                    "SELECT k.extern FROM foto_kind fk JOIN kind k ON k.id = fk.kind_id "
                    "JOIN ouder_kind ok ON ok.kind_id = k.id AND ok.ouder_id = ? WHERE fk.foto_id = ?",
                    (ouder_id, r["foto_id"]))]
            con.execute("INSERT INTO bestelregel (bestelling_nummer, foto_id, foto_extern, kind_externen, "
                        "product_code, productnaam, prijs_cent, aantal, digitaal) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (nummer, r["foto_id"], foto["extern"], ",".join(externen), r["product_code"],
                         r["productnaam"], r["prijs_cent"], r["aantal"], r["digitaal"]))
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise
    webhook = None if "localhost" in cfg.url or "127.0.0.1" in cfg.url else f"{cfg.url}/mollie/webhook"
    b = mollie.maak(m.totaal, f"{cfg.naam} bestelling {nummer}", f"{cfg.url}/bestelling/{nummer}",
                    webhook, {"bestelling": nummer})
    con.execute("UPDATE bestelling SET mollie_id = ? WHERE nummer = ?", (b.id, nummer))
    log(con, f"ouder:{ouder_id}", f"bestelling {nummer} aangemaakt ({euro(m.totaal)})")
    return nummer, b.checkout_url


def verwerk_betaling(con, cfg: Config, mollie, mailer: Mailer, mollie_id: str) -> str | None:
    """Vraagt de status op bij Mollie (nooit vertrouwen op wat de browser of webhook zegt)."""
    best = con.execute("SELECT * FROM bestelling WHERE mollie_id = ?", (mollie_id,)).fetchone()
    if not best:
        return None
    if best["status"] != "open":
        return best["status"]
    b = mollie.haal(mollie_id)
    if b.betaald:
        con.execute("BEGIN IMMEDIATE")
        n = con.execute("UPDATE bestelling SET status = 'betaald', betaald = ? WHERE nummer = ? AND status = 'open'",
                        (tijd(), best["nummer"])).rowcount
        if n and best["ouder_id"]:
            for r in con.execute("SELECT foto_id, product_code FROM bestelregel WHERE bestelling_nummer = ?",
                                 (best["nummer"],)).fetchall():
                mandje_verwijderen(con, best["ouder_id"], r["foto_id"], r["product_code"])
        con.execute("COMMIT")
        if n:
            log(con, "mollie", f"bestelling {best['nummer']} betaald")
            dubbel = mogelijk_dubbel(con, best["nummer"])
            if dubbel:
                log(con, "mollie", f"bestelling {best['nummer']} lijkt dubbel betaald (zelfde als {dubbel})")
            if best["email"]:
                _bevestiging(con, cfg, mailer, best["nummer"], best["email"])
        return "betaald"
    if b.mislukt:
        con.execute("UPDATE bestelling SET status = 'mislukt' WHERE nummer = ? AND status = 'open'", (best["nummer"],))
        return "mislukt"
    return "open"


def mogelijk_dubbel(con, nummer: str) -> str | None:
    """Twee keer afgerekend (bv. in twee tabbladen) voor precies hetzelfde? Geeft het andere nummer terug."""
    b = con.execute("SELECT ouder_id, fotodag_id FROM bestelling WHERE nummer = ?", (nummer,)).fetchone()
    if not b or b["ouder_id"] is None:
        return None

    def inhoud(nr):
        return sorted((r["foto_id"] or "", r["product_code"], r["aantal"]) for r in con.execute(
            "SELECT foto_id, product_code, aantal FROM bestelregel WHERE bestelling_nummer = ?", (nr,)))
    eigen = inhoud(nummer)
    for ander in con.execute("SELECT nummer FROM bestelling WHERE ouder_id = ? AND fotodag_id = ? AND nummer != ? "
                             "AND status IN ('betaald', 'verwerkt')", (b["ouder_id"], b["fotodag_id"], nummer)):
        if inhoud(ander["nummer"]) == eigen:
            return ander["nummer"]
    return None


def _bevestiging(con, cfg, mailer, nummer, email):
    best = con.execute("SELECT * FROM bestelling WHERE nummer = ?", (nummer,)).fetchone()
    regels = con.execute("SELECT * FROM bestelregel WHERE bestelling_nummer = ?", (nummer,)).fetchall()
    lijst = "\n".join(f"- {r['aantal']} x {r['productnaam']} ({euro(r['prijs_cent'] * r['aantal'])})" for r in regels)
    digitaal = any(r["digitaal"] for r in regels)
    mailer.stuur(email, f"Bedankt voor je bestelling {nummer}",
                 f"Hallo,\n\nWe hebben je betaling ontvangen. Dit heb je besteld:\n\n{lijst}\n\n"
                 + (f"Korting: {euro(best['korting_cent'])}\n" if best["korting_cent"] else "")
                 + f"Totaal: {euro(best['totaal_cent'])}\n\n"
                 + ("Je digitale foto's zetten we zo snel mogelijk klaar; je krijgt dan een mail.\n" if digitaal else "")
                 + ("Je hebt bij het afrekenen ingestemd dat we de digitale foto's direct leveren. Daarmee "
                    "vervalt voor de digitale foto's het herroepingsrecht zodra ze klaarstaan.\n" if digitaal else "")
                 + "Afdrukken worden via school uitgedeeld. Afdrukken zijn op maat gemaakt (een foto van "
                   "je eigen kind) en kunnen daarom niet worden geretourneerd; is er iets mis met een afdruk, "
                   "neem dan contact op.\n\n"
                 + "Alle bedragen zijn inclusief btw.\n"
                 + f"Je bestelling bekijken: {cfg.url}/bestelling/{nummer}\n"
                 + f"Algemene voorwaarden: {cfg.url}/voorwaarden\n\nGroeten,\n{cfg.naam}\n"
                 + "\n".join(x for x in (cfg.adres, f"KvK {cfg.kvk}" if cfg.kvk else "",
                                         f"Btw {cfg.btw_nummer}" if cfg.btw_nummer else "", cfg.contact_email) if x)
                 + "\n")


# ---------------------------------------------------------------------------
# Wissen (bewaartermijn)
# ---------------------------------------------------------------------------
def opruimen(con, opslag, vandaag: date | None = None) -> dict:
    """Draait elke dag. Wist alles van fotodagen waarvan de wisdatum is bereikt, verlopen downloads,
    verlopen tokens en sessies, en accounts zonder kinderen."""
    vandaag_s = (vandaag or nu().date()).isoformat()
    telling = {"fotodagen": 0, "fotos": 0, "downloads": 0, "ouders": 0}
    for fd in con.execute("SELECT id FROM fotodag WHERE wisdatum <= ?", (vandaag_s,)).fetchall():
        telling["fotos"] += wis_fotodag(con, opslag, fd["id"])
        telling["fotodagen"] += 1
    for d in con.execute("SELECT id, bestand FROM download WHERE verloopt <= ?", (tijd(),)).fetchall():
        opslag.wis(d["bestand"])
        con.execute("DELETE FROM download WHERE id = ?", (d["id"],))
        telling["downloads"] += 1
    con.execute("DELETE FROM login_token WHERE verloopt <= ?", (tijd(),))
    con.execute("DELETE FROM sessie WHERE verloopt <= ?", (tijd(),))
    bv.ruim_pogingen_op(con)
    weg = con.execute("SELECT id FROM ouder o WHERE NOT EXISTS (SELECT 1 FROM ouder_kind ok WHERE ok.ouder_id = o.id) "
                      "AND NOT EXISTS (SELECT 1 FROM download d JOIN bestelling b ON b.nummer = d.bestelling_nummer "
                      "WHERE b.ouder_id = o.id)").fetchall()
    for o in weg:
        con.execute("UPDATE bestelling SET email = NULL, ouder_id = NULL WHERE ouder_id = ?", (o["id"],))
        con.execute("DELETE FROM ouder WHERE id = ?", (o["id"],))
    telling["ouders"] = len(weg)
    con.execute("DELETE FROM logboek WHERE tijd < ?", (tijd(nu() - timedelta(days=180)),))
    return telling


def wis_fotodag(con, opslag, fotodag_id: str) -> int:
    fotos = con.execute("SELECT bestand FROM foto WHERE fotodag_id = ?", (fotodag_id,)).fetchall()
    downloads = con.execute("SELECT d.bestand FROM download d JOIN bestelling b ON b.nummer = d.bestelling_nummer "
                            "WHERE b.fotodag_id = ?", (fotodag_id,)).fetchall()
    for f in [*fotos, *downloads]:
        opslag.wis(f["bestand"])
    con.execute("BEGIN IMMEDIATE")
    con.execute("DELETE FROM download WHERE bestelling_nummer IN (SELECT nummer FROM bestelling WHERE fotodag_id = ?)",
                (fotodag_id,))
    # Bestellingen blijven voor de boekhouding (bedrag, datum, product), zonder persoonsgegevens.
    con.execute("UPDATE bestelregel SET foto_id = NULL, kind_externen = NULL WHERE bestelling_nummer IN "
                "(SELECT nummer FROM bestelling WHERE fotodag_id = ?)", (fotodag_id,))
    con.execute("UPDATE bestelling SET email = NULL, ouder_id = NULL WHERE fotodag_id = ?", (fotodag_id,))
    con.execute("DELETE FROM fotodag WHERE id = ?", (fotodag_id,))
    log(con, "systeem", f"fotodag {fotodag_id} gewist ({len(fotos)} foto's)")
    con.execute("COMMIT")
    return len(fotos)
