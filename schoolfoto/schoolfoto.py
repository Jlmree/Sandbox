"""Schoolfoto Sorteerder: venster-programma.

Start met:  python schoolfoto.py   (of dubbelklik op START.bat in Windows)
"""
from __future__ import annotations

import hashlib
import os
import queue
import subprocess
import sys
import threading
import tkinter as tk
from collections import OrderedDict
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

from PIL import Image, ImageOps, ImageTk

import kern
import koppeling
from kern import GEEN, KAARTJE, WEG, Project

APPNAAM = "Schoolfoto Sorteerder"
THUMB = 170          # grootte van de miniaturen in pixels
CEL_B, CEL_H = THUMB + 16, THUMB + 34


def open_in_verkenner(pad):
    pad = str(pad)
    if sys.platform.startswith("win"):
        os.startfile(pad)  # noqa
    elif sys.platform == "darwin":
        subprocess.Popen(["open", pad])
    else:
        subprocess.Popen(["xdg-open", pad])


class Miniaturen:
    """Maakt miniaturen op de achtergrond en bewaart ze in de projectmap (.miniaturen)."""

    def __init__(self, root: tk.Tk):
        self.root = root
        self.cachemap: Path | None = None
        self.foto_cache: OrderedDict[str, ImageTk.PhotoImage] = OrderedDict()
        self.wachtrij: "queue.LifoQueue[str]" = queue.LifoQueue()
        self.klaar: "queue.Queue[tuple[str, Image.Image]]" = queue.Queue()
        self.bezig: set[str] = set()
        self.bij_klaar = None
        for _ in range(max(2, (os.cpu_count() or 4) // 2)):
            threading.Thread(target=self._werker, daemon=True).start()
        self.root.after(100, self._ophalen)

    def _cachepad(self, pad: str) -> Path:
        h = hashlib.sha1(pad.encode("utf-8")).hexdigest()[:20]
        return self.cachemap / f"{h}.jpg"

    def _werker(self):
        while True:
            pad = self.wachtrij.get()
            try:
                cp = self._cachepad(pad)
                if cp.exists():
                    im = Image.open(cp)
                    im.load()
                else:
                    im = Image.open(pad)
                    im.draft("RGB", (THUMB * 2, THUMB * 2))
                    im = ImageOps.exif_transpose(im).convert("RGB")
                    im.thumbnail((THUMB, THUMB))
                    cp.parent.mkdir(parents=True, exist_ok=True)
                    im.save(cp, quality=80)
                self.klaar.put((pad, im))
            except Exception:
                self.klaar.put((pad, Image.new("RGB", (THUMB, THUMB), (200, 80, 80))))

    def _ophalen(self):
        nieuw = False
        try:
            while True:
                pad, im = self.klaar.get_nowait()
                self.bezig.discard(pad)
                self.foto_cache[pad] = ImageTk.PhotoImage(im)
                while len(self.foto_cache) > 800:
                    self.foto_cache.popitem(last=False)
                nieuw = True
        except queue.Empty:
            pass
        if nieuw and self.bij_klaar:
            self.bij_klaar()
        self.root.after(120, self._ophalen)

    def haal(self, pad: str):
        if pad in self.foto_cache:
            self.foto_cache.move_to_end(pad)
            return self.foto_cache[pad]
        if pad not in self.bezig and self.cachemap:
            self.bezig.add(pad)
            self.wachtrij.put(pad)
        return None


class FotoRaster(ttk.Frame):
    """Scrollbaar raster met miniaturen; klik = selecteren, Ctrl/Shift-klik = meer, dubbelklik = groot."""

    def __init__(self, master, mini: Miniaturen, bij_dubbelklik, bij_selectie):
        super().__init__(master)
        self.mini = mini
        self.bij_dubbelklik, self.bij_selectie = bij_dubbelklik, bij_selectie
        self.canvas = tk.Canvas(self, bg="#2b2b2b", highlightthickness=0)
        sb = ttk.Scrollbar(self, orient="vertical", command=self._scroll)
        self.canvas.configure(yscrollcommand=sb.set)
        self.canvas.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")
        self.fotos: list[kern.Foto] = []
        self.geselecteerd: set[int] = set()
        self.anker = None
        self.canvas.bind("<Configure>", lambda e: self.teken_later())
        self.canvas.bind("<Button-1>", self._klik)
        self.canvas.bind("<Double-Button-1>", self._dubbel)
        self.canvas.configure(yscrollincrement=CEL_H // 3)
        self.canvas.bind("<MouseWheel>", lambda e: self._scroll("scroll", int(-e.delta / 40) or (-1 if e.delta > 0 else 1), "units"))
        self.canvas.bind("<Button-4>", lambda e: self._scroll("scroll", -3, "units"))
        self.canvas.bind("<Button-5>", lambda e: self._scroll("scroll", 3, "units"))
        self._teken_gepland = False
        self.canvas.bind("<Enter>", lambda e: self.canvas.focus_set())
        self.canvas.bind("<Control-a>", self._alles)
        self.toon_doel = None
        mini.bij_klaar = self.teken_later

    def toon(self, fotos):
        self.fotos = list(fotos)
        self.geselecteerd.clear()
        self.anker = None
        self.canvas.yview_moveto(0)
        self.teken()
        self.bij_selectie()

    def kolommen(self):
        return max(1, self.canvas.winfo_width() // CEL_B)

    def _scroll(self, *args):
        self.canvas.yview(*args)
        self.teken_later()

    def teken_later(self):
        if not self._teken_gepland:
            self._teken_gepland = True
            self.after(15, self.teken)

    def teken(self):
        """Tekent alleen de rijen die in beeld zijn, zodat ook 3000 foto's vlot blijven."""
        self._teken_gepland = False
        c = self.canvas
        c.delete("all")
        k = self.kolommen()
        rijen = (len(self.fotos) + k - 1) // k
        c.configure(scrollregion=(0, 0, k * CEL_B, max(rijen * CEL_H + 10, c.winfo_height())))
        if not self.fotos:
            c.create_text(20, 20, anchor="nw", fill="#bbbbbb", font=("Segoe UI", 11),
                          text="Geen foto's hier. Kies links een klas, kind of map.")
            return
        boven = c.canvasy(0)
        eerste_rij = max(0, int(boven // CEL_H) - 1)
        laatste_rij = int((boven + c.winfo_height()) // CEL_H) + 1
        for i in range(eerste_rij * k, min(len(self.fotos), (laatste_rij + 1) * k)):
            f = self.fotos[i]
            x, y = (i % k) * CEL_B + 8, (i // k) * CEL_H + 8
            if i in self.geselecteerd:
                c.create_rectangle(x - 5, y - 5, x + THUMB + 5, y + THUMB + 22, fill="#3d6fb6", outline="")
            img = self.mini.haal(f.pad)
            top = y
            if img:
                c.create_image(x + THUMB // 2, y + THUMB // 2, image=img)
                top = y + (THUMB - img.height()) // 2
                links = x + (THUMB - img.width()) // 2
            else:
                c.create_rectangle(x, y, x + THUMB, y + THUMB, fill="#444444", outline="")
                links = x
            label = ("★ " if f.favoriet else "") + f.naam + (" ✋" if f.handmatig else "")
            kleur = "#ffd75e" if f.favoriet else ("#ff9d9d" if f.toegewezen == WEG else "#dddddd")
            c.create_text(x + THUMB // 2, y + THUMB + 9, text=label, fill=kleur, font=("Segoe UI", 8))
            if f.qr:
                c.create_rectangle(links + 2, top + 2, links + 28, top + 18, fill="#1d6b1d", outline="")
                c.create_text(links + 15, top + 10, text="QR", fill="white", font=("Segoe UI", 8, "bold"))
            if self.toon_doel:
                c.create_text(x + THUMB // 2, y + THUMB - 8, text=self.toon_doel(f), fill="white",
                              font=("Segoe UI", 8, "bold"))

    def _index(self, e):
        x, y = self.canvas.canvasx(e.x), self.canvas.canvasy(e.y)
        kol, rij = int(x // CEL_B), int(y // CEL_H)
        if kol >= self.kolommen():
            return None
        i = rij * self.kolommen() + kol
        return i if 0 <= i < len(self.fotos) else None

    def _klik(self, e):
        i = self._index(e)
        if i is None:
            self.geselecteerd.clear()
        elif e.state & 0x0001 and self.anker is not None:      # Shift
            a, b = sorted((self.anker, i))
            self.geselecteerd |= set(range(a, b + 1))
        elif e.state & 0x0004:                                # Ctrl
            self.geselecteerd ^= {i}
            self.anker = i
        else:
            self.geselecteerd = {i}
            self.anker = i
        self.teken()
        self.bij_selectie()

    def _alles(self, e=None):
        self.geselecteerd = set(range(len(self.fotos)))
        self.teken()
        self.bij_selectie()

    def _dubbel(self, e):
        i = self._index(e)
        if i is not None:
            self.bij_dubbelklik(self.fotos, i)

    def selectie(self) -> list[kern.Foto]:
        return [self.fotos[i] for i in sorted(self.geselecteerd)]


class Voorbeeld(tk.Toplevel):
    """Groot voorbeeld met pijltjestoetsen."""

    def __init__(self, app: "App", fotos, i):
        super().__init__(app.root)
        self.app, self.fotos, self.i = app, fotos, i
        self.geometry("1100x800")
        self.configure(bg="black")
        self.lbl = tk.Label(self, bg="black")
        self.lbl.pack(fill="both", expand=True)
        self.info = tk.Label(self, bg="black", fg="white", font=("Segoe UI", 11))
        self.info.pack(fill="x")
        self.bind("<Left>", lambda e: self.ga(-1))
        self.bind("<Right>", lambda e: self.ga(1))
        self.bind("<Escape>", lambda e: self.destroy())
        self.bind("<Configure>", lambda e: self.after_idle(self.laad))
        self.focus_set()
        self.laad()

    def ga(self, d):
        self.i = max(0, min(len(self.fotos) - 1, self.i + d))
        self.laad()

    def laad(self):
        f = self.fotos[self.i]
        w, h = max(200, self.winfo_width()), max(200, self.winfo_height() - 30)
        try:
            im = Image.open(f.pad)
            im.draft("RGB", (w, h))
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((w, h))
            self._img = ImageTk.PhotoImage(im)
            self.lbl.configure(image=self._img)
        except Exception as ex:
            self.lbl.configure(image="", text=str(ex), fg="white")
        self.title(f.naam)
        self.info.configure(text=f"{self.i + 1}/{len(self.fotos)}   {f.naam}   →  "
                                 f"{self.app.doel_naam(f.toegewezen)}     (← → bladeren, Esc sluiten)")


class App:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.project: Project | None = None
        self.mini = Miniaturen(root)
        self.taak_bezig = False
        self.berichten: "queue.Queue" = queue.Queue()
        root.title(APPNAAM)
        root.geometry("1280x820")
        root.minsize(900, 600)
        try:
            ttk.Style().theme_use("vista" if sys.platform.startswith("win") else "clam")
        except tk.TclError:
            pass
        self._bouw()
        root.after(100, self._verwerk_berichten)
        root.protocol("WM_DELETE_WINDOW", self.afsluiten)
        self.zet_project(None)

    # ------------------------------------------------------------------ opbouw
    def _bouw(self):
        top = ttk.Frame(self.root, padding=8)
        top.pack(fill="x")
        ttk.Button(top, text="Nieuw project…", command=self.nieuw_project).pack(side="left")
        ttk.Button(top, text="Project openen…", command=self.open_project).pack(side="left", padx=6)
        self.lbl_project = ttk.Label(top, text="", font=("Segoe UI", 10, "bold"))
        self.lbl_project.pack(side="left", padx=12)

        self.tabs = ttk.Notebook(self.root)
        self.tabs.pack(fill="both", expand=True, padx=8, pady=(0, 8))
        self.tab_leerlingen = ttk.Frame(self.tabs, padding=10)
        self.tab_scan = ttk.Frame(self.tabs, padding=10)
        self.tab_controle = ttk.Frame(self.tabs, padding=6)
        self.tab_export = ttk.Frame(self.tabs, padding=10)
        self.tab_portaal = ttk.Frame(self.tabs, padding=10)
        self.tabs.add(self.tab_leerlingen, text="  1. Leerlingen & kaartjes  ")
        self.tabs.add(self.tab_scan, text="  2. Foto's inladen  ")
        self.tabs.add(self.tab_controle, text="  3. Controleren  ")
        self.tabs.add(self.tab_export, text="  4. Exporteren  ")
        self.tabs.add(self.tab_portaal, text="  5. Ouderportaal  ")
        self.tabs.bind("<<NotebookTabChanged>>", lambda e: self.ververs())
        self._bouw_leerlingen()
        self._bouw_scan()
        self._bouw_controle()
        self._bouw_export()
        self._bouw_portaal()

        self.status = ttk.Label(self.root, text="", padding=(10, 2), relief="sunken")
        self.status.pack(fill="x", side="bottom")

    def _bouw_leerlingen(self):
        t = self.tab_leerlingen
        rij = ttk.Frame(t)
        rij.pack(fill="x")
        ttk.Label(rij, text="Naam school:").pack(side="left")
        self.var_school = tk.StringVar()
        e = ttk.Entry(rij, textvariable=self.var_school, width=40)
        e.pack(side="left", padx=6)
        e.bind("<FocusOut>", lambda ev: self._school_opslaan())
        ttk.Button(rij, text="Leerlingenlijst inlezen (Excel/CSV)…", command=self.importeer).pack(side="left", padx=12)
        ttk.Button(rij, text="Naamkaartjes maken (PDF)…", command=self.kaartjes).pack(side="left")
        ttk.Label(t, foreground="#555", wraplength=1100, justify="left", text=(
            "De lijst moet een koprij hebben met bijvoorbeeld 'Voornaam', 'Tussenvoegsel', 'Achternaam' en 'Klas' "
            "(of 'Naam' en 'Groep'). Een kolom 'Leerlingnummer' is handig maar niet nodig. "
            "Print de kaartjes, knip ze los en fotografeer op de fotodag eerst het kaartje en daarna het kind. "
            "Per klas is er ook een KLASFOTO-kaartje voor de groepsfoto.")).pack(fill="x", pady=8)
        kol = ("klas", "naam", "nummer", "fotos")
        self.lijst = ttk.Treeview(t, columns=kol, show="headings")
        for k, tekst, w in zip(kol, ("Klas", "Naam", "Leerlingnummer", "Foto's"), (140, 320, 140, 80)):
            self.lijst.heading(k, text=tekst)
            self.lijst.column(k, width=w, anchor="w")
        sb = ttk.Scrollbar(t, orient="vertical", command=self.lijst.yview)
        self.lijst.configure(yscrollcommand=sb.set)
        self.lijst.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")
        self.lijst.tag_configure("leeg", foreground="#b00000")

    def _bouw_scan(self):
        t = self.tab_scan
        ttk.Label(t, wraplength=1100, justify="left", font=("Segoe UI", 10), text=(
            "Kies de map met foto's van de fotodag (bijvoorbeeld de map van je geheugenkaart). "
            "Submappen worden ook gelezen. Het programma zoekt in elke foto naar een naamkaartje met QR-code "
            "en zet de foto's die daarna komen bij dat kind, tot het volgende kaartje.\n\n"
            "Je originele foto's worden nooit verplaatst of veranderd. Je kunt later nog een map toevoegen "
            "(bijvoorbeeld van een tweede camera of een tweede dag): al ingelezen foto's worden overgeslagen.\n\n"
            "Tip: zet de klok van je camera goed. De volgorde wordt bepaald door de opnametijd.")).pack(fill="x")
        rij = ttk.Frame(t)
        rij.pack(fill="x", pady=14)
        self.knop_scan = ttk.Button(rij, text="Map met foto's kiezen en inlezen…", command=self.scan)
        self.knop_scan.pack(side="left")
        self.knop_stop = ttk.Button(rij, text="Stoppen", command=self._stop_taak, state="disabled")
        self.knop_stop.pack(side="left", padx=8)
        self.voortgang = ttk.Progressbar(t, mode="determinate")
        self.voortgang.pack(fill="x")
        self.lbl_scan = ttk.Label(t, text="", font=("Segoe UI", 10))
        self.lbl_scan.pack(fill="x", pady=8)
        self._stop = False

    def _bouw_controle(self):
        t = self.tab_controle
        paned = ttk.PanedWindow(t, orient="horizontal")
        paned.pack(fill="both", expand=True)

        links = ttk.Frame(paned)
        self.zoek = tk.StringVar()
        ze = ttk.Entry(links, textvariable=self.zoek)
        ze.pack(fill="x", pady=(0, 4))
        ze.insert(0, "")
        self.zoek.trace_add("write", lambda *a: self.vul_boom())
        ttk.Label(links, text="Zoek een naam ↑", foreground="#777").pack(anchor="w")
        self.boom = ttk.Treeview(links, show="tree", selectmode="browse")
        self.boom.column("#0", width=290)
        sb = ttk.Scrollbar(links, orient="vertical", command=self.boom.yview)
        self.boom.configure(yscrollcommand=sb.set)
        self.boom.pack(side="left", fill="both", expand=True)
        sb.pack(side="left", fill="y")
        self.boom.tag_configure("waarschuwing", foreground="#b00000")
        self.boom.tag_configure("ok", foreground="#1d6b1d")
        self.boom.tag_configure("let_op", foreground="#b36b00")
        self.boom.bind("<<TreeviewSelect>>", lambda e: self.toon_knoop())
        paned.add(links, weight=0)

        rechts = ttk.Frame(paned)
        self.lbl_knoop = ttk.Label(rechts, text="", font=("Segoe UI", 11, "bold"))
        self.lbl_knoop.pack(fill="x", pady=(0, 4))
        self.raster = FotoRaster(rechts, self.mini, self.voorbeeld, self._selectie_veranderd)
        self.raster.pack(fill="both", expand=True)

        acties = ttk.Frame(rechts, padding=(0, 6, 0, 2))
        acties.pack(fill="x")
        ttk.Label(acties, text="Toewijzen aan:").pack(side="left")
        self.var_doel = tk.StringVar()
        self.cb_doel = ttk.Combobox(acties, textvariable=self.var_doel, width=45)
        self.cb_doel.pack(side="left", padx=4)
        self.cb_doel.bind("<KeyRelease>", self._filter_doelen)
        self.cb_doel.bind("<Return>", lambda e: self.wijs_toe())
        ttk.Button(acties, text="Toewijzen", command=self.wijs_toe).pack(side="left", padx=2)
        ttk.Button(acties, text="Vanaf deze foto toewijzen", command=self.wijs_toe_vanaf).pack(side="left", padx=2)
        self.lbl_sel = ttk.Label(acties, text="", foreground="#3d6fb6")
        self.lbl_sel.pack(side="left", padx=10)
        acties2 = ttk.Frame(rechts, padding=(0, 2, 0, 4))
        acties2.pack(fill="x")
        ttk.Button(acties2, text="★ Favoriet aan/uit", command=self.favoriet).pack(side="left", padx=(0, 2))
        ttk.Button(acties2, text="Mislukt (niet exporteren)", command=lambda: self._wijs(WEG)).pack(side="left", padx=2)
        ttk.Button(acties2, text="Losmaken", command=lambda: self._wijs(GEEN)).pack(side="left", padx=2)
        ttk.Button(acties2, text="Terug naar automatisch", command=self.herstel_auto).pack(side="left", padx=2)
        ttk.Label(rechts, foreground="#777", wraplength=900, justify="left", text=(
            "Klik = selecteren · Ctrl/Shift-klik = meerdere · Ctrl+A = alles · Dubbelklik = groot bekijken · "
            "✋ = handmatig · QR = kaartje · Kaartje gemist? Kies de eerste foto van het kind en 'Vanaf deze foto toewijzen'.")).pack(anchor="w")
        paned.add(rechts, weight=4)
        self.doelen: dict[str, str] = {}

    def _bouw_export(self):
        t = self.tab_export
        ttk.Label(t, wraplength=1100, justify="left", font=("Segoe UI", 10), text=(
            "Kopieert alle foto's naar een nieuwe map, gesorteerd per klas en kind:\n\n"
            "    Groep_5 / Jansen_Jan_1000 / Groep_5_Jansen_Jan_01.jpg\n"
            "    Groep_5 / _Groepsfoto / Groep_5_groepsfoto_01.jpg\n\n"
            "Ook komen er twee overzichten bij (te openen in Excel): overzicht_fotos.csv en "
            "leerlingen_zonder_foto.csv. Kaartjes en mislukte foto's worden niet gekopieerd. "
            "Je originele foto's blijven staan waar ze staan.")).pack(fill="x")
        rij = ttk.Frame(t)
        rij.pack(fill="x", pady=14)
        self.knop_export = ttk.Button(rij, text="Exportmap kiezen en exporteren…", command=self.exporteer)
        self.knop_export.pack(side="left")
        self.voortgang_exp = ttk.Progressbar(t, mode="determinate")
        self.voortgang_exp.pack(fill="x")
        self.lbl_export = ttk.Label(t, text="", font=("Segoe UI", 10))
        self.lbl_export.pack(fill="x", pady=8)

    # ------------------------------------------------------------------ tab 5
    def _bouw_portaal(self):
        t = self.tab_portaal
        self.portaal_knoppen = []
        self.pp: koppeling.PortaalProject | None = None
        ttk.Label(t, wraplength=1100, justify="left", font=("Segoe UI", 10), text=(
            "Zet de foto's in je eigen ouderportaal, zodat ouders ze kunnen bekijken en bestellen. "
            "Naar het portaal gaan alleen verkleinde voorbeeldfoto's met watermerk, de voornaam en de klas. "
            "Achternamen, leerlingnummers en je originele foto's blijven op deze computer.")).pack(fill="x")

        verb = ttk.LabelFrame(t, text=" Verbinding (eenmalig instellen) ", padding=8)
        verb.pack(fill="x", pady=(10, 6))
        self.var_purl, self.var_psleutel = tk.StringVar(), tk.StringVar()
        url, sleutel = koppeling.lees_verbinding()
        self.var_purl.set(url)
        self.var_psleutel.set(sleutel)
        ttk.Label(verb, text="Adres van het portaal:").grid(row=0, column=0, sticky="w")
        ttk.Entry(verb, textvariable=self.var_purl, width=44).grid(row=0, column=1, sticky="w", padx=6)
        ttk.Label(verb, text="API-sleutel:").grid(row=0, column=2, sticky="w", padx=(12, 0))
        ttk.Entry(verb, textvariable=self.var_psleutel, width=36, show="•").grid(row=0, column=3, sticky="w", padx=6)
        k = ttk.Button(verb, text="Verbinding testen", command=self.portaal_testen)
        k.grid(row=0, column=4, padx=6)
        self.portaal_knoppen.append(k)

        fd = ttk.LabelFrame(t, text=" Deze fotodag ", padding=8)
        fd.pack(fill="x", pady=6)
        self.var_pnaam, self.var_psluit, self.var_pwis = tk.StringVar(), tk.StringVar(), tk.StringVar()
        self.var_pkorting, self.var_pwater = tk.StringVar(), tk.StringVar()
        velden = [("Naam in het portaal:", self.var_pnaam, 30), ("Bestellen vóór (JJJJ-MM-DD):", self.var_psluit, 12),
                  ("Alles wissen op (JJJJ-MM-DD):", self.var_pwis, 12), ("Gezinskorting %:", self.var_pkorting, 5),
                  ("Watermerk:", self.var_pwater, 16)]
        for i, (tekst, var, w) in enumerate(velden):
            ttk.Label(fd, text=tekst).grid(row=i // 3, column=(i % 3) * 2, sticky="w", pady=2)
            ttk.Entry(fd, textvariable=var, width=w).grid(row=i // 3, column=(i % 3) * 2 + 1, sticky="w", padx=(4, 16))
        ttk.Label(fd, text="Producten en prijzen (één per regel, 'naam = prijs'; met 'digitaal' in de naam "
                           "wordt het een download):").grid(row=2, column=0, columnspan=6, sticky="w", pady=(8, 2))
        self.txt_producten = tk.Text(fd, height=5, width=60, font=("Segoe UI", 10))
        self.txt_producten.grid(row=3, column=0, columnspan=4, sticky="w")

        rij = ttk.Frame(t)
        rij.pack(fill="x", pady=8)
        for tekst, cmd in (("1. Uploaden naar portaal", self.portaal_uploaden),
                           ("2. Inlogkaartjes voor ouders (PDF)…", self.portaal_kaartjes),
                           ("3. Bestellingen ophalen en verwerken…", self.portaal_bestellingen),
                           ("Nieuwe code voor een kind…", self.portaal_nieuwe_code)):
            k = ttk.Button(rij, text=tekst, command=cmd)
            k.pack(side="left", padx=(0, 8))
            self.portaal_knoppen.append(k)
        self.voortgang_portaal = ttk.Progressbar(t, mode="determinate")
        self.voortgang_portaal.pack(fill="x")
        self.lbl_portaal = ttk.Label(t, text="", font=("Segoe UI", 10), wraplength=1100, justify="left")
        self.lbl_portaal.pack(fill="x", pady=8)

    def _portaal_laden(self):
        try:
            self.pp = koppeling.PortaalProject.laden(self.project)
        except Exception as ex:
            messagebox.showerror(APPNAAM, f"De portaalinstellingen van dit project konden niet worden gelezen:\n\n{ex}")
            self.pp = koppeling.PortaalProject()
        pp = self.pp
        self.var_pnaam.set(pp.naam)
        self.var_psluit.set(pp.sluitdatum)
        self.var_pwis.set(pp.wisdatum)
        self.var_pkorting.set(str(pp.gezinskorting))
        self.var_pwater.set(pp.watermerk)
        self.txt_producten.delete("1.0", "end")
        self.txt_producten.insert("1.0", koppeling.producten_als_tekst(pp.producten))

    def _portaal_status(self):
        if not self.project or not self.pp or self.taak_bezig:
            return
        n = sum(1 for l in self.project.leerlingen.values() if self.project.fotos_van(l.id))
        online = len(self.pp.geupload)
        self.lbl_portaal.configure(text=(
            f"{n} kinderen met foto's. {online} foto's staan nu in het portaal. "
            f"{len(self.pp.verwerkt)} bestellingen verwerkt." if online else
            f"{n} kinderen met foto's. Nog niets geüpload."))

    def _portaal_overnemen(self) -> bool:
        """Leest de velden in; geeft False (met melding) als iets niet klopt."""
        from datetime import date
        pp = self.pp
        try:
            sluit = date.fromisoformat(self.var_psluit.get().strip())
            wis = date.fromisoformat(self.var_pwis.get().strip())
        except ValueError:
            messagebox.showwarning(APPNAAM, "Schrijf de datums als JJJJ-MM-DD, bijvoorbeeld 2027-01-31.")
            return False
        if wis <= sluit:
            messagebox.showwarning(APPNAAM, "De wisdatum moet na de besteldatum liggen.")
            return False
        try:
            korting = int(self.var_pkorting.get().strip() or 0)
            assert 0 <= korting <= 50
        except (ValueError, AssertionError):
            messagebox.showwarning(APPNAAM, "Gezinskorting moet een getal van 0 tot 50 zijn.")
            return False
        try:
            producten = koppeling.lees_producten(self.txt_producten.get("1.0", "end"))
        except ValueError as ex:
            messagebox.showwarning(APPNAAM, str(ex))
            return False
        pp.naam = self.var_pnaam.get().strip() or "Schoolfoto"
        pp.sluitdatum, pp.wisdatum, pp.gezinskorting = sluit.isoformat(), wis.isoformat(), korting
        pp.watermerk = self.var_pwater.get().strip()[:30]
        pp.producten = producten
        pp.opslaan(self.project)
        return True

    def _client(self):
        url, sleutel = self.var_purl.get().strip(), self.var_psleutel.get().strip()
        if not url or not sleutel:
            messagebox.showwarning(APPNAAM, "Vul eerst het adres van het portaal en de API-sleutel in.")
            return None
        try:
            c = koppeling.PortaalClient(url, sleutel)
        except koppeling.PortaalFout as ex:
            messagebox.showwarning(APPNAAM, str(ex))
            return None
        koppeling.bewaar_verbinding(c.url, sleutel)
        return c

    def portaal_testen(self):
        c = self._client()
        if not c:
            return
        try:
            naam = c.hallo().get("naam", "")
            messagebox.showinfo(APPNAAM, f"Verbinding gelukt met het portaal van {naam}.")
        except koppeling.PortaalFout as ex:
            messagebox.showerror(APPNAAM, str(ex))

    def portaal_uploaden(self):
        p = self.project
        if not p.fotos:
            messagebox.showwarning(APPNAAM, "Lees eerst de foto's in en controleer ze.")
            return
        c = self._client()
        if not c or not self._portaal_overnemen():
            return
        los = len(p.los())
        if los and not messagebox.askyesno(APPNAAM, f"Er zijn nog {los} losse foto's die bij niemand horen. "
                                                    f"Die gaan niet mee. Toch uploaden?"):
            return
        self._start_taak()

        def werk():
            try:
                r = koppeling.uploaden(p, self.pp, c, lambda i, n: self.berichten.put(("portaal", i, n, "Uploaden")),
                                       stop=lambda: self._stop)
                tekst = (f"{'Gestopt' if r['gestopt'] else 'Klaar'}: {r['kinderen']} kinderen staan in het portaal. "
                         f"{r['geupload']} foto's geüpload, {r['ongewijzigd']} ongewijzigd, {r['verwijderd']} weggehaald.")
                if r["ontbreekt"]:
                    tekst += f"\nLet op: {r['ontbreekt']} originelen niet gevonden (staat de geheugenkaart of schijf erin?)."
                self.berichten.put(("portaal_klaar", tekst))
            except Exception as ex:
                self.berichten.put(("fout", ex))
        threading.Thread(target=werk, daemon=True).start()

    def portaal_kaartjes(self):
        p = self.project
        url = self.var_purl.get().strip()
        if not url:
            messagebox.showwarning(APPNAAM, "Vul eerst het adres van het portaal in; dat komt op de kaartjes.")
            return
        if not p.fotos:
            messagebox.showwarning(APPNAAM, "Lees eerst de foto's in: alleen kinderen met foto's krijgen een kaartje.")
            return
        pad = filedialog.asksaveasfilename(title="Inlogkaartjes opslaan", defaultextension=".pdf",
                                           initialdir=str(p.map), initialfile="inlogkaartjes_ouders.pdf",
                                           filetypes=[("PDF", "*.pdf")])
        if not pad:
            return
        try:
            koppeling.maak_inlogkaartjes_pdf(p, self.pp, url, pad)
        except PermissionError:
            messagebox.showerror(APPNAAM, "Kan het bestand niet opslaan. Is de PDF nog open in een ander programma?")
            return
        messagebox.showinfo(APPNAAM, "De kaartjes zijn klaar. Upload eerst de foto's (knop 1), anders werken "
                                     "nieuwe codes nog niet in het portaal.")
        open_in_verkenner(pad)

    def portaal_bestellingen(self):
        p = self.project
        c = self._client()
        if not c:
            return
        m = filedialog.askdirectory(title="Kies een map voor de bestellingen (afdrukbestanden en uitdeellijst)")
        if not m:
            return
        for bron in p.fotomappen:
            if Path(m).resolve() == Path(bron).resolve() or Path(bron).resolve() in Path(m).resolve().parents:
                messagebox.showwarning(APPNAAM, "Kies een map buiten de map met originele foto's.")
                return
        self._start_taak()

        def werk():
            try:
                r = koppeling.bestellingen_verwerken(
                    p, self.pp, c, m, lambda i, n: self.berichten.put(("portaal", i, n, "Bestellingen")))
                if not r["bestellingen"]:
                    self.berichten.put(("portaal_klaar", "Geen nieuwe betaalde bestellingen.", None))
                    return
                tekst = (f"Klaar: {r['bestellingen']} bestellingen verwerkt. {r['afdrukken']} afdrukken klaargezet "
                         f"in de map Afdrukken (per formaat en klas), {r['digitaal']} digitale foto's staan klaar "
                         f"voor de ouders. In Uitdeellijst.csv staat welke envelop naar welk kind gaat.")
                if r["problemen"]:
                    tekst += "\n\nLet op:\n" + "\n".join(r["problemen"][:10])
                self.berichten.put(("portaal_klaar", tekst, m))
            except Exception as ex:
                self.berichten.put(("fout", ex))
        threading.Thread(target=werk, daemon=True).start()

    def portaal_nieuwe_code(self):
        p = self.project
        if not p.leerlingen:
            return
        venster = tk.Toplevel(self.root)
        venster.title("Nieuwe code voor een kind")
        venster.transient(self.root)
        ttk.Label(venster, padding=10, wraplength=420, text=(
            "Is een inlogkaartje kwijt of bij de verkeerde ouder terechtgekomen? Kies het kind. "
            "Het krijgt een nieuwe code; na uploaden werkt de oude code niet meer. Iedereen die al "
            "gekoppeld was, verliest de toegang en moet opnieuw inloggen met het nieuwe kaartje.")).pack()
        namen = {f"{l.klas} – {l.volledige_naam}": l.id for l in p.leerlingen_gesorteerd()}
        var = tk.StringVar()
        ttk.Combobox(venster, textvariable=var, values=list(namen), width=50, state="readonly").pack(padx=10)

        def ok():
            lid = namen.get(var.get())
            if not lid:
                return
            code = self.pp.vervang_code(lid)
            self.pp.opslaan(p)
            venster.destroy()
            messagebox.showinfo(APPNAAM, f"Nieuwe code: {koppeling.opmaak_code(code)}\n\n"
                                         f"Klik daarna op '1. Uploaden naar portaal' en maak een nieuw kaartje.")
        ttk.Button(venster, text="Nieuwe code maken", command=ok).pack(pady=10)

    # ------------------------------------------------------------------ project
    def zet_project(self, p: Project | None):
        self.project = p
        actief = "normal" if p else "disabled"
        for i in range(1, 5):
            self.tabs.tab(i, state=actief)
        if p:
            self.mini.cachemap = p.map / ".miniaturen"
            self.lbl_project.configure(text=f"Project: {p.map}")
            self.var_school.set(p.schoolnaam)
            self._portaal_laden()
            self.root.title(f"{APPNAAM} – {p.map.name}")
        else:
            self.lbl_project.configure(text="Maak eerst een nieuw project (een lege map per school/fotodag) of open er een.")
        self.ververs()

    def nieuw_project(self):
        m = filedialog.askdirectory(title="Kies of maak een LEGE map voor dit project (bv. 'OBS De Regenboog 2026')")
        if not m:
            return
        p = Project(m)
        if p.bestand.exists():
            p = Project.laden(m)
            messagebox.showinfo(APPNAAM, "In deze map staat al een project; dat is geopend.")
        else:
            p.opslaan()
        self.zet_project(p)

    def open_project(self):
        m = filedialog.askdirectory(title="Kies de projectmap")
        if not m:
            return
        if not (Path(m) / kern.PROJECTBESTAND).exists():
            messagebox.showwarning(APPNAAM, "In deze map staat geen project. Kies 'Nieuw project…' om er een te maken.")
            return
        self.zet_project(Project.laden(m))

    def opslaan(self):
        if self.project:
            try:
                self.project.opslaan()
            except Exception as ex:
                messagebox.showerror(APPNAAM, f"Opslaan mislukt:\n{ex}")

    def _school_opslaan(self):
        if self.project and self.project.schoolnaam != self.var_school.get().strip():
            self.project.schoolnaam = self.var_school.get().strip()
            self.opslaan()

    def afsluiten(self):
        if self.taak_bezig and not messagebox.askyesno(APPNAAM, "Er loopt nog een taak. Toch afsluiten?"):
            return
        self._school_opslaan()
        self.opslaan()
        self.root.destroy()

    # ------------------------------------------------------------------ hulp
    def doel_naam(self, doel: str) -> str:
        p = self.project
        if doel == GEEN:
            return "nog niet toegewezen"
        if doel == WEG:
            return "mislukt / weg"
        if doel == KAARTJE:
            return "naamkaartje"
        if doel.startswith("KLAS:"):
            return f"Groepsfoto {doel[5:]}"
        l = p.leerlingen.get(doel) if p else None
        return f"{l.klas} – {l.volledige_naam}" if l else f"onbekend ({doel})"

    def ververs(self):
        p = self.project
        if not p:
            self.status.configure(text="")
            return
        t = p.telling()
        self.status.configure(text=(
            f"{len(p.leerlingen)} leerlingen · {len(p.fotos)} foto's · "
            f"{len(p.zonder_fotos())} kinderen zonder foto · {t.get(GEEN, 0)} losse foto's"))
        tab = self.tabs.index(self.tabs.select())
        if tab == 0:
            self.vul_lijst()
        elif tab == 2:
            self.vul_boom()
        elif tab == 4:
            self._portaal_status()

    def vul_lijst(self):
        self.lijst.delete(*self.lijst.get_children())
        t = self.project.telling()
        for l in self.project.leerlingen_gesorteerd():
            n = t.get(l.id, 0)
            self.lijst.insert("", "end", values=(l.klas, l.volledige_naam, l.id, n if self.project.fotos else ""),
                              tags=("leeg",) if self.project.fotos and not n else ())

    # ------------------------------------------------------------------ tab 1
    def importeer(self):
        if not self.project:
            messagebox.showinfo(APPNAAM, "Maak eerst een nieuw project of open er een (knoppen bovenaan).")
            return
        pad = filedialog.askopenfilename(title="Leerlingenlijst kiezen",
                                         filetypes=[("Excel of CSV", "*.xlsx *.xlsm *.csv"), ("Alle bestanden", "*.*")])
        if not pad:
            return
        p = self.project
        if p.leerlingen and not messagebox.askyesno(
                APPNAAM, "Er is al een leerlingenlijst. Vervangen door de nieuwe lijst?\n\n"
                         "Foto's blijven gekoppeld aan kinderen met hetzelfde leerlingnummer."):
            return
        try:
            n = p.importeer_leerlingen(pad)
        except Exception as ex:
            messagebox.showerror(APPNAAM, f"De lijst kon niet worden gelezen:\n\n{ex}")
            return
        p.wijs_automatisch_toe()
        self.opslaan()
        self.ververs()
        messagebox.showinfo(APPNAAM, f"{n} leerlingen ingelezen in {len(p.klassen())} klassen.\n"
                                     f"Controleer de lijst hieronder.")

    def kaartjes(self):
        if not self.project:
            messagebox.showinfo(APPNAAM, "Maak eerst een nieuw project of open er een (knoppen bovenaan).")
            return
        p = self.project
        if not p.leerlingen:
            messagebox.showwarning(APPNAAM, "Lees eerst een leerlingenlijst in.")
            return
        self._school_opslaan()
        pad = filedialog.asksaveasfilename(title="Naamkaartjes opslaan", defaultextension=".pdf",
                                           initialdir=str(p.map), initialfile="naamkaartjes.pdf",
                                           filetypes=[("PDF", "*.pdf")])
        if not pad:
            return
        try:
            kern.maak_kaartjes_pdf(list(p.leerlingen.values()), pad, p.schoolnaam)
        except PermissionError:
            messagebox.showerror(APPNAAM, "Kan het bestand niet opslaan. Is de PDF nog open in een ander programma?")
            return
        open_in_verkenner(pad)

    # ------------------------------------------------------------------ tab 2
    def _start_taak(self):
        self.taak_bezig, self._stop = True, False
        for i in range(5):
            if i != self.tabs.index(self.tabs.select()):
                self.tabs.tab(i, state="disabled")
        self.knop_scan.configure(state="disabled")
        self.knop_export.configure(state="disabled")
        for k in self.portaal_knoppen:
            k.configure(state="disabled")
        self.knop_stop.configure(state="normal")

    def _einde_taak(self):
        self.taak_bezig = False
        for i in range(5):
            self.tabs.tab(i, state="normal" if (i == 0 or self.project) else "disabled")
        self.knop_scan.configure(state="normal")
        self.knop_export.configure(state="normal")
        for k in self.portaal_knoppen:
            k.configure(state="normal")
        self.knop_stop.configure(state="disabled")

    def _stop_taak(self):
        self._stop = True

    def scan(self):
        p = self.project
        if not p.leerlingen and not messagebox.askyesno(
                APPNAAM, "Je hebt nog geen leerlingenlijst ingelezen. Toch foto's inlezen?"):
            return
        m = filedialog.askdirectory(title="Kies de map met foto's van de fotodag")
        if not m:
            return
        self._start_taak()
        self.lbl_scan.configure(text="Foto's zoeken…")

        def werk():
            try:
                r = p.scan_map(m, voortgang=lambda i, n: self.berichten.put(("scan", i, n)),
                               stop=lambda: self._stop)
                p.opslaan()
                self.berichten.put(("scan_klaar", r))
            except Exception as ex:
                self.berichten.put(("fout", ex))
        threading.Thread(target=werk, daemon=True).start()

    # ------------------------------------------------------------------ tab 4
    def exporteer(self):
        p = self.project
        if not p.fotos:
            messagebox.showwarning(APPNAAM, "Er zijn nog geen foto's ingelezen.")
            return
        los, zonder = len(p.los()), len(p.zonder_fotos())
        if (los or zonder) and not messagebox.askyesno(
                APPNAAM, f"Let op: {los} losse foto's en {zonder} kinderen zonder foto.\n"
                         f"Toch exporteren? (Je kunt later opnieuw exporteren.)"):
            return
        m = filedialog.askdirectory(title="Kies een (lege) map voor de export")
        if not m:
            return
        self._start_taak()

        def werk():
            try:
                r = p.exporteer(m, voortgang=lambda i, n: self.berichten.put(("export", i, n)))
                self.berichten.put(("export_klaar", r, m))
            except Exception as ex:
                self.berichten.put(("fout", ex))
        threading.Thread(target=werk, daemon=True).start()

    def _verwerk_berichten(self):
        try:
            while True:
                b = self.berichten.get_nowait()
                if b[0] == "scan":
                    _, i, n = b
                    self.voortgang.configure(maximum=max(n, 1), value=i)
                    self.lbl_scan.configure(text=f"Foto {i} van {n} gelezen…")
                elif b[0] == "scan_klaar":
                    r = b[1]
                    self._einde_taak()
                    p = self.project
                    tekst = (("Gestopt. " if r.get("gestopt") else "Klaar: ") +
                             f"{r['nieuw']} nieuwe foto's gelezen, {r['kaartjes']} naamkaartjes gevonden.\n"
                             f"{len(p.los())} losse foto's en {len(p.zonder_fotos())} kinderen zonder foto. "
                             f"Ga naar '3. Controleren'.")
                    self.lbl_scan.configure(text=tekst)
                    self.ververs()
                elif b[0] == "export":
                    _, i, n = b
                    self.voortgang_exp.configure(maximum=max(n, 1), value=i)
                    self.lbl_export.configure(text=f"Foto {i} van {n} gekopieerd…")
                elif b[0] == "export_klaar":
                    _, r, m = b
                    self._einde_taak()
                    extra = ""
                    if r.get("opgeruimd"):
                        extra += f"\n{r['opgeruimd']} oude bestanden uit een eerdere export weggehaald (stonden bij het verkeerde kind)."
                    if r.get("ontbreekt"):
                        extra += f"\nLet op: {r['ontbreekt']} originelen niet gevonden en dus niet gekopieerd."
                    self.lbl_export.configure(text=f"Klaar: {r['gekopieerd']} foto's naar {m}.{extra}")
                    open_in_verkenner(m)
                elif b[0] == "portaal":
                    _, i, n, wat = b
                    self.voortgang_portaal.configure(maximum=max(n, 1), value=i)
                    self.lbl_portaal.configure(text=f"{wat}: {i} van {n}…")
                elif b[0] == "portaal_klaar":
                    self._einde_taak()
                    self.voortgang_portaal.configure(value=0)
                    self.lbl_portaal.configure(text=b[1])
                    if len(b) > 2 and b[2]:
                        open_in_verkenner(b[2])
                elif b[0] == "fout":
                    self._einde_taak()
                    messagebox.showerror(APPNAAM, f"Er ging iets mis:\n\n{b[1]}")
        except queue.Empty:
            pass
        self.root.after(100, self._verwerk_berichten)

    # ------------------------------------------------------------------ tab 3
    def vul_boom(self):
        p = self.project
        if not p:
            return
        oud = self.boom.selection()
        oud = oud[0] if oud else None
        open_klassen = {i for i in self.boom.get_children() if self.boom.item(i, "open")}
        self.boom.delete(*self.boom.get_children())
        t = p.telling()
        zoek = self.zoek.get().strip().lower()
        los, zonder = t.get(GEEN, 0), p.zonder_fotos()
        self.boom.insert("", "end", iid="@los", text=f"{'⚠' if los else '✓'} Losse foto's ({los})",
                         tags=("waarschuwing" if los else "ok",))
        z = self.boom.insert("", "end", iid="@zonder", text=f"{'⚠' if zonder else '✓'} Kinderen zonder foto ({len(zonder)})",
                             tags=("waarschuwing" if zonder else "ok",), open="@zonder" in open_klassen)
        for l in zonder:
            self.boom.insert(z, "end", iid=f"z:{l.id}", text=f"{l.klas} – {l.volledige_naam}")
        verdacht = p.verdachten()
        if verdacht:
            v = self.boom.insert("", "end", iid="@verdacht", text=f"🔍 Even controleren ({len(verdacht)})",
                                 tags=("let_op",), open=True)
            for l in p.leerlingen_gesorteerd():
                if l.id in verdacht:
                    self.boom.insert(v, "end", iid=f"v:{l.id}", text=f"{l.volledige_naam}: {verdacht[l.id]}")
        onbekend = p.onbekende_kaartjes()
        if onbekend:
            self.boom.insert("", "end", iid="@onbekend", tags=("waarschuwing",),
                             text=f"⚠ Kaartjes van kinderen die niet in de lijst staan ({len(onbekend)})")
        weg_kwijt = p.ontbrekende_originelen()
        if weg_kwijt:
            self.boom.insert("", "end", iid="@kwijt", tags=("waarschuwing",),
                             text=f"⚠ Originele bestanden niet gevonden ({len(weg_kwijt)})")
        for klas in p.klassen():
            ll = [l for l in p.leerlingen_gesorteerd() if l.klas == klas]
            if zoek:
                ll = [l for l in ll if zoek in l.volledige_naam.lower()]
                if not ll:
                    continue
            n_klas = sum(t.get(l.id, 0) for l in ll)
            k = self.boom.insert("", "end", iid=f"k:{klas}", text=f"{klas}  ({n_klas})",
                                 open=bool(zoek) or f"k:{klas}" in open_klassen)
            self.boom.insert(k, "end", iid=f"KLAS:{klas}", text=f"Groepsfoto ({t.get('KLAS:' + klas, 0)})")
            for l in ll:
                n = t.get(l.id, 0)
                self.boom.insert(k, "end", iid=l.id, text=f"{l.volledige_naam}  ({n})",
                                 tags=("waarschuwing",) if not n else ())
        self.boom.insert("", "end", iid="@kaartjes", text=f"Naamkaartjes ({t.get(KAARTJE, 0)})")
        self.boom.insert("", "end", iid="@weg", text=f"Mislukt / weg ({t.get(WEG, 0)})")
        self.boom.insert("", "end", iid="@alles", text=f"Alle foto's op volgorde ({len(p.fotos)})")
        self._vul_doelen()
        if oud and self.boom.exists(oud):
            self.boom.selection_set(oud)
            self.boom.see(oud)

    def _vul_doelen(self):
        p = self.project
        self.doelen = {}
        for klas in p.klassen():
            self.doelen[f"{klas} – Groepsfoto"] = f"KLAS:{klas}"
        for l in p.leerlingen_gesorteerd():
            self.doelen[f"{l.klas} – {l.volledige_naam} ({l.id})"] = l.id
        self.cb_doel.configure(values=list(self.doelen))

    def _filter_doelen(self, e):
        if e.keysym in ("Return", "Up", "Down", "Escape"):
            return
        q = self.var_doel.get().lower()
        self.cb_doel.configure(values=[k for k in self.doelen if q in k.lower()] or list(self.doelen))

    def _fotos_voor_knoop(self, iid):
        p = self.project
        if iid == "@los":
            return p.los(), "Losse foto's: niet bij een kind (bv. foto's vóór het eerste kaartje)"
        if iid == "@kaartjes":
            return p.fotos_van(KAARTJE), "Foto's van naamkaartjes (worden niet geëxporteerd)"
        if iid == "@weg":
            return p.fotos_van(WEG), "Mislukte foto's (worden niet geëxporteerd)"
        if iid == "@alles":
            return list(p.fotos), "Alle foto's op volgorde van opname (met het kind erbij)"
        if iid == "@onbekend":
            return p.onbekende_kaartjes(), ("Kaartjes van kinderen die niet (meer) in de lijst staan. "
                                            "Foto's daarna staan bij 'Losse foto's'")
        if iid == "@kwijt":
            return p.ontbrekende_originelen(), ("Deze originelen zijn verplaatst of verwijderd. "
                                                "Sluit de schijf of kaart weer aan")
        if iid in ("@zonder", "@verdacht") or iid.startswith("k:"):
            return None, ""
        if iid.startswith(("z:", "v:")):
            iid = iid[2:]
        return p.fotos_van(iid), self.doel_naam(iid)

    def toon_knoop(self):
        sel = self.boom.selection()
        if not sel:
            return
        fotos, titel = self._fotos_voor_knoop(sel[0])
        if fotos is None:
            return
        self.lbl_knoop.configure(text=f"{titel}  –  {len(fotos)} foto's")
        self.raster.toon_doel = self._kort_doel if sel[0] in ("@alles", "@kwijt") else None
        self.raster.toon(fotos)
        lid = sel[0][2:] if sel[0].startswith(("v:", "z:")) else sel[0]
        if lid in self.project.leerlingen or lid.startswith("KLAS:"):
            naam = next((k for k, v in self.doelen.items() if v == lid), "")
            self.var_doel.set(naam)

    def _kort_doel(self, f):
        if f.toegewezen in (GEEN, WEG, KAARTJE):
            return {GEEN: "— los —", WEG: "mislukt", KAARTJE: ""}[f.toegewezen]
        l = self.project.leerlingen.get(f.toegewezen)
        return l.volledige_naam[:24] if l else f.toegewezen.replace("KLAS:", "Groep: ")[:24]

    def _selectie_veranderd(self):
        n = len(self.raster.geselecteerd)
        self.lbl_sel.configure(text=f"{n} geselecteerd" if n else "")

    def wijs_toe(self):
        doel = self.doelen.get(self.var_doel.get())
        if not doel:
            messagebox.showwarning(APPNAAM, "Kies eerst een kind of groepsfoto in de lijst 'Toewijzen aan'.")
            return
        self._wijs(doel)

    def wijs_toe_vanaf(self):
        """Kaartje niet herkend? Kies de eerste foto van het juiste kind: die en alle foto's erna
        (tot het volgende kaartje) gaan naar dat kind."""
        doel = self.doelen.get(self.var_doel.get())
        fotos = self.raster.selectie()
        if len(fotos) != 1 or not doel:
            messagebox.showinfo(APPNAAM, "Selecteer precies één foto (de eerste foto van het juiste kind) "
                                         "en kies bij 'Toewijzen aan' het juiste kind.\n\n"
                                         "Die foto en alle foto's erna, tot het volgende kaartje, "
                                         "gaan dan naar dat kind.")
            return
        n = self.project.wijs_toe_vanaf(fotos[0], doel)
        self._na_wijziging()
        self.status.configure(text=f"{n} foto's toegewezen aan {self.doel_naam(doel)}")

    def _wijs(self, doel):
        fotos = self.raster.selectie()
        if not fotos:
            messagebox.showinfo(APPNAAM, "Selecteer eerst één of meer foto's.")
            return
        self.project.wijs_toe(fotos, doel)
        self._na_wijziging()

    def favoriet(self):
        fotos = self.raster.selectie()
        nieuw = not all(f.favoriet for f in fotos)
        for f in fotos:
            f.favoriet = nieuw
        self.opslaan()
        self.raster.teken()

    def herstel_auto(self):
        fotos = self.raster.selectie()
        if not fotos:
            messagebox.showinfo(APPNAAM, "Selecteer eerst de foto's die weer automatisch moeten worden ingedeeld.")
            return
        for f in fotos:
            f.handmatig = False
        self.project.wijs_automatisch_toe()
        self._na_wijziging()

    def _na_wijziging(self):
        self.opslaan()
        self.ververs()
        self.toon_knoop()

    def voorbeeld(self, fotos, i):
        Voorbeeld(self, fotos, i)


def main():
    if sys.platform.startswith("win"):
        try:
            from ctypes import windll
            windll.shcore.SetProcessDpiAwareness(1)   # scherpe weergave op hoge-resolutie schermen
        except Exception:
            pass
    root = tk.Tk()
    App(root)
    root.mainloop()


if __name__ == "__main__":
    main()
