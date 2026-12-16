#!/usr/bin/env python3
"""
px4i_print.py - Print afbeeldingen en (PDF-)transportlabels op een Intermec PX6i of PX4i.

Werking: afbeelding/PDF -> zwart-wit bitmap op printerresolutie -> 1-bit PCX ->
Direct Protocol (IMAGE LOAD + PRIMAGE + PRINTFEED) -> printer via netwerk, USB of serieel.

Vereist: Python 3, Pillow (sudo apt install python3-pil)
Voor PDF: pdftoppm (sudo apt install poppler-utils) of PyMuPDF.
Serieel (optioneel): pyserial (sudo apt install python3-serial)

Voorbeelden:
  # Transportlabel (PDF, 4x6 inch / 102x152 mm) via netwerk
  ./px4i_print.py label.pdf --host 192.168.1.50 --width 102 --height 152

  # Foto/logo met dithering via USB
  ./px4i_print.py foto.jpg --device /dev/usb/lp0 --dither

  # Niets versturen, alleen de printdata en een preview opslaan
  ./px4i_print.py label.pdf --out job.prn --preview preview.png
"""
import argparse
import io
import os
import shutil
import socket
import struct
import subprocess
import sys
import tempfile

from PIL import Image, ImageOps

MM_PER_INCH = 25.4
IMG_NAME = "CLAUDEIMG.1"  # .1 = geschikt voor printrichting DIR 1 en 3


# ---------------------------------------------------------------- inlezen
def load_pages(path, dpi, page=None):
    """Geeft een lijst PIL-afbeeldingen terug (een per pagina)."""
    if path.lower().endswith(".pdf"):
        return render_pdf(path, dpi, page)
    img = Image.open(path)
    img.load()
    return [img]


def render_pdf(path, dpi, page=None):
    if shutil.which("pdftoppm"):
        with tempfile.TemporaryDirectory() as tmp:
            cmd = ["pdftoppm", "-r", str(dpi), "-gray", "-png"]
            if page:
                cmd += ["-f", str(page), "-l", str(page)]
            cmd += [path, os.path.join(tmp, "p")]
            subprocess.run(cmd, check=True)
            files = sorted(f for f in os.listdir(tmp) if f.endswith(".png"))
            pages = []
            for f in files:
                im = Image.open(os.path.join(tmp, f))
                im.load()
                pages.append(im)
            return pages
    try:
        import fitz  # PyMuPDF
    except ImportError:
        sys.exit("Voor PDF is pdftoppm nodig: sudo apt install poppler-utils")
    doc = fitz.open(path)
    idx = [page - 1] if page else range(len(doc))
    out = []
    for i in idx:
        pix = doc[i].get_pixmap(dpi=dpi, colorspace=fitz.csGRAY)
        out.append(Image.open(io.BytesIO(pix.tobytes("png"))))
    return out


# ---------------------------------------------------------------- beeldbewerking
def autocrop(img, threshold=250, margin=4):
    """Snijdt witte randen weg (handig voor A4-PDF's met een label erop)."""
    gray = img.convert("L")
    mask = gray.point(lambda v: 255 if v < threshold else 0)
    box = mask.getbbox()
    if not box:
        return img
    l, t, r, b = box
    return img.crop((max(0, l - margin), max(0, t - margin),
                     min(img.width, r + margin), min(img.height, b + margin)))


