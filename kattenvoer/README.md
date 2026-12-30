# Kattenvoer-weegschaal

Een weegschaal onder de voerton die een pushbericht op je telefoon stuurt als het kattenvoer bijna op is. Er is geen Home Assistant nodig: de ESP32 stuurt zelf meldingen via [ntfy](https://ntfy.sh).

## Wat hij doet

- Weegt elke 5 seconden. Een kat die even op de ton springt telt niet mee: hij meldt pas als de stand 30 minuten aanhoudend onder de grens zit.
- **Bijna op:** stuurt een melding met de resterende kilo's en het geschatte aantal dagen. Is de ton na 3 dagen nog steeds niet bijgevuld, dan volgt een herinnering.
- **Bijgevuld:** merkt dat de ton eraf is geweest en zwaarder terugkwam, en stuurt dan een bevestiging.
- **Weekoverzicht:** elke zondag om 10:00 de stand en het gemiddelde verbruik.
- **Aanbiedingen:** een dagelijkse prijswaakhond zoekt de prijs van je kattenvoer op bij Nederlandse webshops (zie [`prijzen/`](prijzen/)). Bij een nieuwe aanbieding stuurt de weegschaal een pushbericht.
- **Tegen drift:**
  - Telkens als de ton van het plateau wordt getild, zet hij het nulpunt automatisch opnieuw.
  - Elke nacht controleert hij of het verbruik logisch is. Wordt de ton zwaarder zonder bijvullen, of verdwijnt er ineens veel meer dan normaal, dan krijg je de melding *Weegschaal controleren* in plaats van een vals alarm.
  - Reageert de sensor niet meer, dan krijg je ook een melding.
- **Dashboard** op `http://kattenvoer.local` (zelfde wifi): stand, wanneer de ton leeg is, verbruik per dag en maand (ook in euro's), wanneer er gevoerd wordt, kattenbezoek per kat, logboek, instellingen en updates. Voorbeeld met gesimuleerde gegevens: https://jlmree.github.io/Sandbox/kattenvoer/dashboard/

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

Ga in Chrome of Edge naar **https://jlmree.github.io/Sandbox/kattenvoer/**, sluit de ESP32 met USB aan en klik op *Installeren*. Je hebt geen Arduino IDE nodig: GitHub bouwt de software automatisch zodra de code verandert (zie `.github/workflows/kattenvoer.yml`).

> Linux: mag de browser de USB-poort niet gebruiken? Voer dan eenmalig `sudo usermod -aG dialout $USER` uit en log opnieuw in.

## Wifi en meldingen

1. Na de installatie maakt de ESP32 het wifi-netwerk **Kattenvoer-instellen**. Verbind daar met je telefoon mee, kies je eigen wifi en vul het wachtwoord in.
2. Installeer de app **ntfy** uit de Play Store.
3. Open `http://kattenvoer.local` en tik op *Abonneren in de ntfy-app*. De weegschaal heeft zelf een willekeurig, lastig te raden onderwerp gekozen. Dat kun je daar ook aanpassen.

Ander wifi-netwerk? Kies op de webpagina *Wifi opnieuw instellen*.

## Instellen (eenmalig)

Open `http://kattenvoer.local` op je telefoon. Werkt dat niet, gebruik dan het IP-adres uit je router.

1. **Plateau leeg** → *Nulpunt zetten*.
2. Zet iets met een **bekend gewicht** op het plateau. Een fles met 5 liter water is ongeveer 5000 g; zwaarder kalibreert nauwkeuriger. Vul het gewicht in en kies *Kalibreren*.
3. Zet de **lege ton** erop → *Dit is de lege ton*.
4. Vul de ton.
5. Kies *Testmelding sturen* om te controleren of ntfy werkt.

De eerste 3 dagen leert hij het normale verbruik. Daarna krijg je ook een schatting van het aantal dagen dat het voer nog meegaat.

## Nachtrust

Meldingen tussen 22:00 en 7:30 wachten tot de ochtend (instelbaar of uit te zetten bij *Weegschaal instellen*). De startmelding en "gekocht" komen altijd meteen. Telegram-antwoorden op /voer enz. komen ook 's nachts gewoon.

## Pincode

Kijken op het dashboard mag iedereen op je wifi; iets veranderen (instellingen, Telegram, wifi, updates) vraagt een pincode zodra je die instelt bij *Weegschaal instellen*. Het toestel onthoudt hem. Na 5 keer fout gaat het 5 minuten op slot. Vergeten? Houd de BOOT-knop op de ESP32 5 seconden ingedrukt.

De melding *Weegschaal gestart* en de Telegram-opdracht `/dashboard` geven het IP-adres van het dashboard, voor als `kattenvoer.local` niet werkt.

## Telegram-bot (optioneel)

1. Maak in Telegram een bot via **@BotFather** (`/newbot`) en plak de sleutel op het dashboard bij *Telegram-bot*.
2. Stuur de bot binnen 5 minuten `/start`. Meer chats (partner, of een groep met de bot erin): *Chat koppelen* en dan `/start`.
3. Meldingen gaan dan naar ntfy én naar alle gekoppelde chats (maximaal 5). Opdrachten (ook als menu onder "/" in Telegram): `/voer`, `/prijs`, `/gekocht` (herinneringen stoppen tot de ton is bijgevuld), `/stil` (meldingen 4 uur pauzeren; `/stil 8`, `/stil uit`), `/dashboard`. Onder "bijna op" staan knoppen: bestellen bij de goedkoopste winkel, Gekocht en Morgen herinneren; onder een aanbieding een knop naar de winkel. `/katten` staat voorlopig uit.

Alleen gekoppelde chats krijgen antwoord, en koppelen kan alleen in de 5 minuten na de knop. De sleutel blijft op de ESP32 en wordt nooit teruggestuurd naar de webpagina. De test `sim/tgtest.cpp` controleert het koppelen, de antwoorden en de meldingen zonder internet.

## Grafiek en updates

- De webpagina toont het voerniveau van de afgelopen 14 dagen en het verbruik per dag. Die gegevens blijven bewaard bij stroomuitval.
- Staat er een nieuwe versie klaar, dan verschijnt op de webpagina de knop *Bijwerken naar …*. De update gaat via wifi; je hoeft de weegschaal niet los te halen.

## Tips

- Zet de weegschaal op een plek zonder grote temperatuurschommelingen, dus liever niet in een koude schuur.
- Gebruik stijve platen: doorbuigend hout geeft meer drift dan de sensor zelf.
- Krijg je *Weegschaal controleren* zonder duidelijke reden? Til de ton er even een halve minuut af. Hij zet dan zelf het nulpunt opnieuw.
- De meldingsgrens stel je in op de webpagina. Weekdag en tijd van het weekoverzicht staan bovenaan `kattenvoer.ino`.

## Veiligheid en storingen

- **Bedienen kan alleen vanaf het dashboard.** Een andere website die je open hebt staan, kan de weegschaal niet
  aansturen of er software op zetten. Met een pincode geldt dat ook voor andere mensen op je wifi.
- **Wifi-portaal.** Vindt de weegschaal zijn wifi 2 minuten lang niet, dan opent hij 5 minuten het netwerk
  "Kattenvoer-instellen". Daar kun je alleen wifi kiezen; software erop zetten kan daar niet.
- **Ton eraf.** Staat er 2 uur geen ton op (of zit er een draad los), dan krijg je daar een melding van.
- **Stroomuitval.** Is er bijgevuld terwijl de stroom eraf was, dan ziet de weegschaal dat na de herstart alsnog
  (binnen ongeveer 3 uur).
- **Telegram stuk of bot verwijderd.** Meldingen gaan dan vanzelf weer via ntfy.

## Hoektest

Dashboard, tabblad **Instellen**, blok **Hoektest**: zet steeds hetzelfde gewicht (1 tot 5 kg) op elke hoek. Per weegcel
zie je of hij werkt, geen reactie geeft, te zwak is of andersom zit. Kan ook vóór het kalibreren. Tijdens de test staat het
gewone meten stil.
