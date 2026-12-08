"""De website voor ouders."""
from __future__ import annotations

import logging
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import logica as lg
from .api import maak_api
from .beveiliging import gelijk, opmaak_code
from .config import Config
from .db import maak_schema, nu, tijd, verbind
from .mail import Mailer
from .mollie import Mollie, NepMollie
from .opslag import Opslag

HIER = Path(__file__).parent
COOKIE = "sessie"
log = logging.getLogger("portaal")

MELDINGEN = {
    "gekoppeld": "Het kind is toegevoegd aan je account.",
    "al_gekoppeld": "Dit kind staat al in je account.",
    "vol": "Bij dit kind zijn al twee e-mailadressen gekoppeld. Neem contact op als dat niet klopt.",
    "code_onbekend": "Deze code kennen we niet. Controleer de code op het kaartje.",
    "te_veel": "Te veel pogingen. Probeer het over een kwartier opnieuw.",
    "toegevoegd": "Toegevoegd aan je mandje.",
    "verwijderd": "Verwijderd uit je mandje.",
    "uitgelogd": "Je bent uitgelogd.",
    "account_weg": "Je account is verwijderd.",
    "link_ongeldig": "Deze inloglink is verlopen of al gebruikt. Vraag een nieuwe aan.",
    "geen_toegang": "Dat kan niet.",
    "leeg": "Je mandje is leeg.",
    "gesloten": "Bestellen voor deze fotodag is gesloten.",
    "akkoord": "Vink eerst aan dat je akkoord gaat met de voorwaarden.",
}


def datum_nl(iso: str | None) -> str:
    """'2026-12-20' -> '20-12-2026'."""
    s = str(iso or "")[:10]
    return f"{s[8:10]}-{s[5:7]}-{s[0:4]}" if len(s) == 10 else s


