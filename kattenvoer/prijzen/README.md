# Prijswaakhond kattenvoer

Een dagelijkse geplande taak van Claude zoekt de prijs van het kattenvoer uit `instellingen.json` op bij Nederlandse webshops en schrijft de uitkomst naar `prijzen.json`.

- De **weegschaal** haalt `prijzen.json` elke 3 uur op via GitHub Pages. Staat er een nieuwe aanbieding in (nieuwe `melding_id`), dan stuurt hij een ntfy-pushbericht, net als bij "bijna op".
- Het **dashboard** toont de beste prijs en de lopende aanbiedingen.
- Bij een nieuwe aanbieding stuurt de taak ook een **e-mail** naar het adres in `instellingen.json` (als dat is ingevuld).

## Welke winkels?

De lijst `winkels` in `instellingen.json` is het minimum: elke winkel wordt apart gezocht. Daarnaast kijkt de taak op prijsvergelijkers (`vergelijkers`) en folder-sites (`folders`) om winkels te vinden die nog niet op de lijst staan. Een winkel toevoegen? Zet hem in de lijst.

## Ander voer of andere zak?

Pas `product` en `zak` aan in `instellingen.json` (kan ook in de GitHub-app op je telefoon), of vraag het aan Claude. De volgende dagelijkse controle gebruikt dan het nieuwe voer.

## Opbouw van prijzen.json

| veld | betekenis |
|---|---|
| `bijgewerkt` | tijdstip van de laatste controle (ISO 8601) |
| `beste` | `{winkel, prijs, per_kg, url, actie}` — goedkoopste aanbod voor de gekozen zak |
| `winkels` | lijst `{winkel, prijs, normaal, per_kg, actie, url}` |
| `gecontroleerd` | lijst van alle winkels die zijn bekeken, ook als het voer er niet (in deze zak) te koop was |
| `aanbiedingen` | lijst `{id, winkel, prijs, normaal, actie, geldig_tot, url, gevonden}` |
| `melding_id` | verandert alleen bij een **nieuwe** aanbieding; de weegschaal stuurt dan een melding |
| `melding_titel`, `melding_tekst` | tekst van die melding |
