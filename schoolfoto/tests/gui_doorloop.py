"""Doorloopt het echte venster zoals een gebruiker: alle tabbladen en knoppen, met screenshots.

Gebruik:  python tests/gui_doorloop.py <werkmap> [<screenshotmap>]
Dialogen (bestand kiezen, meldingen) worden automatisch beantwoord.
"""
import sys
import time
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import openpyxl
import tkinter as tk
from PIL import ImageGrab

import kern
import schoolfoto
from helpers import maak_foto

werk = Path(sys.argv[1] if len(sys.argv) > 1 else "gui_test_werk").resolve()
shots = Path(sys.argv[2] if len(sys.argv) > 2 else werk / "screenshots").resolve()
werk.mkdir(parents=True, exist_ok=True)
shots.mkdir(parents=True, exist_ok=True)

# ---- testmateriaal
wb = openpyxl.Workbook()
ws = wb.active
ws.append(["Leerlingnummer", "Voornaam", "Tussenvoegsel", "Achternaam", "Klas"])
kinderen = []
for i in range(60):
    klas = ["Groep 1/2A", "Groep 3", "Groep 8"][i % 3]
    v = ["Jan", "Şükrü", "Zoë", "Łucja", "Daan", "Mila"][i % 6]
    a = ["Jansen", "Yılmaz", "O'Brien", "Wójcik", "Vries", "Bakker"][i // 6 % 6]
    ws.append([2000 + i, v, "de" if i % 5 == 0 else None, a, klas])
wb.save(werk / "lijst.xlsx")

# ---- dialogen automatisch beantwoorden
antwoorden = {"bestand": [], "map": [], "opslaan": []}
meldingen = []
fd, mb = schoolfoto.filedialog, schoolfoto.messagebox
fd.askopenfilename = lambda **k: antwoorden["bestand"].pop(0)
fd.askdirectory = lambda **k: antwoorden["map"].pop(0)
fd.asksaveasfilename = lambda **k: antwoorden["opslaan"].pop(0)
for naam in ("showinfo", "showwarning", "showerror"):
    setattr(mb, naam, lambda titel, tekst, _n=naam, **k: meldingen.append((_n, tekst)))
mb.askyesno = lambda *a, **k: True
schoolfoto.open_in_verkenner = lambda pad: meldingen.append(("open", str(pad)))

root = tk.Tk()
root.geometry("1280x820+0+0")
app = schoolfoto.App(root)
fouten = []


def wacht(sec):
    eind = time.time() + sec
    while time.time() < eind:
        root.update()
        time.sleep(0.02)


def wacht_tot(cond, max_sec=600):
    eind = time.time() + max_sec
    while time.time() < eind:
        root.update()
        if cond():
            return True
        time.sleep(0.05)
    return False


def shot(naam):
    wacht(0.8)
    x, y = root.winfo_rootx(), root.winfo_rooty()
    w, h = root.winfo_width(), root.winfo_height()
    try:
        ImageGrab.grab(bbox=(x, y, x + w, y + h), all_screens=True).save(shots / f"{naam}.png")
    except Exception as ex:
        print("screenshot mislukt:", ex)


def stap(naam, fn):
    try:
        fn()
        print("OK  ", naam)
    except Exception:
        fouten.append(naam)
        print("FOUT", naam)
        traceback.print_exc()


def nieuw_project():
    antwoorden["map"].append(str(werk / "project"))
    app.nieuw_project()
    assert app.project and app.project.bestand.exists()
    shot("01_leeg_project")


def lijst_inlezen():
    antwoorden["bestand"].append(str(werk / "lijst.xlsx"))
    app.importeer()
    assert len(app.project.leerlingen) == 60, len(app.project.leerlingen)
    assert any("60 leerlingen" in t for _, t in meldingen)
    app.var_school.set("OBS De Testschool")
    shot("02_leerlingenlijst")


def kaartjes_maken():
    antwoorden["opslaan"].append(str(werk / "kaartjes.pdf"))
    app.kaartjes()
    assert (werk / "kaartjes.pdf").stat().st_size > 10000
    import shutil, subprocess
    if shutil.which("pdftoppm"):
        subprocess.run(["pdftoppm", "-r", "70", "-png", "-f", "1", "-l", "1", "-singlefile",
                        str(werk / "kaartjes.pdf"), str(shots / "00_naamkaartjes")])


def fotos_maken_en_inlezen():
    ll = app.project.leerlingen_gesorteerd()
    t, i = 1765000000, 0
    for n, l in enumerate(ll):
        if n == 7:
            continue                                      # afwezig
        if n != 20:                                       # kaartje 20 vergeten
            maak_foto(werk / f"fotos/IMG_{i:04d}.jpg", qr=kern.qr_tekst_leerling(l.id), tijd=t, b=1800, h=1200, seed=i)
            t += 5; i += 1
        for _ in range(3):
            maak_foto(werk / f"fotos/IMG_{i:04d}.jpg", tijd=t, b=1800, h=1200, seed=i)
            t += 5; i += 1
    app.tabs.select(1)
    antwoorden["map"].append(str(werk / "fotos"))
    app.scan()
    shot("03_inlezen_bezig")
    assert wacht_tot(lambda: not app.taak_bezig)
    assert "Klaar" in app.lbl_scan.cget("text"), app.lbl_scan.cget("text")
    shot("04_inlezen_klaar")


def controleren():
    app.tabs.select(2)
    wacht(0.5)
    p = app.project
    assert app.boom.exists("@verdacht"), "verdacht-knoop ontbreekt"
    kinderen_v = app.boom.get_children("@verdacht")
    vorige = p.leerlingen_gesorteerd()[19]
    assert f"v:{vorige.id}" in kinderen_v, kinderen_v
    print("     verdacht:", [app.boom.item(c, "text") for c in kinderen_v])
    app.boom.selection_set(f"v:{vorige.id}")
    wacht(1.5)
    shot("05_controleren_verdacht")
    # Vanaf-hier: de 4e foto van het verdachte kind is de eerste van het vergeten kind
    vergeten = p.leerlingen_gesorteerd()[20]
    fotos = app.raster.fotos
    assert len(fotos) == 6, len(fotos)
    app.raster.geselecteerd = {3}
    app.var_doel.set(next(k for k, v in app.doelen.items() if v == vergeten.id))
    app.wijs_toe_vanaf()
    assert len(p.fotos_van(vergeten.id)) == 3
    assert not app.boom.exists("@verdacht") or not any(
        c.endswith(vergeten.id) for c in app.boom.get_children("@verdacht"))


def toewijzen_en_favoriet():
    p = app.project
    app.boom.selection_set("@los")
    wacht(0.3)
    app.boom.selection_set(p.leerlingen_gesorteerd()[0].id)
    wacht(1)
    app.raster.geselecteerd = {0, 1}
    app.favoriet()
    assert sum(f.favoriet for f in p.fotos) == 2
    app.raster.geselecteerd = {2}
    app._wijs(kern.WEG)
    assert len(p.fotos_van(kern.WEG)) == 1
    app.raster.geselecteerd = {0}
    app.herstel_auto()
    shot("06_kind_met_favorieten")


def zoeken():
    app.zoek.set("łucja")
    wacht(0.5)
    zichtbaar = [app.boom.item(c, "text") for k in app.boom.get_children() for c in app.boom.get_children(k)]
    assert any("Łucja" in z for z in zichtbaar)
    shot("07_zoeken")
    app.zoek.set("")


def alles_bekijken_en_scrollen():
    app.boom.selection_set("@alles")
    wacht(2)
    t0 = time.time()
    for _ in range(20):
        app.raster._scroll("scroll", 5, "units")
        root.update()
    duur = time.time() - t0
    print(f"     20x scrollen door {len(app.raster.fotos)} foto's: {duur:.2f} s")
    assert duur < 5
    wacht(2)
    shot("08_alle_fotos")


def groot_bekijken():
    app.boom.selection_set(app.project.leerlingen_gesorteerd()[1].id)
    wacht(0.5)
    v = schoolfoto.Voorbeeld(app, app.raster.fotos, 0)
    v.geometry("900x650+50+50")
    wacht(1)
    v.ga(1)
    wacht(0.5)
    v.destroy()


def exporteren():
    app.tabs.select(3)
    antwoorden["map"].append(str(werk / "export"))
    app.exporteer()
    assert wacht_tot(lambda: not app.taak_bezig)
    tekst = app.lbl_export.cget("text")
    assert "Klaar" in tekst, tekst
    assert (werk / "export/overzicht_fotos.csv").exists()
    shot("09_export_klaar")
    # export in de fotomap moet geweigerd worden met een nette melding
    meldingen.clear()
    antwoorden["map"].append(str(werk / "fotos" / "export"))
    app.exporteer()
    wacht_tot(lambda: not app.taak_bezig)
    assert any(n == "showerror" and "buiten" in t for n, t in meldingen), meldingen


def ouderportaal():
    from test_koppeling import NepPortaal
    neppe = NepPortaal()
    schoolfoto.koppeling.PortaalClient = lambda url, sleutel: neppe
    app.tabs.select(4)
    wacht(0.3)
    app.var_purl.set("https://fotos.example.nl")
    app.var_psleutel.set("sfp_test")
    meldingen.clear()
    app.portaal_testen()
    assert any("Testportaal" in t for _, t in meldingen), meldingen
    app.portaal_uploaden()
    assert wacht_tot(lambda: not app.taak_bezig)
    tekst = app.lbl_portaal.cget("text")
    assert "Klaar" in tekst and neppe.fotos, tekst
    assert all("achternaam" not in k for k in neppe.fotodag["kinderen"])
    shot("11_ouderportaal")
    antwoorden["opslaan"].append(str(werk / "inlogkaartjes.pdf"))
    app.portaal_kaartjes()
    assert (werk / "inlogkaartjes.pdf").read_bytes().startswith(b"%PDF")
    antwoorden["map"].append(str(werk / "bestellingen"))
    app.portaal_bestellingen()
    assert wacht_tot(lambda: not app.taak_bezig)
    assert "Geen nieuwe" in app.lbl_portaal.cget("text")
    # Foute invoer geeft een nette melding
    meldingen.clear()
    app.var_psluit.set("31-01-2027")
    app.portaal_uploaden()
    assert any("JJJJ-MM-DD" in t for _, t in meldingen), meldingen
    app._portaal_laden()


def heropenen():
    app.afsluiten_zonder_venster = True
    app.opslaan()
    antwoorden["map"].append(str(werk / "project"))
    app.open_project()
    assert len(app.project.fotos) > 200
    app.tabs.select(0)
    shot("10_heropend")


for naam, fn in [("nieuw project", nieuw_project), ("lijst inlezen", lijst_inlezen),
                 ("kaartjes maken", kaartjes_maken), ("foto's inlezen", fotos_maken_en_inlezen),
                 ("controleren + vanaf hier", controleren), ("toewijzen/favoriet/mislukt", toewijzen_en_favoriet),
                 ("zoeken", zoeken), ("alle foto's + scrollen", alles_bekijken_en_scrollen),
                 ("groot bekijken", groot_bekijken), ("exporteren", exporteren), ("ouderportaal", ouderportaal),
                 ("heropenen", heropenen)]:
    stap(naam, fn)

root.destroy()
print("Meldingen:", [m for m in meldingen if m[0] != "open"])
if fouten:
    print("GUI-TEST MISLUKT:", fouten)
    sys.exit(1)
print("GUI-TEST OK")
