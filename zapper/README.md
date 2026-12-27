# Zapper
Android-app: afstandsbediening voor een Samsung-tv (Tizen, 2016 en nieuwer) die een gekozen programma zelf opent in NLZIET, Videoland, Viaplay en andere diensten. Installeren: https://jlmree.github.io/Sandbox/zapper/

Volgorde bij het starten: tv aanzetten, verbinden (`wss://tv:8002`), dan voorgedane stappen afspelen of de link van het programma meegeven (`ed.apps.launch` met `metaTag`). Of een tv-app iets met die link doet verschilt; Zapper vraagt het en onthoudt het.

- `app/` schermen, netwerklaag en Android-schil
- `bouw.sh` bouwt de APK zonder Gradle
- `test/` nagebootste tv (`neptv.js` + `NetTest.java`) en schermtest (`scherm.js`), storingen en gebruikersfouten (`storingen.js`)
- `versie.json` + `zapper.apk` de versie die de app als update ophaalt

De ondertekensleutel staat bewust niet in deze repo. Zonder die sleutel weigert Android een update.

Nieuwe versie uitbrengen: `./bouw.sh <nummer> <sleutel.p12> zapper.apk`, daarna `code`, `naam`, `nieuw` en `sha256` in `versie.json` bijwerken en beide tegelijk pushen.

Zoeken gebruikt de onofficiele JustWatch-api en kan ooit stoppen; zelf toevoegen en delen blijven dan werken.
