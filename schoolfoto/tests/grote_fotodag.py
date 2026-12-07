"""Simulatie van een complete fotodag: ~400 kinderen, ~2800 foto's, met echte fouten erin.

Gebruik:  python tests/grote_fotodag.py [werkmap] [--klein]

Nagebootst:
- 16 klassen, ~400 kinderen (lijst met dubbele namen en lastige tekens)
- per kind een kaartje + 3-8 foto's, per klas een groepsfoto
- 2 camera's (fotograaf + assistent), elk met eigen bestandsnummers
- 2% van de kaartjes onleesbaar (bewogen), 3% van de kinderen afwezig
- inhaalronde aan het eind van de dag voor een paar kinderen
- een paar foto's vóór het eerste kaartje (testfoto's)
"""
import random
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import openpyxl

import kern
from helpers import maak_foto

VOORNAMEN = ["Jan", "Emma", "Noah", "Sophie", "Liam", "Tess", "Daan", "Julia", "Sem", "Mila", "Şükrü", "Zoë",
             "Łucja", "Fatima-Zahra", "Mohammed", "Anouk", "Luuk", "Saar", "Finn", "Yara"]
ACHTERNAMEN = ["Jansen", "de Vries", "Bakker", "van Dijk", "Visser", "Smit", "Yılmaz", "O'Brien", "El Amrani",
               "Wójcik", "van den Berg", "Mulder", "de Boer", "Meijer", "Bos", "Vos"]


def maak(args):
    pad, qr, tijd, seed, blur = args
    maak_foto(pad, qr=qr, tijd=tijd, seed=seed, b=2400, h=1600, kaart_frac=0.22, blur=blur,
              draai=(seed % 21) - 10)


