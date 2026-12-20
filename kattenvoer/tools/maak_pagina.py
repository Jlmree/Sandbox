#!/usr/bin/env python3
"""Zet dashboard/index.html om naar kattenvoer/page.h, zodat de ESP32 hem kan tonen.

Dezelfde pagina draait op GitHub Pages als demo (met demo.json uit de simulatie).
"""
import pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent.parent
html = (root / "dashboard" / "index.html").read_text(encoding="utf-8")
if ")HTML\"" in html:
    sys.exit("De pagina bevat de afsluiter )HTML\" — pas de pagina aan.")
# Overbodige inspringing weghalen scheelt geheugen op de ESP32.
html = "\n".join(line.strip() for line in html.splitlines() if line.strip())
out = ("#pragma once\n// Automatisch gemaakt door tools/maak_pagina.py uit dashboard/index.html. Niet met de hand aanpassen.\n"
       "static const char PAGE[] PROGMEM = R\"HTML(" + html + ")HTML\";\n")
(root / "kattenvoer" / "page.h").write_text(out, encoding="utf-8")
print(f"page.h: {len(html.encode()):,} bytes")
