#!/usr/bin/env python3
"""Zet een ander kattenvoer in prijzen/instellingen.json.

Wordt aangeroepen door de GitHub Action 'kattenvoer-voer.yml' als de eigenaar van de repo
via het dashboard een issue "Kattenvoer kiezen: ..." aanmaakt. De issuetekst staat in BODY.
"""
import json, os, pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent.parent
body = os.environ.get("BODY", "")

def veld(naam):
    m = re.search(rf"^\s*{naam}\s*:\s*(.+?)\s*$", body, re.IGNORECASE | re.MULTILINE)
    if not m:
        return ""
    tekst = re.sub(r"[\x00-\x1f<>`]", "", m.group(1)).strip()
    return tekst[:80]

product, zak = veld("Voer"), veld("Zak")
if len(product) < 3 or len(zak) < 2:
    sys.exit("Geen geldig 'Voer:' en 'Zak:' gevonden in het bericht.")

p = root / "prijzen" / "instellingen.json"
inst = json.loads(p.read_text(encoding="utf-8"))
inst["product"] = product
inst["zak"] = zak
inst["ook_goed"] = ["12 kg (10 + 2 kg gratis)"] if re.fullmatch(r"10\s*kg", zak, re.IGNORECASE) else []
p.write_text(json.dumps(inst, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

# Oude prijzen horen bij het vorige voer: leegmaken tot de volgende controle.
pr = root / "prijzen" / "prijzen.json"
pr.write_text(json.dumps({
    "bijgewerkt": "", "product": product, "zak": zak, "beste": None, "winkels": [],
    "gecontroleerd": [], "aanbiedingen": [], "melding_id": "", "melding_titel": "", "melding_tekst": "",
}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f:
    f.write(f"product={product}\nzak={zak}\n")
print(f"Nieuw voer: {product}, {zak}")
