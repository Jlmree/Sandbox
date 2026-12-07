"""Snelle test: lijst -> kaartjes -> nepfoto's met QR -> scannen -> exporteren."""
import sys, tempfile, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import kern, qrcode
from PIL import Image, ImageFilter

tmp = Path(tempfile.mkdtemp())
p = kern.Project(tmp / "project")
n = p.importeer_leerlingen(Path(__file__).resolve().parent.parent / "voorbeeld_leerlingenlijst.xlsx")
assert n == 4, n
kern.maak_kaartjes_pdf(list(p.leerlingen.values()), tmp / "kaartjes.pdf", "Testschool")
fotos = tmp / "fotos"; fotos.mkdir()
t, i = 1765000000, 0
def foto(qr=None):
    global t, i
    im = Image.new("RGB", (4000, 3000), (130, 140, 150))
    if qr:
        q = qrcode.make(qr).get_image().convert("RGB").resize((500, 500), Image.NEAREST).rotate(7, expand=True, fillcolor=(255,)*3)
        im.paste(q, (1500, 1000)); im = im.filter(ImageFilter.GaussianBlur(2))
    ex = Image.Exif(); ex[306] = time.strftime("%Y:%m:%d %H:%M:%S", time.gmtime(t))
    im.save(fotos / f"IMG_{i:04d}.jpg", exif=ex); t += 5; i += 1
leerlingen = p.leerlingen_gesorteerd()
for l in leerlingen[:3]:
    foto(kern.qr_tekst_leerling(l.id)); foto(); foto()
r = p.scan_map(fotos)
assert r["kaartjes"] == 3, r
assert len(p.los()) == 0
assert [x.id for x in p.zonder_fotos()] == [leerlingen[3].id]
p.opslaan(); p = kern.Project.laden(p.map)
e = p.exporteer(tmp / "export")
assert e["gekopieerd"] == 6, e
print("SMOKE TEST OK", r, e)
