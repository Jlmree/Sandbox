# Ouderportaal

Een eigen website waar ouders de schoolfoto's van hun kind bekijken en bestellen. Het portaal werkt
samen met **Schoolfoto Sorteerder** (tabblad *5. Ouderportaal*), maar staat er los van: het programma
op je laptop blijft de baas over de originele foto's en de leerlingenlijst, en stuurt alleen naar het
portaal wat ouders nodig hebben.

## Hoe het werkt

1. Je sorteert de foto's zoals altijd in Schoolfoto Sorteerder.
2. Op het tabblad **Ouderportaal** vul je de prijzen en datums in en klik je op **Uploaden naar portaal**.
   Het programma maakt verkleinde voorbeeldfoto's met watermerk en stuurt die met de voornaam en klas
   naar het portaal.
3. Met **Inlogkaartjes voor ouders (PDF)** print je per kind een kaartje met een QR-code en een code.
4. Ouders scannen het kaartje, vullen hun e-mailadres in en krijgen een inloglink. Broertjes en zusjes
   voegen ze zelf toe met de code van het tweede kaartje; dan bestellen ze alles in één keer, met
   gezinskorting als je die instelt.
5. Ouders betalen met iDEAL (of creditcard) via Mollie.
6. Met **Bestellingen ophalen en verwerken** zet het programma de afdrukbestanden klaar in een map per
   formaat en klas, maakt een uitdeellijst (welke envelop naar welk kind), en zet digitale foto's op volle
   kwaliteit klaar in het portaal. Ouders krijgen dan een mail en kunnen 30 dagen downloaden.

## Wat er online staat (en wat niet)

| Wel in het portaal | Niet in het portaal |
| --- | --- |
| Voornaam en klas | Achternaam, leerlingnummer, geboortedatum |
| Voorbeeldfoto's (max. 1600 pixels, watermerk, zonder metadata) | Originele foto's (alleen bestelde digitale foto's, 30 dagen) |
| E-mailadres van de ouder | Wachtwoorden (er zijn geen wachtwoorden) |
| Bestellingen | Bankgegevens (die blijven bij Mollie) |

## Beveiliging

- **Inloggen** met de code van het kaartje plus een inloglink per mail (15 minuten geldig, één keer
  bruikbaar). Een gevonden kaartje is dus niet genoeg. Codes hebben 12 tekens (ongeveer 2^59
  mogelijkheden) en na 8 foute pogingen per kwartier wordt een adres geblokkeerd.
- **Maximaal twee e-mailadressen per kind.** Bij de tweede krijgt de eerste ouder een melding.
  Kaartje in verkeerde handen? Maak in het programma een nieuwe code: alle oude koppelingen vervallen.
- **Een klasfoto** zien alleen ouders met een kind in die klas.
- **Foto's worden nooit los op internet gezet**: elke foto wordt pas getoond na controle of deze ouder
  hem mag zien. Op de server staan alle bestanden **versleuteld** (AES via Fernet).
- **Codes** staan alleen als HMAC (een soort vingerafdruk met een geheime sleutel) in de database.
- Strenge browserinstellingen (geen scripts, geen inbedden in andere sites, geen zoekmachines),
  bescherming tegen formulieren van andere websites, en een cookie die alleen via https werkt.
- **Automatisch wissen**: op de wisdatum van een fotodag verdwijnen foto's, codes, kinderen en accounts.
  Van betaalde bestellingen blijft alleen over wat de boekhouding nodig heeft (bedrag, datum, product).
  Ouders kunnen hun account ook zelf verwijderen.
- Het sorteerprogramma praat met het portaal via een **API-sleutel** die je kunt intrekken.

Laat voor je echt live gaat iemand een beveiligingscheck doen, en regel een verwerkersovereenkomst
met je hostingpartij en mailprovider.

## Installeren op een server (Docker)

Je hebt nodig: een kleine Linux-server in de EU met Docker, een domeinnaam (bijvoorbeeld
`fotos.jouwdomein.nl`) die naar die server wijst, een Mollie-account en een mailadres met SMTP.

```bash
git clone <deze repository> && cd <map>/ouderportaal
cp .env.voorbeeld .env
docker compose run --rm portaal python -m portaal sleutels   # zet de twee sleutels in .env
nano .env                                                    # vul de rest in
docker compose up -d
docker compose exec portaal python -m portaal api-sleutel laptop
```

De laatste opdracht toont de API-sleutel. Die vul je samen met het adres in bij Schoolfoto Sorteerder
(tabblad Ouderportaal, *Verbinding testen*). Caddy regelt automatisch een https-certificaat.

**Back-up:** het portaal maakt elke dag zelf een veilige kopie van de database in `data/backup`
(de laatste 14 worden bewaard; handmatig: `docker compose exec portaal python -m portaal backup`).
Dat staat nog op dezelfde server, dus kopieer het volume `portaal-data` ook regelmatig naar een andere
plek (bijvoorbeeld met de back-upfunctie van je hostingpartij). Bewaar de twee sleutels uit `.env` apart
(bijvoorbeeld in een wachtwoordkluis). Zonder de bestandssleutel zijn de foto's niet te lezen.
Test één keer of terugzetten werkt voordat je live gaat.

**Wettelijk verplicht op een webwinkel:** vul `PORTAAL_ADRES`, `PORTAAL_KVK` en `PORTAAL_BTW_NUMMER` in
(staan onderaan elke pagina) en controleer de tekst van `portaal/templates/voorwaarden.html` en
`privacy.html`. Ouders moeten bij het afrekenen akkoord geven op de voorwaarden en, bij digitale foto's,
op het vervallen van het herroepingsrecht.

## Lokaal uitproberen

```bash
pip install -r requirements.txt
PORTAAL_OMGEVING=ontwikkeling python -m portaal api-sleutel laptop
PORTAAL_OMGEVING=ontwikkeling python -m portaal start
```

Open http://localhost:8000. In de ontwikkelstand staan inlogmails in het venster (niet in een mailbox)
en is er een testbetaalpagina in plaats van Mollie. In het sorteerprogramma mag het adres dan
`http://localhost:8000` zijn; echte adressen moeten met `https://` beginnen.

## Beheer

```
python -m portaal api-sleutels          welke sleutels er zijn
python -m portaal api-intrekken laptop  sleutel intrekken (bijv. laptop kwijt)
python -m portaal opruimen              nu wissen wat over de bewaartermijn is (gebeurt ook elk uur)
```

## Tests

```bash
pip install -r requirements.txt pytest -r ../schoolfoto/requirements.txt
python -m pytest tests
```

`tests/test_samen_met_sorteerprogramma.py` laat het echte sorteerprogramma met het echte portaal praten:
fotodag, uploaden, inloggen, broertje toevoegen, bestellen, betalen, verwerken en downloaden.
