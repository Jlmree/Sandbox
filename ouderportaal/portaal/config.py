"""Instellingen van het ouderportaal. Alles komt uit omgevingsvariabelen (zie .env.voorbeeld)."""
from __future__ import annotations

import base64
import os
from dataclasses import dataclass, field
from pathlib import Path


def _bool(waarde: str | None, standaard: bool) -> bool:
    if waarde is None or waarde == "":
        return standaard
    return waarde.strip().lower() in ("1", "ja", "true", "yes", "aan")


@dataclass
class Config:
    url: str = "http://localhost:8000"          # publiek adres, zonder / aan het eind
    naam: str = "Schoolfoto"                    # naam van de fotograaf, staat bovenaan elke pagina
    contact_email: str = ""                     # voor vragen van ouders en de privacyverklaring
    adres: str = ""                             # bedrijfsadres (wettelijk verplicht op een webwinkel)
    kvk: str = ""                               # KvK-nummer
    btw_nummer: str = ""                        # btw-identificatienummer
    data: Path = Path("data")                   # database en (versleutelde) bestanden
    geheim: bytes = b""                         # voor HMAC van toegangscodes en tokens
    bestandssleutel: bytes = b""                # Fernet-sleutel voor bestanden op schijf
    omgeving: str = "productie"                 # 'productie' of 'ontwikkeling'
    mollie_api_key: str = ""
    smtp_host: str = ""
    smtp_poort: int = 587
    smtp_gebruiker: str = ""
    smtp_wachtwoord: str = ""
    smtp_afzender: str = ""
    veilige_cookie: bool = True                 # cookie alleen via https
    max_ouders_per_kind: int = 2
    download_dagen: int = 30
    sessie_uren: int = 12
    proxy_headers: bool = False                 # achter een reverse proxy: echte IP uit X-Forwarded-For
    extra: dict = field(default_factory=dict)

    @property
    def ontwikkeling(self) -> bool:
        return self.omgeving == "ontwikkeling"

    @classmethod
    def uit_omgeving(cls, env=None) -> "Config":
        env = os.environ if env is None else env
        omgeving = env.get("PORTAAL_OMGEVING", "productie").strip().lower()
        geheim = env.get("PORTAAL_GEHEIM", "")
        sleutel = env.get("PORTAAL_BESTANDSSLEUTEL", "")
        if omgeving != "ontwikkeling":
            if len(geheim) < 32:
                raise RuntimeError("PORTAAL_GEHEIM ontbreekt of is te kort (minstens 32 tekens). "
                                   "Maak er een met: python -m portaal sleutels")
            if not sleutel:
                raise RuntimeError("PORTAAL_BESTANDSSLEUTEL ontbreekt. Maak er een met: python -m portaal sleutels")
        if not geheim:
            geheim = "ontwikkeling-geheim-niet-voor-productie-gebruiken!!"
        if not sleutel:
            sleutel = base64.urlsafe_b64encode(b"ontwikkeling-sleutel-32-bytes!!!").decode()
        return cls(
            url=env.get("PORTAAL_URL", "http://localhost:8000").rstrip("/"),
            naam=env.get("PORTAAL_NAAM", "Schoolfoto"),
            contact_email=env.get("PORTAAL_CONTACT_EMAIL", ""),
            adres=env.get("PORTAAL_ADRES", ""),
            kvk=env.get("PORTAAL_KVK", ""),
            btw_nummer=env.get("PORTAAL_BTW_NUMMER", ""),
            data=Path(env.get("PORTAAL_DATA", "data")),
            geheim=geheim.encode(),
            bestandssleutel=sleutel.encode(),
            omgeving=omgeving,
            mollie_api_key=env.get("MOLLIE_API_KEY", ""),
            smtp_host=env.get("SMTP_HOST", ""),
            smtp_poort=int(env.get("SMTP_POORT", "587")),
            smtp_gebruiker=env.get("SMTP_GEBRUIKER", ""),
            smtp_wachtwoord=env.get("SMTP_WACHTWOORD", ""),
            smtp_afzender=env.get("SMTP_AFZENDER", ""),
            veilige_cookie=_bool(env.get("PORTAAL_VEILIGE_COOKIE"), omgeving != "ontwikkeling"),
            max_ouders_per_kind=int(env.get("PORTAAL_MAX_OUDERS_PER_KIND", "2")),
            download_dagen=int(env.get("PORTAAL_DOWNLOAD_DAGEN", "30")),
            sessie_uren=int(env.get("PORTAAL_SESSIE_UREN", "12")),
            proxy_headers=_bool(env.get("PORTAAL_ACHTER_PROXY"), False),
        )
