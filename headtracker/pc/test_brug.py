"""Test driftcorrectie en de route ESP32 (nagebootst via wifi) -> brug -> opentrack-poort."""
import json, math, os, socket, struct, subprocess, sys, time
hier = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, hier)
from brug import Drift

def draai(f, sec, d):
    t = 0
    while t < sec:
        u = d.stap(f(t), t); t += 0.02
    return u

# sensor verloopt 6 graden per minuut, speler kijkt een half uur rustig vooruit
u = draai(lambda t: ((0.1 * t + 180) % 360) - 180, 1800, Drift()); print("na 30 min met 6 gr/min verloop:", round(u, 2)); assert abs(u) < 1
# 60 graden opzij blijven kijken mag niet worden weggecorrigeerd
u = draai(lambda t: 60 if t > 1 else 0, 120, Drift()); print("60 gr opzij, na 2 min:", round(u, 2)); assert abs(u - 60) < .1
# actief rondkijken met verloop: om de paar seconden opzij en terug
f = lambda t: 0.05 * t + (40 if t % 10 > 6 else 0)
d = Drift(); u = draai(f, 604, d); print("rondkijken met 3 gr/min verloop, na 10 min:", round(u, 2)); assert abs(u) < 2

esp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); esp.bind(("127.0.0.1", 4243)); esp.settimeout(5)
ot = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); ot.bind(("127.0.0.1", 4242)); ot.settimeout(5)
p = subprocess.Popen([sys.executable, os.path.join(hier, "brug.py"), "--via", "wifi", "--adres", "127.0.0.1"])
try:
    data, pc = esp.recvfrom(16); assert data == b"HT?"
    esp.sendto(b'{"t":"d","y":30.5,"p":-12.25,"r":4,"s":0,"k":0}\n', pc)
    pose = struct.unpack("<6d", ot.recv(48)); print("opentrack ontvangt:", pose)
    assert pose == (0, 0, 0, 30.5, -12.25, 4)
    berichten = [esp.recv(16) for _ in range(2)]; print("ESP32 ontvangt:", berichten); assert b"HT?c" in berichten
finally:
    p.terminate()
print("Alles goed")
