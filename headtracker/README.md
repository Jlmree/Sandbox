# Headtracker (testversie)

ESP32 + MPU-6050 (GY-521) als headtracker voor vliegsimulators. Installeren en testen: https://jlmree.github.io/Sandbox/headtracker/

Aansluiten: VCC–3V3, GND–GND, SCL–G22, SDA–G21.

- `headtracker/` – firmware. `houding.h` bevat het rekenwerk (los van Arduino).
- `test/` – simulatie: `g++ -std=c++17 -O2 headtracker/test/test.cpp -o /tmp/test && /tmp/test`
- `firmware/` – gebouwd door GitHub Actions, niet met de hand wijzigen.

De ESP32 stuurt via USB (115200 baud) 50x per seconde een JSON-regel met yaw, pitch en roll in graden.
Opdrachten: `c` = centreren, `k` = montage inleren (daarna omlaag knikken).

De sensor heeft geen kompas, dus links/rechts kan langzaam verlopen. Ligt hij stil, dan corrigeert de software het nulpunt.

Volgende stap: gegevens via wifi (UDP) naar opentrack op Linux.