def maak_app(cfg: Config | None = None, mollie=None, mailer: Mailer | None = None) -> FastAPI:
    cfg = cfg or Config.uit_omgeving()
    cfg.data.mkdir(parents=True, exist_ok=True)
    db_pad = cfg.data / "portaal.db"
    with verbind(db_pad) as c:
        maak_schema(c)
    opslag = Opslag(cfg.data / "bestanden", cfg.bestandssleutel)
    mailer = mailer or Mailer(cfg)
    if mollie is None:
        if cfg.mollie_api_key:
            mollie = Mollie(cfg.mollie_api_key)
        elif cfg.ontwikkeling:
            mollie = NepMollie(cfg.url)
        else:
            raise RuntimeError("MOLLIE_API_KEY ontbreekt.")

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, max_body_size=70 * 1024 * 1024)
    app.state.cfg, app.state.opslag, app.state.mailer, app.state.mollie = cfg, opslag, mailer, mollie
    sjablonen = Jinja2Templates(directory=str(HIER / "templates"))
    sjablonen.env.globals.update(cfg=cfg, euro=lg.euro, opmaak_code=opmaak_code)
    sjablonen.env.filters["datum"] = datum_nl
    app.mount("/static", StaticFiles(directory=str(HIER / "static")), name="static")
    eigen_origin = "{0.scheme}://{0.netloc}".format(urlsplit(cfg.url))

    def db():
        con = verbind(db_pad)
        try:
            yield con
        finally:
            con.close()

    def ip_van(request: Request) -> str:
        if cfg.proxy_headers:
            xff = request.headers.get("x-forwarded-for", "")
            if xff:
                return xff.split(",")[-1].strip()       # het adres dat onze eigen proxy toevoegde
        return request.client.host if request.client else "?"

    @app.middleware("http")
    async def beveiligingsheaders(request: Request, call_next):
        # Formulieren van een andere website worden geweigerd (naast het csrf-veld).
        if request.method == "POST" and not request.url.path.startswith(("/api/", "/mollie/")):
            origin = request.headers.get("origin")
            if origin and origin != eigen_origin and origin != "null":
                return PlainTextResponse("Verzoek geweigerd", status_code=403)
        antwoord = await call_next(request)
        h = antwoord.headers
        h["Content-Security-Policy"] = ("default-src 'self'; img-src 'self'; style-src 'self'; script-src 'none'; "
                                        "form-action 'self' https://www.mollie.com https://*.mollie.com; "
                                        "frame-ancestors 'none'; base-uri 'none'")
        h["X-Content-Type-Options"] = "nosniff"
        h["Referrer-Policy"] = "no-referrer"
        h["X-Frame-Options"] = "DENY"
        h["X-Robots-Tag"] = "noindex, nofollow"
        h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if cfg.url.startswith("https://"):
            h["Strict-Transport-Security"] = "max-age=31536000"
        if "cache-control" not in h:
            h["Cache-Control"] = "no-store"
        return antwoord

    def pagina(request: Request, naam: str, status: int = 200, **ctx):
        m = request.query_params.get("m")
        ctx.setdefault("melding", MELDINGEN.get(m or ""))
        return sjablonen.TemplateResponse(request, naam, ctx, status_code=status)

    def ingelogd(request: Request, con=Depends(db)):
        s = lg.sessie(con, request.cookies.get(COOKIE))
        if not s:
            raise HTTPException(status_code=303, headers={"Location": "/"})
        return s

    def controleer_csrf(s, csrf: str):
        if not gelijk(s["csrf"], csrf or ""):
            raise HTTPException(status_code=403, detail="Verlopen formulier. Ga terug en probeer het opnieuw.")

    def naar(pad: str, m: str | None = None):
        return RedirectResponse(pad + (f"?m={m}" if m else ""), status_code=303)

    # ---- algemeen ----
    @app.get("/robots.txt", response_class=PlainTextResponse)
    def robots():
        return "User-agent: *\nDisallow: /\n"

    @app.get("/gezond", response_class=PlainTextResponse)
    def gezond():
        return "ok"

    @app.get("/privacy", response_class=HTMLResponse)
    def privacy(request: Request):
        return pagina(request, "privacy.html")

    @app.get("/voorwaarden", response_class=HTMLResponse)
    def voorwaarden(request: Request):
        return pagina(request, "voorwaarden.html")

    # ---- inloggen ----
    @app.get("/", response_class=HTMLResponse)
    def start(request: Request, con=Depends(db)):
        if lg.sessie(con, request.cookies.get(COOKIE)):
            return naar("/fotos")
        return pagina(request, "start.html", code="")

    @app.get("/c/{code}", response_class=HTMLResponse)
    def start_met_code(request: Request, code: str):
        # Vanaf de QR-code op het kaartje: de code staat al ingevuld, het e-mailadres nog niet.
        return pagina(request, "start.html", code=opmaak_code(code)[:20])

    @app.post("/inloggen", response_class=HTMLResponse)
    def inloggen(request: Request, code: str = Form(""), email: str = Form(""), con=Depends(db)):
        status = lg.start_login_met_code(con, cfg, mailer, code, email, ip_van(request))
        if status == "ok":
            return naar("/inloggen/verstuurd")
        fout = {"email_ongeldig": "Vul een geldig e-mailadres in."}.get(status, MELDINGEN.get(status))
        return pagina(request, "start.html", status=400, code=code[:20], email=email[:254], fout=fout)

    @app.post("/inloggen/email", response_class=HTMLResponse)
    def inloggen_email(request: Request, email: str = Form(""), con=Depends(db)):
        status = lg.start_login_met_email(con, cfg, mailer, email, ip_van(request))
        if status == "ok":
            return naar("/inloggen/verstuurd")
        fout = {"email_ongeldig": "Vul een geldig e-mailadres in."}.get(status, MELDINGEN.get(status))
        return pagina(request, "start.html", status=400, code="", email2=email[:254], fout2=fout)

    @app.get("/inloggen/verstuurd", response_class=HTMLResponse)
    def verstuurd(request: Request):
        return pagina(request, "verstuurd.html")

    @app.get("/inloggen/bevestig", response_class=HTMLResponse)
    def bevestig_pagina(request: Request, t: str = ""):
        # Eerst een knop: virusscanners van mailprogramma's openen links soms automatisch.
        return pagina(request, "bevestig.html", t=t[:100])

    @app.post("/inloggen/bevestig")
    def bevestig(request: Request, t: str = Form(""), con=Depends(db)):
        uit = lg.bevestig_login(con, cfg, mailer, t)
        if not uit:
            return naar("/", "link_ongeldig")
        sessie_token, status = uit
        antwoord = naar("/fotos", {"vol": "vol"}.get(status))
        antwoord.set_cookie(COOKIE, sessie_token, max_age=cfg.sessie_uren * 3600, httponly=True,
                            secure=cfg.veilige_cookie, samesite="lax", path="/")
        return antwoord

    @app.post("/uitloggen")
    def uitloggen(request: Request, csrf: str = Form(""), s=Depends(ingelogd), con=Depends(db)):
        controleer_csrf(s, csrf)
        lg.uitloggen(con, request.cookies.get(COOKIE))
        antwoord = naar("/", "uitgelogd")
        antwoord.delete_cookie(COOKIE, path="/")
        return antwoord

    # ---- foto's ----
    @app.get("/fotos", response_class=HTMLResponse)
    def fotos(request: Request, s=Depends(ingelogd), con=Depends(db)):
        kinderen = [(k, lg.fotos_van_kind(con, k),
                     lg.producten(con, k["fotodag_id"]) if lg.fotodag_open(con, k["fotodag_id"]) else [])
                    for k in lg.kinderen_van(con, s["ouder_id"])]
        aantal = con.execute("SELECT COALESCE(SUM(aantal), 0) FROM mandje WHERE ouder_id = ?",
                             (s["ouder_id"],)).fetchone()[0]
        return pagina(request, "fotos.html", s=s, kinderen=kinderen, in_mandje=aantal,
                      vandaag=date.today().isoformat())

    @app.post("/kind-toevoegen")
    def kind_toevoegen(request: Request, code: str = Form(""), csrf: str = Form(""),
                       s=Depends(ingelogd), con=Depends(db)):
        controleer_csrf(s, csrf)
        status = lg.koppel_met_code(con, cfg, mailer, s["ouder_id"], code, ip_van(request))
        return naar("/fotos", {"ok": "gekoppeld"}.get(status, status))

    @app.get("/foto/{foto_id}")
    def foto(foto_id: str, s=Depends(ingelogd), con=Depends(db)):
        if not lg.mag_foto_zien(con, s["ouder_id"], foto_id):
            raise HTTPException(404)
        rij = con.execute("SELECT bestand FROM foto WHERE id = ?", (foto_id,)).fetchone()
        try:
            data = opslag.lees(rij["bestand"])
        except FileNotFoundError:
            raise HTTPException(404)
        return Response(data, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=600"})

    # ---- mandje en bestellen ----
    @app.post("/mandje/toevoegen")
    def mandje_toevoegen(foto_id: str = Form(...), product: str = Form(...), aantal: int = Form(1),
                         csrf: str = Form(""), s=Depends(ingelogd), con=Depends(db)):
        controleer_csrf(s, csrf)
        status = lg.mandje_toevoegen(con, s["ouder_id"], foto_id, product, aantal)
        return naar("/fotos", {"ok": "toegevoegd", "gesloten": "gesloten"}.get(status, "geen_toegang"))

    @app.post("/mandje/verwijderen")
    def mandje_verwijderen(foto_id: str = Form(...), product: str = Form(...), csrf: str = Form(""),
                           s=Depends(ingelogd), con=Depends(db)):
        controleer_csrf(s, csrf)
        lg.mandje_verwijderen(con, s["ouder_id"], foto_id, product)
        return naar("/mandje", "verwijderd")

    @app.get("/mandje", response_class=HTMLResponse)
    def mandje(request: Request, s=Depends(ingelogd), con=Depends(db)):
        return pagina(request, "mandje.html", s=s, mandjes=[(m, lg.fotodag_open(con, m.fotodag_id))
                                                             for m in lg.mandjes(con, s["ouder_id"])])

    @app.post("/afrekenen")
    def afrekenen(fotodag_id: str = Form(...), csrf: str = Form(""), akkoord: str = Form(""),
                  s=Depends(ingelogd), con=Depends(db)):
        controleer_csrf(s, csrf)
        if akkoord != "ja":
            return naar("/mandje", "akkoord")
        if not lg.fotodag_open(con, fotodag_id):
            return naar("/mandje", "gesloten")
        uit = lg.maak_bestelling(con, cfg, mollie, s["ouder_id"], fotodag_id)
        if not uit:
            return naar("/mandje", "leeg")
        return RedirectResponse(uit[1], status_code=303)

    @app.get("/bestellingen", response_class=HTMLResponse)
    def bestellingen(request: Request, s=Depends(ingelogd), con=Depends(db)):
        rijen = con.execute("SELECT * FROM bestelling WHERE ouder_id = ? AND status != 'open' "
                            "ORDER BY aangemaakt DESC", (s["ouder_id"],)).fetchall()
        return pagina(request, "bestellingen.html", s=s, bestellingen=rijen)

    @app.get("/bestelling/{nummer}", response_class=HTMLResponse)
    def bestelling(request: Request, nummer: str, s=Depends(ingelogd), con=Depends(db)):
        best = con.execute("SELECT * FROM bestelling WHERE nummer = ? AND ouder_id = ?",
                           (nummer, s["ouder_id"])).fetchone()
        if not best:
            raise HTTPException(404)
        if best["status"] == "open" and best["mollie_id"]:
            try:
                lg.verwerk_betaling(con, cfg, mollie, mailer, best["mollie_id"])
            except Exception:
                log.exception("Status opvragen bij Mollie mislukt")
            best = con.execute("SELECT * FROM bestelling WHERE nummer = ?", (nummer,)).fetchone()
        regels = con.execute("SELECT * FROM bestelregel WHERE bestelling_nummer = ?", (nummer,)).fetchall()
        downloads = con.execute("SELECT * FROM download WHERE bestelling_nummer = ? AND verloopt > ? "
                                "ORDER BY bestandsnaam", (nummer, tijd())).fetchall()
        return pagina(request, "bestelling.html", s=s, b=best, regels=regels, downloads=downloads)

    @app.get("/download/{download_id}")
    def download(download_id: str, s=Depends(ingelogd), con=Depends(db)):
        d = con.execute("SELECT d.* FROM download d JOIN bestelling b ON b.nummer = d.bestelling_nummer "
                        "WHERE d.id = ? AND b.ouder_id = ? AND d.verloopt > ? AND b.status IN ('betaald', 'verwerkt')",
                        (download_id, s["ouder_id"], tijd())).fetchone()
        if not d:
            raise HTTPException(404)
        try:
            data = opslag.lees(d["bestand"])
        except FileNotFoundError:
            raise HTTPException(404)
        con.execute("INSERT INTO logboek (tijd, wie, wat) VALUES (?, ?, ?)",
                    (tijd(), f"ouder:{s['ouder_id']}", f"download {d['bestelling_nummer']}/{d['foto_extern']}"))
        return Response(data, media_type="image/jpeg", headers={
            "Content-Disposition": f'attachment; filename="{d["bestandsnaam"]}"',
            "Cache-Control": "private, no-store"})

    @app.post("/mollie/webhook")
    def webhook(id: str = Form(""), con=Depends(db)):
        try:
            lg.verwerk_betaling(con, cfg, mollie, mailer, id[:40])
        except Exception:
            log.exception("Webhook verwerken mislukt")
            return PlainTextResponse("fout", status_code=500)    # Mollie probeert het later opnieuw
        return PlainTextResponse("ok")

    if isinstance(mollie, NepMollie):
        @app.get("/testbetaling/{bid}", response_class=HTMLResponse)
        def testbetaling(request: Request, bid: str, con=Depends(db)):
            best = con.execute("SELECT * FROM bestelling WHERE mollie_id = ?", (bid,)).fetchone()
            if not best:
                raise HTTPException(404)
            return pagina(request, "testbetaling.html", b=best, bid=bid)

        @app.post("/testbetaling/{bid}")
        def testbetaling_klaar(bid: str, status: str = Form(...), con=Depends(db)):
            best = con.execute("SELECT * FROM bestelling WHERE mollie_id = ?", (bid,)).fetchone()
            if not best or status not in ("paid", "canceled"):
                raise HTTPException(404)
            mollie.zet_status(bid, status)
            lg.verwerk_betaling(con, cfg, mollie, mailer, bid)
            return naar(f"/bestelling/{best['nummer']}")

    # ---- account ----
    @app.get("/account", response_class=HTMLResponse)
    def account(request: Request, s=Depends(ingelogd), con=Depends(db)):
        return pagina(request, "account.html", s=s, kinderen=lg.kinderen_van(con, s["ouder_id"]))

    @app.post("/account/verwijderen")
    def account_verwijderen(request: Request, csrf: str = Form(""), bevestig: str = Form(""),
                            s=Depends(ingelogd), con=Depends(db)):
        controleer_csrf(s, csrf)
        if bevestig != "ja":
            return naar("/account")
        lg.verwijder_account(con, s["ouder_id"])
        antwoord = naar("/", "account_weg")
        antwoord.delete_cookie(COOKIE, path="/")
        return antwoord

    @app.exception_handler(StarletteHTTPException)
    async def fout(request: Request, ex: StarletteHTTPException):
        if ex.status_code in (301, 302, 303) and ex.headers:
            return RedirectResponse(ex.headers["Location"], status_code=303)
        tekst = {404: "Deze pagina bestaat niet (meer).", 403: ex.detail if isinstance(ex.detail, str) else "Geen toegang."}
        if request.url.path.startswith("/api/"):
            from fastapi.responses import JSONResponse
            return JSONResponse({"fout": ex.detail}, status_code=ex.status_code)
        return pagina(request, "fout.html", status=ex.status_code,
                      tekst=tekst.get(ex.status_code, "Er ging iets mis."))

    app.include_router(maak_api(cfg, db, opslag, mailer, ip_van))
    return app
