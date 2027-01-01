"""Test met echte sudo/PAM en de netwerkcode van de app. Als root, op een wegwerpmachine:
pakket geinstalleerd, gebruikers jan (geheim123, sudo) en piet, Telefoon.java gebouwd in /tmp/tk."""
import os, pty, re, select, signal, socket, subprocess, sys, time
NF = "/usr/bin/nfc-inloggen"; fouten = 0
env = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root", "TERM": "dumb"}
def dienst(**x):
    d = subprocess.Popen(["setpriv", "--reuid=nfc-inloggen", "--regid=nfc-inloggen", "--clear-groups", "/usr/lib/nfc-inloggen/dienst"],
                         env={**env, **x}, stdout=open("/tmp/dienst.log", "a"), stderr=subprocess.STDOUT); time.sleep(.8); return d
def tel(*a):
    return subprocess.run(["java", "-cp", "/tmp/tk", "Telefoon", *a], capture_output=True, text=True).stdout.strip()
def ok(naam, goed, extra=""):
    global fouten; fouten += not goed; print("OK  " if goed else "FOUT", naam, extra if not goed else "", flush=True)
class Pty:
    def __init__(s, *cmd, als="jan"):
        s.pid, s.fd = pty.fork()
        if s.pid == 0:
            if als: cmd = ("setpriv", "--reuid=" + als, "--regid=" + als, "--init-groups") + cmd
            os.execvpe(cmd[0], cmd, {**env, "LD_LIBRARY_PATH": "/tmp/mint/usr/lib/x86_64-linux-gnu"})
        s.uit = ""
    def wacht(s, tekst, t=25):
        eind = time.time() + t
        while tekst not in s.uit and time.time() < eind:
            if select.select([s.fd], [], [], .1)[0]:
                try: s.uit += os.read(s.fd, 4096).decode()
                except OSError: break
        return tekst in s.uit
    def typ(s, t): os.write(s.fd, t.encode())
    def weg(s):
        try: os.kill(s.pid, signal.SIGKILL)
        except OSError: pass
        os.waitpid(s.pid, 0); os.close(s.fd)
def sudo(ww, *na, t=25):
    """typt ww, voert na() uit, geeft (gelukt, uitvoer, seconden tot uitslag)"""
    p = Pty("sudo", "-k", "-p", "WW:", "sh", "-c", "echo GELUKT-$(id -u)"); p.wacht("WW:"); p.typ(ww + "\n"); t0 = time.time()
    for f in na: f(p)
    p.uit = p.uit.replace("WW:", "", 1)
    while "GELUKT-0" not in p.uit and "WW:" not in p.uit and time.time() - t0 < t: p.wacht("\n" if 0 else "GELUKT-0", .3)
    r = ("GELUKT-0" in p.uit, p.uit, time.time() - t0); p.weg(); return r
def cli(*a, als="jan"):
    return subprocess.run([NF, *a], env={**env, "SUDO_USER": als}, capture_output=True, text=True)
def koppel(als="jan", veld=()):
    k = subprocess.Popen([NF, "koppel"], env={**env, "SUDO_USER": als}, stdout=subprocess.PIPE, text=True)
    s = ""
    while not re.search(r"^ +(\w{4} \w{4} \w{4})$", s, re.M): s += k.stdout.readline()
    code = re.search(r"^ +(\w{4} \w{4} \w{4})$", s, re.M)[1]; return k, code

