# Headtracker

ESP32 + MPU-6050 (GY-521) als headtracker voor vliegsimulators. Installeren en testen: https://jlmree.github.io/Sandbox/headtracker/

Aansluiten: VCC–3V3, GND–GND, SCL–G22, SDA–G21.

- `headtracker/` – firmware. `houding.h` bevat het rekenwerk (los van Arduino).
- `test/` – simulatie: `g++ -std=c++17 -O2 headtracker/test/test.cpp -o /tmp/test && /tmp/test`
- `firmware/` – gebouwd door GitHub Actions, niet met de hand wijzigen.

- `pc/` – `installeer.sh` (opentrack bouwen + instellen op Linux Mint), `brug.py` (USB/wifi -> opentrack) en het profiel.

## Koppelen op Linux

    wget -O /tmp/headtracker.sh https://raw.githubusercontent.com/Jlmree/Sandbox/main/headtracker/pc/installeer.sh
    bash /tmp/headtracker.sh                # met --flightgear erachter ook FlightGear

Daarna `headtracker` starten (menu of terminal) en in opentrack op Start klikken.
Opties: `--via usb`, `--via wifi`, `--adres <ip>`, `--geen-driftcorrectie`.

## Techniek

USB: 115200 baud, 50x per seconde een JSON-regel met yaw, pitch en roll in graden.
Wifi: de pc roept elke seconde `HT?` op UDP-poort 4243 (broadcast) en krijgt dezelfde regels terug.
Opdrachten: `c` = centreren, `k` = montage inleren (daarna omlaag knikken). Via USB ook `w<netwerk><tab><wachtwoord><enter>`.

De sensor heeft geen kompas, dus links/rechts verloopt langzaam. `brug.py` trekt het midden bij zolang je rustig
ongeveer vooruit kijkt. Positie (leunen, schuiven) kan deze sensor niet meten.
