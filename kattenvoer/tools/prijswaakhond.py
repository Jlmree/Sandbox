#!/usr/bin/env python3
"""Dagelijkse prijscontrole voor kattenvoer, zonder AI en zonder extra pakketten.

Leest prijzen/links.json (vaste lijst productpagina's), haalt elke pagina één keer op en schrijft
de uitkomst in dezelfde opbouw als prijzen.json (zie prijzen/README.md).

    python3 kattenvoer/tools/prijswaakhond.py --uit kattenvoer/prijzen/proef.json

Spelregels: robots.txt wordt gevolgd en een winkel die weigert (403) slaan we over. Is een winkel
een keer niet te lezen, dan blijft de laatst bekende prijs maximaal BEWAAR dagen staan, met datum.
"""
import argparse, datetime, gzip, html, json, pathlib, re, statistics, sys, time
import urllib.error, urllib.parse, urllib.request, urllib.robotparser, zoneinfo

UA = "KattenvoerPrijswaakhond/1.0 (+https://github.com/Jlmree/Sandbox)"
MAP = pathlib.Path(__file__).resolve().parent.parent / "prijzen"
BEWAAR = 8
PRIJS = r"\d{1,3}(?:\.\d{3})*,\d{2}|\d+\.\d{2}"


def haal(url):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA, "Accept": "text/html,*/*;q=0.8", "Accept-Language": "nl-NL,nl", "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=15) as f:
        b = f.read()
        if f.headers.get("Content-Encoding") == "gzip":
            b = gzip.decompress(b)
    return b.decode("utf-8", "replace")


_robots = {}
def mag(url):
    p = urllib.parse.urlsplit(url)
    if p.netloc not in _robots:
        rp = urllib.robotparser.RobotFileParser()
        try:
            rp.parse(haal(f"{p.scheme}://{p.netloc}/robots.txt").splitlines())
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                raise
            rp.parse([])  # geen robots.txt: geen beperkingen
        _robots[p.netloc] = rp
    return _robots[p.netloc].can_fetch(UA, url)


def getal(t):
    t = str(t).strip()
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    try:
        return round(float(t), 2)
    except ValueError:
        return None


def aanbod(o, naam=""):
    """Alle offers uit JSON-LD, met de naam van het product waar ze bij horen."""
    if isinstance(o, list):
        for x in o:
            yield from aanbod(x, naam)
    elif isinstance(o, dict):
        if isinstance(o.get("name"), str):
            naam = o["name"]
        if o.get("price") not in (None, "") and "UnitPrice" not in str(o.get("@type")):
            yield naam, o
        for k, v in o.items():
            yield from aanbod(v, naam)


def tekst(h):
    h = re.sub(r"<(script|style)\b.*?</\1>", " ", h, flags=re.S | re.I)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h)))


def lees(h, link):
    """Geeft {prijs, normaal, voorraad, geldig_tot, afhalen}; ValueError als de prijs niet zeker is."""
    titel = html.unescape("".join(re.findall(r"<title[^>]*>(.*?)</title>", h, re.S)[:1]))
    if link["herken"].lower() not in titel.lower():
        raise ValueError(f"ander product? titel: {titel.strip()[:60]!r}")
    kies, prijs, van, voorraad, tot = link.get("kies"), None, None, None, ""
    if link.get("regex"):
        m = re.search(link["regex"], h, re.S)
        prijs = getal(m.group(1)) if m else None
    else:
        lijst = []
        for blok in re.findall(r"<script[^>]*ld\+json[^>]*>(.*?)</script>", h, re.S | re.I):
            try:
                lijst += aanbod(json.loads(blok, strict=False))
            except ValueError:
                pass
        if kies:
            lijst = [x for x in lijst if kies in x[0] + json.dumps(x[1], ensure_ascii=False)]
        prijzen = {getal(o["price"]) for _, o in lijst}
        if len(prijzen) > 1:
            raise ValueError(f"meerdere prijzen: {sorted(prijzen)}")
        if lijst:
            o = lijst[0][1]
            prijs = getal(o["price"])
            voorraad = {"instock": True, "outofstock": False, "soldout": False}.get(
                str(o.get("availability", "")).rsplit("/", 1)[-1].lower())
            if re.fullmatch(r"\d{4}-\d\d-\d\d", str(o.get("priceValidUntil", ""))):
                tot = o["priceValidUntil"]
            if kies:  # de adviesprijs of losse prijs die sommige winkels meesturen
                spec = o.get("priceSpecification")
                for x in spec if isinstance(spec, list) else []:
                    if str(x.get("priceType", "")).endswith("ListPrice") and getal(x["price"]) > prijs:
                        van = getal(x["price"])
    if not prijs:
        raise ValueError("geen prijs gevonden")

    # Doorgestreepte prijs telt alleen als direct daarna precies onze prijs staat.
    normaal = van
    if not kies:
        for m in re.finditer(r'<del\b|class="[^"]*(?:line-through|old[-_]price|strike)[^"]*"', h):
            p = [getal(x) for x in re.findall(PRIJS, re.sub(r"\s*,\s*", ",", tekst("<i " + h[m.start():m.start() + 1200])))[:2]]
            if len(p) == 2 and p[1] == prijs and p[0] > prijs:
                normaal = p[0]
                break
    # De winkels van dit platform melden 'inStock' in de data, ook als het label iets anders zegt.
    m = re.search(r'class="label-stock[^"]*"[^>]*>(.*?)</div>', h, re.S)
    if m:
        voorraad = "niet op voorraad" not in tekst(m.group(1)).lower()
    m = re.search(r"Actie geldig t/m\s*:?\s*(\d\d)-(\d\d)-(\d{4})", h)
    tot = "-".join(reversed(m.groups())) if m else tot
    return dict(prijs=prijs, normaal=normaal, voorraad=voorraad, geldig_tot=tot if normaal else "",
                afhalen="Alleen af te halen in onze winkel" in h)


