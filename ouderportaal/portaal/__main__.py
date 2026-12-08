"""Beheer vanaf de opdrachtregel.

  python -m portaal sleutels            nieuwe PORTAAL_GEHEIM en PORTAAL_BESTANDSSLEUTEL tonen
  python -m portaal api-sleutel NAAM    API-sleutel maken voor het sorteerprogramma
  python -m portaal api-sleutels        API-sleutels tonen (alleen naam en datum)
  python -m portaal api-intrekken NAAM  API-sleutel(s) met die naam intrekken
  python -m portaal opruimen            nu wissen wat over de bewaartermijn is
  python -m portaal backup              nu een veilige kopie van de database maken (in data/backup)
  python -m portaal start               website starten (wist daarnaast elk uur automatisch)
"""
from __future__ import annotations

import logging
import secrets
import sys
import threading
import time

from cryptography.fernet import Fernet


def _con():
    from .config import Config
    from .db import maak_schema, verbind
    cfg = Config.uit_omgeving()
    con = verbind(cfg.data / "portaal.db")
    maak_schema(con)
    return cfg, con


def opruimen_eenmalig():
    from .logica import opruimen
    from .opslag import Opslag
    cfg, con = _con()
    try:
        return opruimen(con, Opslag(cfg.data / "bestanden", cfg.bestandssleutel))
    finally:
        con.close()


def backup(bewaar: int = 14):
    """Maakt een consistente kopie van de database (ook terwijl het portaal draait) in data/backup.
    De foto's staan al versleuteld in data/bestanden en veranderen niet meer: kopieer de hele datamap
    regelmatig naar een andere plek (bijv. de back-upfunctie van je hostingpartij)."""
    import sqlite3
    from datetime import datetime
    cfg, con = _con()
    try:
        doel = cfg.data / "backup"
        doel.mkdir(parents=True, exist_ok=True)
        pad = doel / f"portaal-{datetime.now():%Y%m%d-%H%M}.db"
        with sqlite3.connect(pad) as kopie:
            con.backup(kopie)
        kopie.close()
        for oud in sorted(doel.glob("portaal-*.db"))[:-bewaar]:
            oud.unlink()
        return pad
    finally:
        con.close()


def _elk_uur():
    log = logging.getLogger("portaal.opruimen")
    laatste_backup = None
    while True:
        try:
            vandaag = time.strftime("%Y%m%d")
            if laatste_backup != vandaag:
                log.info("Back-up gemaakt: %s", backup())
                laatste_backup = vandaag
        except Exception:
            log.exception("Back-up mislukt")
        try:
            t = opruimen_eenmalig()
            if any(t.values()):
                log.info("Opgeruimd: %s", t)
        except Exception:
            log.exception("Opruimen mislukt")
        time.sleep(3600)


def main(args: list[str]) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    opdracht = args[0] if args else "help"
    if opdracht == "sleutels":
        print(f"PORTAAL_GEHEIM={secrets.token_urlsafe(48)}")
        print(f"PORTAAL_BESTANDSSLEUTEL={Fernet.generate_key().decode()}")
        print("\nBewaar deze twee goed (bijvoorbeeld in een wachtwoordkluis). Zonder de bestandssleutel "
              "zijn de foto's op de server niet meer te lezen.")
    elif opdracht == "api-sleutel" and len(args) == 2:
        from .api import nieuwe_api_sleutel
        _, con = _con()
        print(nieuwe_api_sleutel(con, args[1]))
        print("\nVul deze sleutel in bij het sorteerprogramma. Hij wordt maar één keer getoond.")
    elif opdracht == "api-sleutels":
        _, con = _con()
        for r in con.execute("SELECT naam, aangemaakt FROM api_sleutel ORDER BY aangemaakt"):
            print(f"{r['naam']}\t{r['aangemaakt']}")
    elif opdracht == "api-intrekken" and len(args) == 2:
        _, con = _con()
        n = con.execute("DELETE FROM api_sleutel WHERE naam = ?", (args[1],)).rowcount
        print(f"{n} sleutel(s) ingetrokken.")
    elif opdracht == "opruimen":
        print(opruimen_eenmalig())
    elif opdracht == "backup":
        print(f"Back-up gemaakt: {backup()}")
    elif opdracht == "start":
        import uvicorn
        from .app import maak_app
        app = maak_app()
        threading.Thread(target=_elk_uur, daemon=True).start()
        # Geen toegangslog: de QR-link /c/<code> bevat de toegangscode, en IP-adressen horen niet in docker-logs.
        uvicorn.run(app, host="0.0.0.0", port=8000, proxy_headers=False, server_header=False, access_log=False)
    else:
        print(__doc__)
        return 0 if opdracht == "help" else 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
