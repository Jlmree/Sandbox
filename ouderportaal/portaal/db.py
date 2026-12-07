"""Database (SQLite). Eén bestand in de datamap; per verzoek een eigen verbinding."""
from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS fotodag (
    id TEXT PRIMARY KEY,                 -- gekozen door het sorteerprogramma (willekeurig)
    naam TEXT NOT NULL,                  -- bv. 'Schoolfoto 2026'
    school TEXT NOT NULL DEFAULT '',
    sluitdatum TEXT NOT NULL,            -- laatste dag om te bestellen (YYYY-MM-DD)
    wisdatum TEXT NOT NULL,              -- vanaf deze dag wordt alles gewist
    gezinskorting INTEGER NOT NULL DEFAULT 0,   -- procent bij 2 of meer kinderen in een bestelling
    bijgewerkt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS product (
    fotodag_id TEXT NOT NULL REFERENCES fotodag(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    naam TEXT NOT NULL,
    prijs_cent INTEGER NOT NULL,
    digitaal INTEGER NOT NULL DEFAULT 0,
    volgorde INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (fotodag_id, code)
);
CREATE TABLE IF NOT EXISTS kind (
    id INTEGER PRIMARY KEY,
    fotodag_id TEXT NOT NULL REFERENCES fotodag(id) ON DELETE CASCADE,
    extern TEXT NOT NULL,                -- id uit het sorteerprogramma (willekeurig, geen leerlingnummer)
    code_hmac TEXT NOT NULL UNIQUE,      -- HMAC van de toegangscode; de code zelf staat nergens
    voornaam TEXT NOT NULL,
    klas TEXT NOT NULL,
    UNIQUE (fotodag_id, extern)
);
CREATE TABLE IF NOT EXISTS foto (
    id TEXT PRIMARY KEY,                 -- willekeurig, in de url
    fotodag_id TEXT NOT NULL REFERENCES fotodag(id) ON DELETE CASCADE,
    extern TEXT NOT NULL,
    soort TEXT NOT NULL CHECK (soort IN ('kind', 'klas', 'gezin')),
    klas TEXT NOT NULL DEFAULT '',
    volgorde INTEGER NOT NULL DEFAULT 0,
    bestand TEXT NOT NULL,
    UNIQUE (fotodag_id, extern)
);
CREATE TABLE IF NOT EXISTS foto_kind (
    foto_id TEXT NOT NULL REFERENCES foto(id) ON DELETE CASCADE,
    kind_id INTEGER NOT NULL REFERENCES kind(id) ON DELETE CASCADE,
    PRIMARY KEY (foto_id, kind_id)
);
CREATE TABLE IF NOT EXISTS ouder (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    aangemaakt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ouder_kind (
    ouder_id INTEGER NOT NULL REFERENCES ouder(id) ON DELETE CASCADE,
    kind_id INTEGER NOT NULL REFERENCES kind(id) ON DELETE CASCADE,
    gekoppeld TEXT NOT NULL,
    PRIMARY KEY (ouder_id, kind_id)
);
CREATE TABLE IF NOT EXISTS login_token (
    hash TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    kind_id INTEGER REFERENCES kind(id) ON DELETE CASCADE,
    verloopt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessie (
    hash TEXT PRIMARY KEY,
    ouder_id INTEGER NOT NULL REFERENCES ouder(id) ON DELETE CASCADE,
    csrf TEXT NOT NULL,
    verloopt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS poging (
    sleutel TEXT NOT NULL,               -- bv. 'code:<ip>' of 'mail:<email>'
    tijd TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS poging_sleutel ON poging(sleutel, tijd);
CREATE TABLE IF NOT EXISTS mandje (
    ouder_id INTEGER NOT NULL REFERENCES ouder(id) ON DELETE CASCADE,
    foto_id TEXT NOT NULL REFERENCES foto(id) ON DELETE CASCADE,
    product_code TEXT NOT NULL,
    aantal INTEGER NOT NULL,
    PRIMARY KEY (ouder_id, foto_id, product_code)
);
CREATE TABLE IF NOT EXISTS bestelling (
    nummer TEXT PRIMARY KEY,
    ouder_id INTEGER REFERENCES ouder(id) ON DELETE SET NULL,
    email TEXT,                          -- gewist bij de bewaartermijn
    fotodag_id TEXT,                     -- blijft staan voor de boekhouding
    status TEXT NOT NULL CHECK (status IN ('open', 'betaald', 'mislukt', 'verwerkt')),
    subtotaal_cent INTEGER NOT NULL,
    korting_cent INTEGER NOT NULL DEFAULT 0,
    totaal_cent INTEGER NOT NULL,
    mollie_id TEXT,
    aangemaakt TEXT NOT NULL,
    betaald TEXT
);
CREATE TABLE IF NOT EXISTS bestelregel (
    bestelling_nummer TEXT NOT NULL REFERENCES bestelling(nummer) ON DELETE CASCADE,
    foto_id TEXT,                        -- leeg na wissen
    foto_extern TEXT,
    kind_externen TEXT,                  -- komma-gescheiden; leeg na wissen
    product_code TEXT NOT NULL,
    productnaam TEXT NOT NULL,
    prijs_cent INTEGER NOT NULL,
    aantal INTEGER NOT NULL,
    digitaal INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS download (
    id TEXT PRIMARY KEY,
    bestelling_nummer TEXT NOT NULL REFERENCES bestelling(nummer) ON DELETE CASCADE,
    foto_extern TEXT NOT NULL,
    bestandsnaam TEXT NOT NULL,
    bestand TEXT NOT NULL,
    verloopt TEXT NOT NULL,
    UNIQUE (bestelling_nummer, foto_extern)
);
CREATE TABLE IF NOT EXISTS api_sleutel (
    hash TEXT PRIMARY KEY,
    naam TEXT NOT NULL,
    aangemaakt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS logboek (
    tijd TEXT NOT NULL,
    wie TEXT NOT NULL,
    wat TEXT NOT NULL
);
"""


def nu() -> datetime:
    return datetime.now(timezone.utc)


def tijd(dt: datetime | None = None) -> str:
    return (dt or nu()).strftime("%Y-%m-%dT%H:%M:%SZ")


def verbind(pad: Path) -> sqlite3.Connection:
    pad.parent.mkdir(parents=True, exist_ok=True)
    # Eén verbinding per verzoek; FastAPI kan hem in een andere thread gebruiken dan waar hij gemaakt is.
    con = sqlite3.connect(pad, timeout=15, isolation_level=None, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    con.execute("PRAGMA journal_mode = WAL")
    con.execute("PRAGMA busy_timeout = 15000")
    return con


def maak_schema(con: sqlite3.Connection):
    con.executescript(SCHEMA)


def log(con: sqlite3.Connection, wie: str, wat: str):
    """Logboek van belangrijke gebeurtenissen (inloggen, koppelen, downloaden). Geen foto's of codes."""
    con.execute("INSERT INTO logboek (tijd, wie, wat) VALUES (?, ?, ?)", (tijd(), wie, wat))
