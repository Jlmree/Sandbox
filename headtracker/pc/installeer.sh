#!/usr/bin/env bash
# Installeert opentrack en het doorgeefprogramma voor de headtracker op Linux Mint / Ubuntu.
# Gebruik: bash installeer.sh [--flightgear]      Verwijderen: bash installeer.sh --verwijder
set -euo pipefail
WEB="https://raw.githubusercontent.com/Jlmree/Sandbox/main/headtracker/pc"
VERSIE="opentrack-2026.1.0"
COMMIT="03eff3d85f8ddb02c13429a09fa836c24ff27f75"
MAP="$HOME/.local/share/headtracker"
BIN="$HOME/.local/bin"
MENU="$HOME/.local/share/applications"
CONF="${XDG_CONFIG_HOME:-$HOME/.config}"

zeg() { printf '\n\033[1m%s\033[0m\n' "$*"; }
stop() { printf '\nGestopt: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || [ "${HEADTRACKER_TEST:-}" = 1 ] || stop "start dit script zonder sudo; het vraagt zelf om je wachtwoord."

if [ "${1:-}" = "--verwijder" ]; then
  rm -rf "$MAP" "$BIN/headtracker" "$MENU/headtracker.desktop"
  echo "Verwijderd. Je opentrack-instellingen staan nog in $CONF/opentrack-2.3."
  exit 0
fi

command -v apt-get >/dev/null || stop "dit script werkt alleen op Linux Mint, Ubuntu en Debian."

zeg "1/4  Pakketten installeren (hier vraagt je computer om je wachtwoord)"
sudo apt-get update
sudo apt-get install -y build-essential cmake git ninja-build wget python3 python3-serial \
  qt6-base-dev qt6-base-private-dev qt6-tools-dev qt6-tools-dev-tools qt6-l10n-tools \
  libgl-dev libopencv-dev libevdev-dev
if apt-cache show libproc2-dev >/dev/null 2>&1; then sudo apt-get install -y libproc2-dev
else sudo apt-get install -y libprocps-dev; fi

zeg "2/4  Opentrack ophalen en bouwen (ongeveer 5 tot 15 minuten)"
if [ "$(cat "$MAP/versie" 2>/dev/null || true)" = "$COMMIT" ]; then
  echo "Opentrack is al geïnstalleerd."
else
  mkdir -p "$MAP"
  BOUW="$(mktemp -d)"
  trap 'rm -rf "$BOUW"' EXIT
  git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$VERSIE" https://github.com/opentrack/opentrack "$BOUW/src"
  [ "$(git -C "$BOUW/src" rev-parse HEAD)" = "$COMMIT" ] || stop "de opentrack-code is anders dan verwacht."
  cmake -S "$BOUW/src" -B "$BOUW/b" -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$MAP/opentrack" >"$BOUW/log" 2>&1 \
    || { tail -30 "$BOUW/log"; stop "het voorbereiden van de bouw is mislukt."; }
  ninja -C "$BOUW/b" install || stop "het bouwen is mislukt; stuur de laatste regels hierboven naar Claude."
  echo "$COMMIT" > "$MAP/versie"
fi

zeg "3/4  Doorgeefprogramma en instellingen"
mkdir -p "$MAP" "$BIN" "$MENU" "$CONF/opentrack-2.3"
haal() { if [ -n "${HEADTRACKER_BRON:-}" ]; then cp "$HEADTRACKER_BRON/$1" "$2"; else wget -qO "$2" "$WEB/$1" || stop "downloaden van $1 is mislukt."; fi; }
haal brug.py "$MAP/brug.py"
haal profiel/flightgear-headtracker.xml "$MAP/headtracker.xml"
DOCS="$(xdg-user-dir DOCUMENTS 2>/dev/null || true)"
PROFIELEN="$CONF/opentrack-2.3"
[ -n "$DOCS" ] && [ -d "$DOCS/opentrack-2.3" ] && PROFIELEN="$DOCS/opentrack-2.3"
[ -f "$PROFIELEN/headtracker.ini" ] || haal profiel/headtracker.ini "$PROFIELEN/headtracker.ini"
[ -f "$CONF/opentrack-2.3.conf" ] || printf '[General]\nsettings-filename=headtracker.ini\n' > "$CONF/opentrack-2.3.conf"

cat > "$BIN/headtracker" <<'EOF'
#!/usr/bin/env bash
# Start het doorgeefprogramma en opentrack samen. Opties (--via usb, --via wifi, ...) gaan naar het doorgeefprogramma.
M="$HOME/.local/share/headtracker"
/usr/bin/python3 "$M/brug.py" "$@" <&0 &
BRUG=$!
trap 'kill $BRUG 2>/dev/null' EXIT
"$M/opentrack/bin/opentrack" 2>/dev/null </dev/null
EOF
chmod +x "$BIN/headtracker"
cat > "$MENU/headtracker.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Headtracker
Comment=Hoofdbeweging van de ESP32 naar je vliegsimulator
Exec=$BIN/headtracker
Icon=input-gaming
Terminal=true
Categories=Game;
EOF

if [ "${1:-}" = "--flightgear" ]; then
  zeg "      FlightGear installeren (grote download)"
  sudo apt-get install -y flightgear
  FG="$(dpkg -L flightgear-data-base 2>/dev/null | grep -m1 '/Protocol$' || true)"
  [ -n "$FG" ] || stop "de Protocol-map van FlightGear is niet gevonden."
  sudo cp "$MAP/headtracker.xml" "$FG/headtracker.xml"
  cat > "$MENU/flightgear-headtracker.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=FlightGear met headtracker
Exec=fgfs --launcher --generic=socket,in,50,localhost,5542,udp,headtracker
Icon=flightgear
Categories=Game;
EOF
fi

zeg "4/4  Toegang tot de USB-poort"
if id -nG "$(id -un)" | grep -qw dialout; then echo "In orde."; HERSTART=0
else sudo usermod -aG dialout "$(id -un)"; HERSTART=1; fi

zeg "Klaar. Open 'Headtracker' in het menu en klik in opentrack op Start."
if [ "$HERSTART" = 1 ]; then echo "Start eerst je computer opnieuw op; daarna werkt de USB-poort."; fi
