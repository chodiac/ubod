# UBOD — brutalist-minimal tattoo studio, black theme (working draft; folder name "masa" is legacy)

Static site: `index.html`, `css/style.css`, `js/main.js` (page logic), `js/scene.js` (hero film), `js/layers.js` (shared tattoo layers/shader), `js/viewer.js` ("Probaj" try-on), `js/skull.js`. Three.js r160 via import map (jsdelivr), no other JS deps.
Model: `assets/model/figure.glb` — converted from the supplied USDZ ("lean-muscular-male-human-figure"); 20k verts, Y-up, 1.9 units tall. Licence of the model is NOT verified — check the source page before launch.

Run: `python -m http.server 5300 --directory .` → http://localhost:5300/
Dev flags: `?rm=1` reduced motion, `?nogl=1` static fallback, `?low=1` low tier.

## Concept
The body as a specification sheet. One scroll-scrubbed shot (A–E): a scan plane sweeps down the figure — clay + contour lines below the cut, vermilion wire above — while the camera orbits (front / chest / back / legs / full). Fixed left ruler measures the page; HUD shows scan height.

## Placeholders (all marked in [brackets] on the page)
Name "UBOD" (working name), city, email, phone, address, service durations/deposits/prices, FAQ policies. Nothing invented as fact (no reviews, awards, numbers).
Booking: `BOOKING.email` / `BOOKING.endpoint` in `js/main.js`. With neither set the form only prepares text (copy) and says "not sent".


## Home figure layout
The figure's tattoos come from `assets/figure.json` (list of `{part, des, x, y, r, s}`), or from the visitor's own saved layout (`localStorage` key `ubod-layout`, set with "Koristi na početnoj" in the Probaj section). Use "Kopiraj raspored" there to get JSON for `assets/figure.json`.

## Licences — NOT verified
Tattoo artwork (`assets/tattoo/*`), the unicorn skull (`assets/model/skull.glb`), the body model and the flash-sheet motifs (`fl-*`) come from files supplied during development; their licences/authors are unknown (one source sheet carries an @MSGINK watermark). Replace or clear them before any public launch.