def prepare(img, label_w, label_h, rotate, crop, dither, threshold):
    """Schaal en converteer naar 1-bit, precies label_w x label_h pixels."""
    if img.mode in ("RGBA", "LA", "P"):
        bg = Image.new("RGB", img.size, "white")
        img = img.convert("RGBA")
        bg.paste(img, mask=img.split()[-1])
        img = bg
    img = img.convert("L")
    if crop:
        img = autocrop(img)

    if rotate == "auto":
        # Draai als de oriëntatie van afbeelding en label niet overeenkomt
        if (img.width > img.height) != (label_w > label_h):
            img = img.rotate(90, expand=True)
    elif rotate in ("90", "180", "270"):
        img = img.rotate(int(rotate), expand=True)

    img = ImageOps.contain(img, (label_w, label_h), Image.LANCZOS)
    canvas = Image.new("L", (label_w, label_h), 255)
    canvas.paste(img, ((label_w - img.width) // 2, (label_h - img.height) // 2))

    if dither:
        return canvas.convert("1")  # Floyd-Steinberg, mooi voor foto's
    # Harde drempel: scherpste barcodes en tekst
    return canvas.point(lambda v: 255 if v >= threshold else 0, mode="1")


# ---------------------------------------------------------------- PCX-encoder
def to_pcx(img1, dpi):
    """1-bit PIL-afbeelding -> PCX (versie 5, RLE). Bit 1 = wit, 0 = zwart."""
    w, h = img1.size
    bpl = (w + 7) // 8
    if bpl % 2:
        bpl += 1  # PCX eist een even aantal bytes per regel
    raw = img1.tobytes()  # 1 = wit, regels opgevuld tot hele bytes
    src_bpl = (w + 7) // 8

    palette = bytes([0, 0, 0, 255, 255, 255]) + bytes(42)
    header = struct.pack(
        "<BBBBHHHHHH48sBBHHHH54s",
        0x0A, 5, 1, 1,
        0, 0, w - 1, h - 1,
        dpi, dpi,
        palette,
        0, 1, bpl, 1, 0, 0,
        bytes(54),
    )
    assert len(header) == 128

    out = bytearray(header)
    pad_bits = bpl * 8 - w
    for y in range(h):
        line = bytearray(raw[y * src_bpl:(y + 1) * src_bpl])
        # opvulbits rechts wit maken
        if w % 8:
            line[-1] |= (1 << (8 - w % 8)) - 1
        line += b"\xff" * (bpl - src_bpl)
        i = 0
        while i < bpl:
            b = line[i]
            run = 1
            while i + run < bpl and line[i + run] == b and run < 63:
                run += 1
            if run > 1 or b >= 0xC0:
                out += bytes([0xC0 | run, b])
            else:
                out.append(b)
            i += run
    _ = pad_bits
    return bytes(out)


# ---------------------------------------------------------------- Direct Protocol
def build_job(pcx, copies=1, x=0, y=0):
    """Maakt de Direct Protocol-opdracht voor een label."""
    nl = b"\r\n"
    job = bytearray()
    job += b"INPUT ON" + nl                       # schakel van Fingerprint naar Direct Protocol
    job += b"VERBON" + nl
    job += f'IMAGE KILL "{IMG_NAME}"'.encode() + nl  # oude versie weg (fout negeren mag)
    # Alleen CR hier: een extra LF zou als eerste databyte van de PCX kunnen worden gelezen
    job += f'IMAGE LOAD "{IMG_NAME}",{len(pcx)},""'.encode() + b"\r"
    job += pcx
    job += nl
    job += b"CLL" + nl                             # wis eventuele vorige layout
    job += f"PRPOS {x},{y}".encode() + nl
    job += b"DIR 1" + nl
    job += b"ALIGN 1" + nl                         # linksonder van de afbeelding op PRPOS
    job += f'PRIMAGE "{IMG_NAME}"'.encode() + nl
    job += f"PRINTFEED {copies}".encode() + nl
    return bytes(job)


# ---------------------------------------------------------------- versturen
def send_tcp(data, host, port=9100, timeout=30):
    with socket.create_connection((host, port), timeout=timeout) as s:
        s.sendall(data)


def send_device(data, device):
    with open(device, "wb") as f:
        f.write(data)


def send_serial(data, port, baud):
    try:
        import serial
    except ImportError:
        sys.exit("Installeer pyserial: sudo apt install python3-serial")
    with serial.Serial(port, baud, timeout=10, rtscts=True) as s:
        s.write(data)
        s.flush()


# ---------------------------------------------------------------- webserver (telefoon)
PAGE = """<!doctype html><html lang="nl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>PX4i printen</title><style>
body{font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:16px;background:#f4f4f2}
h1{font-size:1.4em}label{display:block;margin:12px 0 4px;font-weight:600}
input,select,button{width:100%;padding:12px;font-size:1em;border-radius:8px;border:1px solid #bbb;box-sizing:border-box}
.row{display:flex;gap:8px}.row>div{flex:1}
button{background:#1d4e89;color:#fff;border:0;margin-top:20px;font-weight:600}
.msg{padding:12px;border-radius:8px;background:#e3f1e3;margin:12px 0}.err{background:#f6dede}
</style></head><body><h1>&#128424; PX4i printen</h1>{msg}
<form method="post" enctype="multipart/form-data">
<label>Bestand (PDF of afbeelding)</label>
<input type="file" name="file" accept="application/pdf,image/*" required>
<label>Labelformaat</label><select name="size">
<option value="102x152">102 x 152 mm (4x6&quot;, transportlabel)</option>
<option value="102x76">102 x 76 mm</option><option value="102x51">102 x 51 mm</option>
<option value="100x150">100 x 150 mm</option><option value="custom">Eigen formaat &darr;</option></select>
<div class="row"><div><label>Breedte mm</label><input name="w" type="number" value="102"></div>
<div><label>Lengte mm</label><input name="h" type="number" value="152"></div></div>
<label>Soort</label><select name="mode">
<option value="label">Label / barcode (scherp)</option><option value="photo">Foto / afbeelding (dithering)</option></select>
<label>Aantal</label><input name="copies" type="number" value="1" min="1" max="99">
<button>Printen</button></form></body></html>"""


def serve(args, send):
    from email.parser import BytesParser
    from email.policy import default as email_policy
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    class H(BaseHTTPRequestHandler):
        def page(self, msg="", err=False):
            box = f'<div class="msg{" err" if err else ""}">{msg}</div>' if msg else ""
            body = PAGE.replace("{msg}", box).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            self.page()

        def do_POST(self):
            try:
                n = int(self.headers.get("Content-Length", 0))
                if n > 30 * 1024 * 1024:
                    raise ValueError("bestand te groot (max 30 MB)")
                raw = (b"Content-Type: " + self.headers["Content-Type"].encode()
                       + b"\r\n\r\n" + self.rfile.read(n))
                msg = BytesParser(policy=email_policy).parsebytes(raw)
                fields, fdata, fname = {}, None, ""
                for part in msg.iter_parts():
                    name = part.get_param("name", header="content-disposition")
                    if name == "file":
                        fdata, fname = part.get_payload(decode=True), part.get_filename() or ""
                    else:
                        fields[name] = part.get_content().strip()
                if not fdata:
                    raise ValueError("geen bestand ontvangen")
                size = fields.get("size", "102x152")
                if size == "custom":
                    w, h = float(fields["w"]), float(fields["h"])
                else:
                    w, h = map(float, size.split("x"))
                copies = max(1, min(99, int(fields.get("copies", "1") or 1)))
                ext = ".pdf" if fdata[:4] == b"%PDF" else os.path.splitext(fname)[1] or ".png"
                with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tf:
                    tf.write(fdata)
                    tmp = tf.name
                try:
                    data, count = make_jobs([tmp], w, h, args.dpi, "auto", True,
                                            fields.get("mode") == "photo", args.threshold,
                                            None, copies, 0, 0)
                finally:
                    os.unlink(tmp)
                send(data)
                self.page(f"&#10003; {count} label(s) naar de printer gestuurd ({fname}).")
            except Exception as e:  # toon fout op de telefoon
                self.page(f"Fout: {e}", err=True)

        def log_message(self, fmt, *a):
            print("[web]", fmt % a)

    srv = ThreadingHTTPServer(("0.0.0.0", args.serve), H)
    ip = local_ip()
    print(f"Open op je telefoon: http://{ip}:{args.serve}   (Ctrl+C om te stoppen)")
    srv.serve_forever()


def local_ip():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def make_jobs(files, width, height, dpi, rotate, crop, dither, threshold,
              page, copies, ox, oy, preview=None):
    label_w = round(width / MM_PER_INCH * dpi)
    label_h = round(height / MM_PER_INCH * dpi)
    max_w = {203: 1340, 300: 1977, 406: 1977}[dpi]  # PX6i: max. 167,4 mm printbreedte (PX4i: ~104 mm)
    if label_w > max_w:
        print(f"Let op: breedte {label_w} dots > max {max_w}, wordt begrensd.")
        label_w = max_w
    jobs, n = bytearray(), 0
    for path in files:
        for img in load_pages(path, dpi, page):
            n += 1
            bw = prepare(img, label_w, label_h, rotate, crop, dither, threshold)
            if preview:
                root, ext = os.path.splitext(preview)
                bw.save(preview if n == 1 else f"{root}_{n}{ext or '.png'}")
            pcx = to_pcx(bw, dpi)
            jobs += build_job(pcx, copies, ox, oy)
            print(f"[{n}] {os.path.basename(path)} -> {label_w}x{label_h} dots, {len(pcx)} bytes PCX")
    return bytes(jobs), n


# ---------------------------------------------------------------- main
def main():
    p = argparse.ArgumentParser(description="Print afbeeldingen/PDF-labels op een Intermec PX6i/PX4i")
    p.add_argument("files", nargs="*", help="PNG/JPG/BMP/GIF/PDF-bestanden")
    p.add_argument("--serve", type=int, metavar="POORT",
                   help="start webpagina voor printen vanaf je telefoon, bijv. --serve 8080")
    p.add_argument("--width", type=float, default=102, help="labelbreedte in mm (standaard 102)")
    p.add_argument("--height", type=float, default=152, help="labellengte in mm (standaard 152)")
    p.add_argument("--dpi", type=int, default=203, choices=[203, 300, 406],
                   help="printerresolutie (zie testlabel van de printer)")
    p.add_argument("--rotate", default="auto", choices=["auto", "0", "90", "180", "270"])
    p.add_argument("--no-crop", action="store_true", help="witte randen niet wegsnijden")
    p.add_argument("--dither", action="store_true", help="dithering (foto's); standaard harde drempel")
    p.add_argument("--threshold", type=int, default=160, help="drempel 0-255 (standaard 160)")
    p.add_argument("--page", type=int, help="alleen deze PDF-pagina")
    p.add_argument("--copies", type=int, default=1)
    p.add_argument("--offset-x", type=int, default=0, help="verschuiving in dots")
    p.add_argument("--offset-y", type=int, default=0, help="verschuiving in dots")

    t = p.add_argument_group("verbinding (kies er één)")
    t.add_argument("--host", help="IP-adres van de printer (poort 9100)")
    t.add_argument("--port", type=int, default=9100)
    t.add_argument("--device", help="USB-apparaat, bijv. /dev/usb/lp0")
    t.add_argument("--serial", help="seriële poort, bijv. /dev/ttyUSB0")
    t.add_argument("--baud", type=int, default=9600)
    t.add_argument("--out", help="schrijf printdata naar dit bestand i.p.v. versturen")
    p.add_argument("--preview", help="sla de 1-bit afbeelding op als PNG (bij meerdere: _1, _2...)")
    a = p.parse_args()

    def send(data):
        if a.host:
            send_tcp(data, a.host, a.port)
        elif a.device:
            send_device(data, a.device)
        elif a.serial:
            send_serial(data, a.serial, a.baud)
        elif a.out:
            with open(a.out, "ab") as f:
                f.write(data)

    if a.serve:
        if not (a.host or a.device or a.serial or a.out):
            p.error("geef bij --serve ook --host, --device of --serial op")
        serve(a, send)
        return
    if not a.files:
        p.error("geef een of meer bestanden op (of gebruik --serve)")
    if not (a.host or a.device or a.serial or a.out or a.preview):
        p.error("geef --host, --device, --serial, --out of --preview op")

    jobs, n = make_jobs(a.files, a.width, a.height, a.dpi, a.rotate, not a.no_crop,
                        a.dither, a.threshold, a.page, a.copies, a.offset_x, a.offset_y,
                        a.preview)

    if a.out:
        with open(a.out, "wb") as f:
            f.write(jobs)
        print(f"Printdata opgeslagen in {a.out}")
    if a.host:
        send_tcp(jobs, a.host, a.port)
    elif a.device:
        send_device(jobs, a.device)
    elif a.serial:
        send_serial(jobs, a.serial, a.baud)
    if a.host or a.device or a.serial:
        print(f"{n} label(s) verstuurd.")


if __name__ == "__main__":
    main()
