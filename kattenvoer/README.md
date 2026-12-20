# Kattenvoer-weegschaal

Een weegschaal onder de voerton die een pushbericht op je telefoon stuurt als het kattenvoer bijna op is. Er is geen Home Assistant nodig: de ESP32 stuurt zelf meldingen via [ntfy](https://ntfy.sh).

## Wat hij doet

- Weegt elke 5 seconden. Een kat die even op de ton springt telt niet mee: hij meldt pas als de stand 30 minuten aanhoudend onder de grens zit.
- **Bijna op:** stuurt een melding met de resterende kilo's en het geschatte aantal dagen. Is de ton na 3 dagen nog steeds niet bijgevuld, dan volgt een herinnering.
- **Bijgevuld:** merkt dat de ton eraf is geweest en zwaarder terugkwam, en stuurt dan een bevestiging.
- **Weekoverzicht:** elke zondag om 10:00 de stand en het gemiddelde verbruik.
- **Tegen drift:**
  - Telkens als de ton van het plateau wordt getild, zet hij het nulpunt automatisch opnieuw.
  - Elke nacht controleert hij of het verbruik logisch is. Wordt de ton zwaarder zonder bijvullen, of verdwijnt er ineens veel meer dan normaal, dan krijg je de melding *Weegschaal controleren* in plaats van een vals alarm.
  - Reageert de sensor niet meer, dan krijg je ook een melding.
- **Webpagina** op `http://kattenvoer.local` (zelfde wifi). Daar zie je de stand en stel je alles in.

## Boodschappenlijst

| Wat | Ongeveer |
|---|---|
| ESP32-ontwikkelbord (DevKit V1 / WROOM-32) | € 6 |
| HX711-versterkermodule | € 2 |
| 4× weegcel 50 kg (half-brug, 3 draden), vaak als set met HX711 | € 5 |
| Dupont-kabeltjes of draad + soldeerbout | € 2 |
| USB-voeding 5 V + kabel (oude telefoonlader is goed) | – |
| 2 stijve plaatjes multiplex/MDF, maat van de tonbodem | – |
| 4 houders voor de weegcellen (printen: zoek op Printables naar *50kg load cell mount*) | – |

## Aansluiten

**HX711 → ESP32**

| HX711 | ESP32 |
|---|---|
| VCC | 3V3 |
| GND | GND |
| DT (DOUT) | GPIO 16 |
| SCK | GPIO 4 |

**4 weegcellen → HX711**

Leg de weegcellen in de vier hoeken: LB (links boven), RB (rechts boven), LO (links onder), RO (rechts onder). Elke cel heeft een middendraad, meestal rood, en twee buitendraden (wit en zwart).

> Controleer de middendraad met een multimeter: die meet ongeveer 1 kΩ naar beide andere draden. De twee buitendraden meten onderling ongeveer 2 kΩ. De kleuren verschillen per verkoper.

- Buitendraden met de buren verbinden:
  - LB-wit met RB-wit
  - RB-zwart met RO-zwart
  - RO-wit met LO-wit
  - LO-zwart met LB-zwart
- Middendraden naar de HX711:
  - LB-midden → **E+**
  - RO-midden → **E−**
  - RB-midden → **A+**
  - LO-midden → **A−**

Geeft de weegschaal negatieve waarden? Dat maakt niet uit: de kalibratie vangt dat op.

**Mechanisch:** de weegcellen komen tussen twee stijve platen te zitten. Het middelste deel van elke cel (het "bruggetje") moet vrij kunnen bewegen: alleen de buitenrand rust op de onderplaat en alleen het midden draagt de bovenplaat. Daarvoor zijn de geprinte houders bedoeld.

## Software op de ESP32 zetten

1. Installeer de [Arduino IDE](https://www.arduino.cc/en/software).
2. Voeg onder *Bestand → Voorkeuren → Extra board-URL's* deze URL toe:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
3. Installeer bij *Boards Manager* het pakket **esp32** van Espressif.
4. Installeer bij *Library Manager* de bibliotheek **HX711** van Bogdan Necula.
5. Open `kattenvoer/kattenvoer.ino`.
6. Kopieer `config.example.h` naar `config.h` en vul je wifi en een eigen ntfy-onderwerp in. `config.h` gaat niet mee naar GitHub.
7. Kies het board **ESP32 Dev Module** en de juiste poort, en klik op *Uploaden*.

## ntfy op je telefoon

1. Installeer de app **ntfy** uit de Play Store.
2. Tik op **+** en abonneer je op precies hetzelfde onderwerp als `NTFY_TOPIC` in `config.h`.

Maak het onderwerp lang en onvoorspelbaar: iedereen die het kent, kan de meldingen lezen.

## Instellen (eenmalig)

Open `http://kattenvoer.local` op je telefoon. Werkt dat niet, gebruik dan het IP-adres van de ESP32; dat zie je in de seriële monitor of in je router.

1. **Plateau leeg** → *Nulpunt zetten*.
2. Zet iets met een **bekend gewicht** op het plateau. Een fles met 5 liter water is ongeveer 5000 g; zwaarder kalibreert nauwkeuriger. Vul het gewicht in en kies *Kalibreren*.
3. Zet de **lege ton** erop → *Dit is de lege ton*.
4. Vul de ton.
5. Kies *Testmelding sturen* om te controleren of ntfy werkt.

De eerste 3 dagen leert hij het normale verbruik. Daarna krijg je ook een schatting van het aantal dagen dat het voer nog meegaat.

## Tips

- Zet de weegschaal op een plek zonder grote temperatuurschommelingen, dus liever niet in een koude schuur.
- Gebruik stijve platen: doorbuigend hout geeft meer drift dan de sensor zelf.
- Krijg je *Weegschaal controleren* zonder duidelijke reden? Til de ton er even een halve minuut af. Hij zet dan zelf het nulpunt opnieuw.
- Grens, weekdag en tijd van het overzicht kun je aanpassen in `config.h`. De grens kan ook via de webpagina.
