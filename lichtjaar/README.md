# Lichtjaar

Ruimtespel vanuit de cockpit, voor de telefoon (liggend). Spelen: https://jlmree.github.io/Sandbox/lichtjaar/

- Sterrenstelsel van miljarden sterren, volledig berekend uit een vast rooster (`js/heelal.js`)
- Naadloos landen op planeten: terrein in steeds fijnere tegels, gemaakt door werkers (`js/planeet.js`, `js/werker.js`, `js/wereld.js`)
- Rover, vindplaatsen en planten (`js/strooi.js`, `js/modellen.js`)
- 159 sterren binnen de eerste sprong, zo'n 34 bestemmingen per stelsel: 35 soorten werelden, manen, asteroïden (`js/gordel.js`), kometen, wrakken en ruïnes
- Landschap met erosie en bergschaduwen, begroeiing in `js/flora.js`
- Lichtketen met HDR, zon- en hemellicht, slagschaduwen, gloed en automatische belichting (`js/licht.js`)
- Piraten en gevechten (`js/gevecht.js`), stormen (`js/weer.js`), schade en storingen
- Versleten materialen met reliëf, gebakken door een werker (`js/lak.js`)
- Verhaal in acht delen, handel, opdrachten en verbeteringen (`js/verhaal.js`, `js/ui.js`)
- Spelkern en besturing: `js/spel.js`; cockpit: `js/cockpit.js`; hemel en sprong: `js/hemel.js`

Geen bouwstap nodig. Het spel wordt bewaard in de browser. Three.js (MIT) en het lettertype Saira (OFL) staan in `lib/`.
