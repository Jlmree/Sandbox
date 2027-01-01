# NFC-inloggen
Linux Mint: inloggen met je wachtwoord **of** door met je telefoon een NFC-sticker te scannen. Installeren: https://jlmree.github.io/Sandbox/nfc-inloggen/

## Hoe het werkt
- `pam_exec` staat na `pam_unix` in `common-auth`. Alleen een leeg wachtwoordveld vraagt om de telefoon. Gaat er iets mis, dan is het antwoord "nee" en telt het wachtwoord.
- De telefoon krijgt een eenmalig getal van de pc en ondertekent dat met een sleutel uit de Android Keystore. De pc bewaart alleen de publieke sleutel.
- Een goedkeuring geldt 30 seconden, voor één keer en voor één gebruiker. Alleen de onderdelen die aanstaan doen mee; ssh nooit.
- Op de sticker staat een geheime tekst, zodat andere apps geen scan kunnen namaken. De sticker kopiëren is niet genoeg om in te loggen.
- Koppelen gaat met een eenmalige code van 60 bits waarmee pc en telefoon elkaar controleren.

## Grenzen
- Wie je ontgrendelde telefoon heeft en bij je pc kan, kan inloggen.
- Een klaargezette goedkeuring gaat naar de eerste aanvraag van jouw gebruiker, ook als een ander programma die doet.
- Poort 47600 (TCP en UDP) luistert alleen naar privé-adressen.

## Mappen
- `pc/` pakket voor de pc, bouwen met `./bouw-pc.sh`
- `app/` Android-app, bouwen met `./bouw-app.sh <nummer> <sleutel.p12> nfc-inloggen.apk`. De ondertekensleutel staat bewust niet in deze repo; zonder die sleutel weigert Android een update.
- `test/` test met echte sudo/PAM en de netwerkcode van de app