def euro(x):
    return f"€ {x:.2f}".replace(".", ",")


def regel(a):
    t = f"{a['winkel']}: {euro(a['prijs'])}"
    if a["normaal"]:
        t += f" (normaal {euro(a['normaal'])})"
    t += f" – {a['actie']}"
    if a["geldig_tot"]:
        _, m, d = a["geldig_tot"].split("-")
        t += f", t/m {d}-{m}"
    return t


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--uit", default=str(MAP / "prijzen.json"))
    uit = pathlib.Path(ap.parse_args().uit)
    laad = lambda p: json.loads(p.read_text(encoding="utf-8"))
    inst, links = laad(MAP / "instellingen.json"), laad(MAP / "links.json")
    if (inst["product"], inst["zak"]) != (links["product"], links["zak"]):
        sys.exit(f"links.json hoort bij {links['product']} ({links['zak']}), maar gekozen is "
                 f"{inst['product']} ({inst['zak']}). Eerst nieuwe links nodig; er is niets gewijzigd.")
    vorige = laad(uit if uit.exists() else MAP / "prijzen.json")
    if (vorige["product"], vorige["zak"]) != (inst["product"], inst["zak"]):
        vorige.update(winkels=[], aanbiedingen=[], melding_id="", melding_titel="", melding_tekst="")
    nu = datetime.datetime.now(zoneinfo.ZoneInfo("Europe/Amsterdam"))
    vandaag = nu.date()

    gelezen, bekeken = [], set(vorige.get("gecontroleerd", []))
    rij = [(l, 1) for l in links["links"]]
    while rij:
        l, poging = rij.pop(0)
        bekeken.add(l["winkel"])
        time.sleep(3)  # veel winkels delen dezelfde servers: rustig aan
        try:
            if not mag(l["url"]):
                raise ValueError("robots.txt staat het niet toe")
            r = lees(haal(l["url"]), l)
        except Exception as e:
            traag = isinstance(e, OSError) and not isinstance(e, urllib.error.HTTPError)
            if traag and poging == 1:
                rij.append((l, 2))  # geen antwoord: aan het eind nog één keer
            else:
                print(f"OVERGESLAGEN {l['winkel']} ({l['kg']} kg): {e}")
            continue
        delen = []
        if l["kg"] == 12:
            delen.append("12 kg (10 + 2 kg gratis)")
        elif r["normaal"]:
            delen.append(f"{round(100 * (1 - r['prijs'] / r['normaal']))}% korting")
        actie = ", ".join(delen)
        noot = [n for n, x in (("niet op voorraad", r["voorraad"] is False), ("alleen afhalen in de winkel", r["afhalen"])) if x]
        actie = (actie + (f" ({', '.join(noot)})" if noot else "")).strip()
        gelezen.append(dict(winkel=l["winkel"], prijs=r["prijs"], normaal=r["normaal"], per_kg=round(r["prijs"] / l["kg"] + 1e-9, 2),
                            actie=actie, url=l["url"], gezien=vandaag.isoformat(),
                            _deal=bool(delen), _tot=r["geldig_tot"], _op=r["voorraad"] is False))
        print(f"OK {l['winkel']} ({l['kg']} kg): {r}")

    if len(gelezen) < 8:
        sys.exit(f"Maar {len(gelezen)} winkels gelezen: waarschijnlijk een storing. Er is niets gewijzigd.")
    # Een prijs die ver buiten de rest valt is vrijwel zeker verkeerd gelezen.
    mid = statistics.median(w["per_kg"] for w in gelezen)
    for w in [w for w in gelezen if not 0.5 * mid < w["per_kg"] < 2 * mid]:
        print("GENEGEERD, onwaarschijnlijke prijs:", w["winkel"], w["prijs"])
        gelezen.remove(w)

    # Per winkel de goedkoopste zak; uitverkocht alleen als er niets anders is.
    winkels = {}
    for w in sorted(gelezen, key=lambda w: (w["_op"], w["per_kg"])):
        winkels.setdefault(w["winkel"], w)

    # Niet gelezen vandaag: laatst bekende prijs nog even bewaren.
    oud_aanb = {a["winkel"]: a for a in vorige["aanbiedingen"]}
    for w in vorige["winkels"]:
        if w["winkel"] in winkels:
            continue
        gezien = w.get("gezien") or vorige["bijgewerkt"][:10]
        a = oud_aanb.get(w["winkel"])
        tot = a["geldig_tot"] if a else ""
        if (vandaag - datetime.date.fromisoformat(gezien)).days > BEWAAR or (tot and tot < vandaag.isoformat()):
            continue
        basis = re.sub(r"(?:^| · )prijs van \d\d-\d\d$", "", w["actie"])
        if gezien != vandaag.isoformat():
            basis = (basis + " · " if basis else "") + f"prijs van {gezien[8:]}-{gezien[5:7]}"
        winkels[w["winkel"]] = {**w, "actie": basis, "gezien": gezien, "_deal": bool(a), "_tot": tot,
                                "_op": "niet op voorraad" in w["actie"]}

    lijst = sorted(winkels.values(), key=lambda w: (w["per_kg"], w["_op"], w["prijs"], w["winkel"]))
    schoon = [{k: v for k, v in w.items() if k[0] != "_"} for w in lijst]
    bekend = {a["id"]: a for a in vorige["aanbiedingen"]}
    aanb = []
    for w in lijst:
        if w["_deal"]:
            i = f"{w['winkel']}-{w['prijs']:.2f}"
            aanb.append(dict(id=i, winkel=w["winkel"], prijs=w["prijs"], normaal=w["normaal"], actie=w["actie"], geldig_tot=w["_tot"],
                             url=w["url"], gevonden=bekend[i]["gevonden"] if i in bekend else vandaag.isoformat(), per_kg=w["per_kg"],
                             gemeld=i in bekend and bekend[i].get("gemeld", True), _op=w["_op"], _kg=w["per_kg"]))
    # Alleen melden als het echt goedkoper is: per kg onder de laagste gewone prijs die op voorraad is.
    gewoon = min((w["per_kg"] for w in lijst if not w["_deal"] and not w["_op"]), default=0)
    nieuw = sorted((a for a in aanb if not a["gemeld"] and not a["_op"] and a["_kg"] < gewoon), key=lambda a: a["_kg"])
    for a in nieuw:
        a["gemeld"] = True
    if nieuw:
        meld = (vandaag.isoformat() + "-" + "+".join(a["id"] for a in nieuw),
                f"{nieuw[0]['winkel']}: kattenvoer in de aanbieding" if len(nieuw) == 1 else "Kattenvoer in de aanbieding",
                "\n".join(map(regel, nieuw[:3])) + (f"\n+ {len(nieuw) - 3} andere aanbiedingen" if len(nieuw) > 3 else ""))
    else:
        meld = tuple(vorige[k] for k in ("melding_id", "melding_titel", "melding_tekst"))
    top = next((w for w in schoon if "niet op voorraad" not in w["actie"]), None)
    uit.write_text(json.dumps({
        "bijgewerkt": nu.isoformat(timespec="seconds"), "product": inst["product"], "zak": inst["zak"],
        "beste": top and {k: top[k] for k in ("winkel", "prijs", "per_kg", "url", "actie")},
        "winkels": schoon, "gecontroleerd": sorted(bekeken | {w["winkel"] for w in schoon}),
        "aanbiedingen": [{k: v for k, v in a.items() if k[0] != "_"} for a in aanb],
        "melding_id": meld[0], "melding_titel": meld[1], "melding_tekst": meld[2]}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\n{len(gelezen)} prijzen gelezen, {len(schoon)} winkels in de lijst, {len(aanb)} aanbiedingen, {len(nieuw)} nieuw.")
    if top:
        print(f"Beste: {top['winkel']} {euro(top['prijs'])} ({euro(top['per_kg'])}/kg) {top['actie']}")


if __name__ == "__main__":
    main()