if os.path.exists("/var/lib/nfc-inloggen/staat.json"): os.unlink("/var/lib/nfc-inloggen/staat.json")
ok("zonder dienst werkt wachtwoord", sudo("geheim123")[0])
g, u, s = sudo(""); ok("zonder dienst: leeg = gewoon nee, snel", not g and s < 5, s)
d = dienst()
g, u, s = sudo(""); ok("niet gekoppeld: leeg = nee, zonder wachten", not g and s < 5, s)
ok("koppelen zonder pc-commando geweigerd", "niet gevonden" in tel("koppel", "AAAA BBBB CCCC") and "niet aan het koppelen" in tel("koppel", "AAAABBBBCCCC", "127.0.0.1"))
k, code = koppel()
ok("foute code geweigerd", "code klopt niet" in tel("koppel", "0000 0000 0000"))
r = tel("koppel", code.lower()); ok("koppelen, pc zelf gevonden", r.startswith("GEKOPPELD") and r.endswith("jan"), r)
k.wait(5); ok("pc meldt koppeling", "Testtelefoon" in k.stdout.read() and k.returncode == 0)
ok("code daarna onbruikbaar", "niet aan het koppelen" in tel("koppel", code, "127.0.0.1"))

ok("sudo met wachtwoord", sudo("geheim123")[0])
g, u, s = sudo("foutww"); ok("fout wachtwoord: nee, zonder op telefoon te wachten", not g and s < 5 and "Scan nu" not in u, (s, u))
g, u, s = sudo("", lambda p: (p.wacht("Scan nu"), setattr(p, "t", tel("akkoord")))); ok("Enter, dan scannen", g, u)
r = tel("akkoord"); ok("vooraf scannen: klaargezet", r == "OK klaargezet", r)
g, u, s = sudo(""); ok("scannen, dan Enter: meteen", g and s < 2 and "Scan nu" not in u, (s, u))
g, u, s = sudo(""); ok("goedkeuring geldt maar een keer", not g and s > 14, s)
ok("foute handtekening geweigerd", "weigerde" in tel("fout"))
ok("nieuw ip-adres: pc teruggevonden", tel("zoekakkoord") == "OK klaargezet")
ok("klaargezette goedkeuring niet bij fout wachtwoord", not sudo("foutww")[0]); sudo("")

# afluisteren en opnieuw afspelen
def regel(s, t): s.sendall(t.encode() + b"\n"); return s.makefile().readline().split()
import json, base64
st = json.load(open("/var/lib/nfc-inloggen/staat.json")); kid = list(st["telefoons"])[0]
priv = open("/root/namaaktelefoon").read().split()[2]
from cryptography.hazmat.primitives.serialization import load_der_private_key
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import hashes
key = load_der_private_key(base64.b64decode(priv), None)
c = socket.create_connection(("127.0.0.1", 47600)); n = regel(c, "HALLO 1")[3]
sig = base64.b64encode(key.sign(f"nfc-inloggen:1:akkoord\n{st['id']}\n{n}".encode(), ec.ECDSA(hashes.SHA256()))).decode()
ok("geldige handtekening werkt", regel(c, f"AKKOORD {kid} {sig}")[0] == "OK"); sudo("")
c = socket.create_connection(("127.0.0.1", 47600)); regel(c, "HALLO 1")
ok("opnieuw afspelen geweigerd", regel(c, f"AKKOORD {kid} {sig}")[0] == "FOUT")
for rommel in (b"\xff" * 5000 + b"\n", b"HALLO 1\nAKKOORD a b\n", b"HALLO 1\nKOPPEL x y z\n", b"HALLO 1\n\xff\xff \xff \xff\n", b"\n"):
    c = socket.create_connection(("127.0.0.1", 47600)); c.sendall(rommel); c.settimeout(3)
    try:
        while c.recv(999): pass
    except OSError: pass
open_ = [socket.create_connection(("127.0.0.1", 47600)) for _ in range(40)]; time.sleep(.3)
for o in open_: o.close()
time.sleep(.3); ok("dienst leeft nog na rommel en 40 verbindingen", tel("akkoord") == "OK klaargezet" and sudo("")[0])

# onderdelen
def helper(ww, scan=False):
    p = Pty("/tmp/mint/usr/lib/x86_64-linux-gnu/cinnamon-screensaver/cinnamon-screensaver-pam-helper")
    p.wacht("SET_PROMPT"); time.sleep(.3); p.typ(ww + "\n")
    if scan: p.wacht("Scan nu"); tel("akkoord")
    p.wacht("AUTH_SUCCESS", 6); u = p.uit; p.weg(); return u