def main():
    werk = Path(sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else "fotodag_test")
    klein = "--klein" in sys.argv
    rnd = random.Random(42)
    werk.mkdir(parents=True, exist_ok=True)
    n_klassen = 4 if klein else 16

    # ---- leerlingenlijst
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["Leerlingnummer", "Roepnaam", "Achternaam", "Groep"])
    kinderen = []
    nr = 10000
    for k in range(n_klassen):
        klas = f"Groep {1 + k // 2}{'AB'[k % 2]}"
        for _ in range(rnd.randint(22, 28)):
            nr += 1
            v, a = rnd.choice(VOORNAMEN), rnd.choice(ACHTERNAMEN)
            heeft_nr = rnd.random() > 0.1           # 10% zonder leerlingnummer
            ws.append([nr if heeft_nr else None, v, a, klas])
            kinderen.append((klas, v, a))
    wb.save(werk / "leerlingen.xlsx")

    p = kern.Project(werk / "project")
    p.importeer_leerlingen(werk / "leerlingen.xlsx")
    ll = p.leerlingen_gesorteerd()
    print(f"{len(ll)} leerlingen in {len(p.klassen())} klassen")

    # ---- fotodag draaiboek
    taken, waarheid = [], {}
    t = 1765000000
    cams = {"A": 0, "B": 0}
    afwezig = set(rnd.sample([l.id for l in ll], k=max(1, len(ll) * 3 // 100)))
    onleesbaar = set(rnd.sample([l.id for l in ll if l.id not in afwezig], k=max(1, len(ll) * 2 // 100)))
    inhaal = rnd.sample(sorted(afwezig), k=len(afwezig) // 2)

    def foto(qr, doel, cam, blur=0.0):
        nonlocal t
        cams[cam] += 1
        naam = f"IMG_{cams[cam]:04d}.jpg" if cam == "A" else f"DSC{cams[cam]:05d}.JPG"
        pad = werk / ("kaart_A/DCIM/100CANON" if cam == "A" else "kaart_B/DCIM/101NIKON") / naam
        taken.append((pad, qr, t, len(taken), blur))
        waarheid[str(pad.resolve())] = doel
        t += rnd.randint(3, 9)

    for _ in range(3):
        foto(None, kern.GEEN, "A")                     # testfoto's
    for klas in p.klassen():
        cam = "A" if p.klassen().index(klas) % 2 == 0 else "B"
        foto(kern.qr_tekst_klas(klas), kern.KAARTJE, cam)
        for _ in range(2):
            foto(None, f"KLAS:{klas}", cam)
        for l in [l for l in ll if l.klas == klas]:
            if l.id in afwezig:
                continue
            blur = 14.0 if l.id in onleesbaar else 0.0
            foto(kern.qr_tekst_leerling(l.id), kern.KAARTJE, cam, blur)
            for _ in range(rnd.randint(3, 8)):
                foto(None, l.id, cam)
        t += 600
    for lid in inhaal:                                 # inhaalronde
        foto(kern.qr_tekst_leerling(lid), kern.KAARTJE, "A")
        for _ in range(4):
            foto(None, lid, "A")

    if not (werk / "kaart_A").exists():
        print(f"{len(taken)} foto's maken…")
        t0 = time.time()
        with ProcessPoolExecutor() as pool:
            list(pool.map(maak, taken, chunksize=16))
        print(f"  klaar in {time.time() - t0:.0f} s")

    # ---- inlezen (twee geheugenkaarten)
    t0 = time.time()
    r1 = p.scan_map(werk / "kaart_A")
    r2 = p.scan_map(werk / "kaart_B")
    duur = time.time() - t0
    n = r1["nieuw"] + r2["nieuw"]
    print(f"Inlezen: {n} foto's in {duur:.0f} s ({duur / n * 1000:.0f} ms per foto), "
          f"{r1['kaartjes'] + r2['kaartjes']} kaartjes gevonden")

    # ---- vergelijken met de werkelijkheid
    fout = [(f.naam, waarheid[f.pad], f.toegewezen) for f in p.fotos if waarheid[f.pad] != f.toegewezen]
    print(f"Onleesbare kaartjes (bewust): {len(onleesbaar)}; foto's die daardoor verkeerd staan: {len(fout)}")
    verdacht = {l.id for l in p.verdacht()}
    # bij een gemist kaartje komen de foto's bij het vorige kind: dat moet als verdacht opvallen
    gemist_bij = {w for (_, echt, w) in fout if echt in onleesbaar or echt == kern.KAARTJE}
    print(f"Verdacht gemarkeerd: {len(verdacht)}; daarvan echt fout: {len(verdacht & gemist_bij)} van {len(gemist_bij)}")
    zonder = {l.id for l in p.zonder_fotos()}
    verwacht_zonder = (afwezig - set(inhaal)) | onleesbaar
    print(f"Kinderen zonder foto: {len(zonder)} (verwacht {len(verwacht_zonder)}), "
          f"losse foto's: {len(p.los())}")
    assert zonder == verwacht_zonder, (zonder ^ verwacht_zonder)
    assert all(echt in onleesbaar or echt == kern.KAARTJE for (_, echt, _) in fout), fout[:5]
    assert gemist_bij <= verdacht or len(gemist_bij - verdacht) <= len(gemist_bij) // 3

    # ---- herstellen zoals de fotograaf zou doen: 'vanaf hier' bij elk verdacht kind
    for lid in onleesbaar:
        eerste = next(f for f in sorted(p.fotos, key=lambda f: (f.tijd, f.naam)) if waarheid[f.pad] == lid)
        p.wijs_toe_vanaf(eerste, lid)
        kaart = [f for f in p.fotos if waarheid[f.pad] == kern.KAARTJE and f.toegewezen == lid]
        p.wijs_toe(kaart, kern.WEG)
    rest = [f for f in p.fotos if waarheid[f.pad] not in (kern.KAARTJE,) and waarheid[f.pad] != f.toegewezen]
    print(f"Na herstellen met 'vanaf hier': {len(rest)} foto's verkeerd")
    assert not rest

    # ---- opslaan, laden, exporteren
    t0 = time.time()
    p.opslaan()
    q = kern.Project.laden(p.map)
    print(f"Opslaan + laden: {time.time() - t0:.1f} s, projectbestand {p.bestand.stat().st_size // 1024} kB")
    t0 = time.time()
    r = q.exporteer(werk / "export")
    print(f"Export: {r} in {time.time() - t0:.0f} s")
    t0 = time.time()
    r = q.exporteer(werk / "export")
    print(f"Nogmaals exporteren (niets veranderd): {time.time() - t0:.1f} s, {r}")
    print("FOTODAG-SIMULATIE OK")


if __name__ == "__main__":
    main()
