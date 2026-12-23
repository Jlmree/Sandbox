# Prijswaakhond kattenvoer

Een dagelijkse geplande taak van Claude zoekt de prijs van het kattenvoer uit `instellingen.json` op bij Nederlandse webshops en schrijft de uitkomst naar `prijzen.json`.

- De **weegschaal** haalt `prijzen.json` elke 3 uur op via GitHub Pages. Staat er een nieuwe aanbieding in (nieuwe `melding_id`), dan stuurt hij een ntfy-pushbericht, net als bij "bijna op".
- Het **dashboard** toont de beste prijs en de lopende aanbiedingen.
- Bij een nieuwe aanbieding stuurt de taak ook een **e-mail** naar de eigenaar. Dat adres staat alleen in de geplande taak, niet in deze openbare repo.
- **Alleen echt goedkoper telt:** een melding en e-mail komen er alleen als de aanbieding per kg goedkoper is dan de laagste gewone prijs van die dag. De andere aanbiedingen staan wel op het dashboard.

## Welke winkels?

De lijst `winkels` in `instellingen.json` is het minimum: elke winkel wordt apart gezocht. Daarnaast kijkt de taak op prijsvergelijkers (`vergelijkers`) en folder-sites (`folders`) om winkels te vinden die nog niet op de lijst staan. Een winkel toevoegen? Zet hem in de lijst.

## Script zonder AI (proefperiode)

`tools/prijswaakhond.py` leest elke ochtend via GitHub Actions (`prijswaakhond.yml`) de vaste productpagina's uit `links.json` en schrijft voorlopig naar `proef.json`; de weegschaal en het dashboard gebruiken dat bestand niet.

- **Definitief maken:** zet `UIT` in de workflow op `kattenvoer/prijzen/prijzen.json`.
- **Winkel toevoegen:** zet een regel in `links.json` met `winkel`, `url`, `kg` en `herken` (woord dat in de paginatitel moet staan). Staan er meer zakken op de pagina, geef dan met `kies` een tekst die alleen bij de juiste zak hoort (EAN, variantnummer of naam).
- **Winkel niet te lezen:** de laatst bekende prijs blijft maximaal 8 dagen staan, met de datum erbij. Winkels die automatische bezoekers weigeren worden niet omzeild.
- **Ander voer gekozen:** `links.json` hoort bij één product en zak. Klopt dat niet met `instellingen.json`, dan stopt het script zonder iets te wijzigen.

## Ander voer of andere zak?

Pas `product` en `zak` aan in `instellingen.json` (kan ook in de GitHub-app op je telefoon), of vraag het aan Claude. De volgende dagelijkse controle gebruikt dan het nieuwe voer.

## Opbouw van prijzen.json

| veld | betekenis |
|---|---|
| `bijgewerkt` | tijdstip van de laatste controle (ISO 8601) |
| `beste` | `{winkel, prijs, per_kg, url, actie}` — goedkoopste aanbod voor de gekozen zak |
| `winkels` | lijst `{winkel, prijs, normaal, per_kg, actie, url}` |
| `gecontroleerd` | lijst van alle winkels die zijn bekeken, ook als het voer er niet (in deze zak) te koop was |
| `aanbiedingen` | lijst `{id, winkel, prijs, normaal, per_kg, actie, geldig_tot, url, gevonden, gemeld}`; `gemeld` = er is al een melding over geweest |
| `melding_id` | verandert alleen bij een **nieuwe** aanbieding die echt goedkoper is; de weegschaal stuurt dan een melding |
| `melding_titel`, `melding_tekst` | tekst van die melding |
