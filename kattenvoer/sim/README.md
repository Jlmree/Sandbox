# Simulatie: een half jaar kattenvoer-weegschaal

Draait de **echte firmware** (`../kattenvoer/kattenvoer.ino`) op een pc, met nagebootste hardware (`mock/`) en een wereld eromheen (`wereld.cpp`):

- 2 katten, twee voerbeurten per dag; een week vakantie waarin de buurman voert
- katten die op de ton springen, ook een nachtelijk dutje van 3,5 uur en beide katten tegelijk
- een zak kattenbakkorrels van 10 kg die 2,5 dag op het deksel ligt
- bijvullen mét en zónder de ton op te tillen; een baasje dat één melding vergeet
- een kind dat 1,5 kg voer morst
- drift van de weegcellen: kruip, temperatuur (winter → zomer, hittegolf) en een langzame random walk; kalibratie met een fles die 50 g zwaarder is dan ingetypt
- een router die 38 uur stuk is, losse wifi-storingen, twee keer stroomuitval, een los draadje bij de HX711

Een stroomuitval wordt nagebootst door de firmware opnieuw te laden; alleen het NVS-geheugen blijft dan bewaard, net als op de echte ESP32.

```sh
./run.sh               # normale weegcellen
SLECHT=1 ./wereld      # extreem slechte weegcellen (4x zoveel drift)
```

Uitvoer: alle meldingen die op de telefoon zouden binnenkomen, met de echte en de gemeten stand erbij. `uurlog.csv` bevat per uur de echte en gemeten voerstand. Zie `laatste-run.txt` voor de laatste uitkomst.
