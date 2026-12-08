"""Betalen via Mollie (iDEAL, creditcard, ...). Bankgegevens komen nooit in het portaal."""
from __future__ import annotations

import secrets
from dataclasses import dataclass

import httpx

MOLLIE_API = "https://api.mollie.com/v2"


@dataclass
class Betaling:
    id: str
    status: str            # open, pending, authorized, paid, canceled, expired, failed
    checkout_url: str = ""

    @property
    def betaald(self) -> bool:
        return self.status == "paid"

    @property
    def mislukt(self) -> bool:
        return self.status in ("canceled", "expired", "failed")


def bedrag(cent: int) -> dict:
    return {"currency": "EUR", "value": f"{cent // 100}.{cent % 100:02d}"}


class Mollie:
    def __init__(self, api_key: str, client: httpx.Client | None = None):
        self.client = client or httpx.Client(base_url=MOLLIE_API, timeout=20,
                                             headers={"Authorization": f"Bearer {api_key}"})

    def maak(self, cent: int, omschrijving: str, redirect_url: str, webhook_url: str | None,
             metadata: dict) -> Betaling:
        body = {"amount": bedrag(cent), "description": omschrijving[:255], "redirectUrl": redirect_url,
                "metadata": metadata, "locale": "nl_NL"}
        if webhook_url:
            body["webhookUrl"] = webhook_url
        r = self.client.post("/payments", json=body)
        r.raise_for_status()
        d = r.json()
        return Betaling(d["id"], d["status"], d["_links"]["checkout"]["href"])

    def haal(self, betaling_id: str) -> Betaling:
        if not betaling_id.startswith("tr_") or not betaling_id[3:].isalnum():
            raise ValueError("ongeldig betaling-id")
        r = self.client.get(f"/payments/{betaling_id}")
        r.raise_for_status()
        d = r.json()
        return Betaling(d["id"], d["status"])


class NepMollie:
    """Alleen voor ontwikkeling en tests: betalen gebeurt op een testpagina van het portaal zelf."""

    def __init__(self, portaal_url: str):
        self.url = portaal_url
        self.betalingen: dict[str, Betaling] = {}

    def maak(self, cent, omschrijving, redirect_url, webhook_url, metadata) -> Betaling:
        bid = "tr_nep" + secrets.token_hex(6)
        b = Betaling(bid, "open", f"{self.url}/testbetaling/{bid}")
        self.betalingen[bid] = b
        return b

    def haal(self, betaling_id: str) -> Betaling:
        b = self.betalingen.get(betaling_id)
        if not b:
            raise ValueError("onbekende betaling")
        return Betaling(b.id, b.status)

    def zet_status(self, betaling_id: str, status: str):
        self.betalingen[betaling_id].status = status
