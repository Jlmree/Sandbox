#!/usr/bin/env python3
"""Geeft de hoofdbeweging van de ESP32 (USB of wifi) door aan opentrack (UDP 127.0.0.1:4242)."""
import argparse, json, math, socket, struct, sys, threading, time

OPENTRACK = ("127.0.0.1", 4242)
ESP_POORT = 4243
USB_CHIPS = {(0x10C4, 0xEA60), (0x1A86, 0x7523), (0x1A86, 0x55D4), (0x0403, 0x6001)}


def hoek(a):
    return (a + 180) % 360 - 180


class Drift:
    """Haalt langzaam verloop links/rechts weg.

    Kijk je rustig en ongeveer vooruit, dan schuift het midden heel langzaam mee.
    Dat is sneller dan de sensor verloopt, maar te langzaam om op te merken.
    """

    def __init__(self, bereik=12.0, snelheid=0.4, rust=1.5):
        self.bereik, self.snelheid, self.rust = bereik, snelheid, rust
        self.midden = 0.0
        self.reset()

    def reset(self):
        self.midden, self.stil_sinds, self.anker, self.vorige = 0.0, None, None, None

    def stap(self, yaw, t):
        dt = min(t - self.vorige, 0.1) if self.vorige is not None else 0.0
        self.vorige = t
        if self.anker is None or abs(hoek(yaw - self.anker)) > 1.5:
            self.anker, self.stil_sinds = yaw, t
        uit = hoek(yaw - self.midden)
        if t - self.stil_sinds > self.rust and abs(uit) < self.bereik:
            stap = min(abs(uit), self.snelheid * dt)
            self.midden = hoek(self.midden + math.copysign(stap, uit))
        return hoek(yaw - self.midden)


class Usb:
    naam = "USB"

    def __init__(self, poort):
        import serial
        s = serial.Serial()
        s.port, s.baudrate, s.timeout = poort, 115200, 0.2
        s.dtr = s.rts = False  # anders kan de ESP32 in resetstand blijven
        s.open()
        self.s, self.buf = s, b""

    def regels(self):
        self.buf += self.s.read(self.s.in_waiting or 1)
        *klaar, self.buf = self.buf.split(b"\n")
        self.buf = self.buf[-2000:]
        return klaar

    def centreer(self):
        self.s.write(b"c")

    def sluit(self):
        self.s.close()


class Wifi:
    naam = "wifi"

    def __init__(self, doel="255.255.255.255"):
        self.s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        self.s.settimeout(0.2)
        self.doel, self.geroepen = (doel, ESP_POORT), 0.0

    def regels(self):
        if time.monotonic() - self.geroepen > 1:
            self.geroepen = time.monotonic()
            try:
                self.s.sendto(b"HT?", self.doel)
            except OSError:
                pass  # even geen netwerk
        try:
            return self.s.recv(1024).split(b"\n")
        except socket.timeout:
            return []

    def centreer(self):
        self.s.sendto(b"HT?c", self.doel)

    def sluit(self):
        self.s.close()


def zoek_usb():
    try:
        from serial.tools import list_ports
    except ImportError:
        return None
    for p in list_ports.comports():
        if (p.vid, p.pid) in USB_CHIPS:
            return p.device
    return None


def verbind(a, gemeld):
    if a.via != "wifi":
        poort = a.poort or zoek_usb()
        if poort:
            try:
                return Usb(poort)
            except Exception as e:
                if gemeld.get("usb") != str(e):
                    gemeld["usb"] = str(e)
                    print(f"USB-poort {poort} gaat niet open: {e}\n"
                          "Sluit de testpagina in je browser. Geen rechten? Log opnieuw in na de installatie.", flush=True)
        if a.via == "usb":
            return None
    return Wifi(a.adres)


def luister_enter(wens):
    for _ in sys.stdin:
        wens.set()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--via", choices=["auto", "usb", "wifi"], default="auto", help="standaard: USB als die er is, anders wifi")
    ap.add_argument("--poort", help="USB-poort, bijvoorbeeld /dev/ttyUSB0")
    ap.add_argument("--adres", default="255.255.255.255", help="IP-adres van de ESP32 als automatisch vinden niet lukt")
    ap.add_argument("--geen-driftcorrectie", action="store_true")
    a = ap.parse_args()
    uit = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    drift, gemeld = Drift(), {}
    wens = threading.Event()  # centreren gevraagd
    threading.Thread(target=luister_enter, args=(wens,), daemon=True).start()
    eerste = True
    print("Headtracker zoeken…", flush=True)
    while True:
        bron = verbind(a, gemeld)
        if not bron:
            time.sleep(1)
            continue
        laatste, begin, actief, usb_check = time.monotonic(), time.monotonic(), False, time.monotonic()
        try:
            while True:
                for regel in bron.regels():
                    try:
                        m = json.loads(regel)
                    except ValueError:
                        continue
                    if not isinstance(m, dict):
                        continue
                    laatste = time.monotonic()
                    if m.get("t") == "ok" and m.get("wat") == "centreer":
                        drift.reset()
                    if m.get("t") == "info" and not m.get("sensor") and gemeld.get("sensor") != 1:
                        gemeld["sensor"] = 1
                        print("De ESP32 werkt, maar vindt de sensor niet. Controleer de draden.", flush=True)
                    if m.get("t") != "d":
                        continue
                    if not actief:
                        actief = True
                        gemeld.clear()
                        print(f"Verbonden via {bron.naam}. Centreren: kijk vooruit en druk hier op Enter, of kort op BOOT.", flush=True)
                        if eerste:
                            eerste = False
                            wens.set()
                    yaw = m["y"] if a.geen_driftcorrectie else drift.stap(m["y"], laatste)
                    uit.sendto(struct.pack("<6d", 0, 0, 0, yaw, m["p"], m["r"]), OPENTRACK)
                if actief and wens.is_set():
                    wens.clear()
                    bron.centreer()
                nu = time.monotonic()
                if nu - laatste > 5:
                    if actief:
                        print("Verbinding kwijt, opnieuw zoeken…", flush=True)
                    elif not gemeld.get("niets"):
                        gemeld["niets"] = 1
                        print("Nog geen headtracker gevonden. Sluit hem aan via USB, of controleer de wifi en stroom.", flush=True)
                    break
                # kabel erin gestoken terwijl we op wifi zitten: overstappen
                if a.via == "auto" and bron.naam == "wifi" and nu - usb_check > 3:
                    usb_check = nu
                    if zoek_usb() and "usb" not in gemeld:
                        break
        except OSError as e:
            print(f"Verbinding verbroken ({e}).", flush=True)
            time.sleep(1)
        finally:
            bron.sluit()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
