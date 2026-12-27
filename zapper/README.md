# Zapper
Android-app: afstandsbediening voor een Samsung-tv (Tizen, 2016 en nieuwer), simpel of uitgebreid. Installeren: https://jlmree.github.io/Sandbox/zapper/

Twee uitvoeringen, te wisselen onderin: **Simpel** (aan/uit, pijltjes, terug, home, volume, drie apps) en **Uitgebreid** (ook zenders, cijfers, mediaknoppen, teletekst, typen en alle gekozen apps).

Navigeren kan met pijltjes, vegen (stuurt pijltjestoetsen) of muis (`ProcessMouseDevice`, niet elke tv-app reageert daarop); de gevoeligheid is instelbaar.

Verbinding: `wss://tv:8002`, apps openen via `http://tv:8001/api/v2/applications/<code>`. De versie met favorieten, zoeken en voordoen (1.10) staat in de geschiedenis van deze repo.

- `app/` schermen, netwerklaag en Android-schil
- `bouw.sh` bouwt de APK zonder Gradle
- `test/` nagebootste tv (`neptv.js` + `NetTest.java`) en schermtest (`scherm.js`), storingen en gebruikersfouten (`storingen.js`)
- `test/echt.js` echte app-code en netwerklaag tegen een namaak-UE50TU7170 (`tu7000.js`), nagebouwd uit beschrijvingen van TU7000-eigenaren; geen vervanging voor een proef op de echte tv
- `versie.json` + `zapper.apk` de versie die de app als update ophaalt

De ondertekensleutel staat bewust niet in deze repo. Zonder die sleutel weigert Android een update.

Nieuwe versie uitbrengen: `./bouw.sh <nummer> <sleutel.p12> zapper.apk`, daarna `code`, `naam`, `nieuw` en `sha256` in `versie.json` bijwerken en beide tegelijk pushen.
