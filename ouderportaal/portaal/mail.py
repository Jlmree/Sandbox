"""E-mail versturen. In ontwikkeling (of zonder SMTP) komt de mail in de log in plaats van in een mailbox."""
from __future__ import annotations

import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, make_msgid

from .config import Config

log = logging.getLogger("portaal.mail")


class Mailer:
    def __init__(self, cfg: Config):
        self.cfg = cfg
        self.verstuurd: list[EmailMessage] = []     # handig voor tests en ontwikkeling

    def stuur(self, aan: str, onderwerp: str, tekst: str):
        msg = EmailMessage()
        afzender = self.cfg.smtp_afzender or self.cfg.contact_email or "noreply@localhost"
        msg["From"] = formataddr((self.cfg.naam, afzender))
        msg["To"] = aan
        msg["Subject"] = onderwerp
        msg["Message-ID"] = make_msgid(domain=afzender.split("@")[-1])
        msg.set_content(tekst)
        self.verstuurd.append(msg)
        if not self.cfg.smtp_host:
            if not self.cfg.ontwikkeling:
                raise RuntimeError("SMTP_HOST is niet ingesteld: er kan geen mail worden verstuurd.")
            log.warning("MAIL (niet verstuurd, ontwikkeling) aan %s: %s\n%s", aan, onderwerp, tekst)
            return
        ctx = ssl.create_default_context()
        if self.cfg.smtp_poort == 465:
            with smtplib.SMTP_SSL(self.cfg.smtp_host, 465, context=ctx, timeout=20) as s:
                self._login_en_stuur(s, msg)
        else:
            with smtplib.SMTP(self.cfg.smtp_host, self.cfg.smtp_poort, timeout=20) as s:
                s.starttls(context=ctx)
                self._login_en_stuur(s, msg)

    def _login_en_stuur(self, s, msg):
        if self.cfg.smtp_gebruiker:
            s.login(self.cfg.smtp_gebruiker, self.cfg.smtp_wachtwoord)
        s.send_message(msg)