ok("echte Mint-vergrendeling met wachtwoord", "AUTH_SUCCESS" in helper("geheim123"))
u = helper(""); ok("vergrendeling staat standaard uit", "Scan nu" not in u and "AUTH_SUCCESS" not in u, u)
cli("aan", "vergrendeling"); u = helper("", True); ok("vergrendeling met telefoon, als gewone gebruiker", "AUTH_SUCCESS" in u, u)
def pamt(dienst, ww, wie="jan"):
    p = Pty("pamtester", dienst, wie, "authenticate", als=None); p.wacht("assword:"); p.typ(ww + "\n")
    if p.wacht("Scan nu", 2): tel("akkoord")
    p.wacht("success", 6); r = "successfully auth" in p.uit; p.weg(); return r
ok("inlogscherm staat standaard uit", not pamt("lightdm", "")); cli("aan", "inlogscherm")
ok("inlogscherm met telefoon", pamt("lightdm", "")); ok("inlogscherm met wachtwoord", pamt("lightdm", "geheim123"))
ok("andere gebruiker piet niet met telefoon van jan", not pamt("lightdm", "", "piet"))
ok("andere diensten (ssh) nooit", not pamt("other", ""))
t = subprocess.Popen([NF, "test"], env={**env, "SUDO_USER": "jan"}, stdout=subprocess.PIPE, text=True); t.stdout.readline(); tel("akkoord")
ok("testcommando", "Gelukt" in t.stdout.read())

# afgebroken sudo mag een goedkeuring niet opeten
p = Pty("sudo", "-k", "-p", "WW:", "true"); p.wacht("WW:"); p.typ("\n"); p.wacht("Scan nu"); p.typ("\x03"); time.sleep(1); p.weg(); time.sleep(.5)
r = tel("akkoord"); ok("na Ctrl+C telt de volgende scan gewoon", r == "OK klaargezet", r); sudo("")
# gewone gebruiker mag niets beheren of namens een ander vragen
x = subprocess.run(["setpriv", "--reuid=piet", "--regid=piet", "--clear-groups", "python3", "-c", """
import socket,json
def v(**b):
    s=socket.socket(socket.AF_UNIX); s.connect('/run/nfc-inloggen/pam.sock'); s.sendall(json.dumps(b).encode()+b'\\n'); print(s.makefile().readline().strip())
v(cmd='koppel',gebruiker='piet'); v(cmd='zet',groep='sudo',aan=True); v(cmd='pam',dienst='sudo',gebruiker='jan')"""], capture_output=True, text=True).stdout
ok("gewone gebruiker kan niet koppelen, instellen of voor een ander vragen", x.count("alleen-root") == 2 and '"nee"' in x, x)
# te vaak fout
k, code = koppel()
for _ in range(5): tel("koppel", "000000000000", "127.0.0.1")
k.wait(5); ok("na 5 foute codes stopt koppelen", k.returncode == 1 and "niet aan het koppelen" in tel("koppel", code, "127.0.0.1"))
d.terminate(); d.wait(); d = dienst(NFCI_GELDIG="2")
ok("koppeling blijft na herstart", tel("akkoord") == "OK klaargezet"); time.sleep(2.2)
g, u, s = sudo(""); ok("verlopen goedkeuring telt niet", not g)
s = cli("status").stdout; kid = re.search(r"^  (\w{8})  Test", s, re.M)[1]; print(s)
cli("vergeet", kid); ok("vergeten telefoon geweigerd", "kent deze telefoon niet" in tel("akkoord"))
os.kill(d.pid, signal.SIGSTOP); g, u, t = sudo("geheim123"); ok("vastgelopen dienst: wachtwoord werkt", g and t < 2)
os.kill(d.pid, signal.SIGCONT); d.terminate(); d.wait()
print("FOUTEN:", fouten); sys.exit(bool(fouten))
