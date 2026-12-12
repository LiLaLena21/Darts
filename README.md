# Darts

Darts-Scorer und Trainings-App für zwei Spieler mit gemeinsamer Statistik in Supabase.
Läuft als Web-App (PWA) über GitHub Pages und lässt sich auf Android und iPhone zum Startbildschirm hinzufügen.

## Funktionen

- 501/301, Double-Out oder Single-Out, 1 bis 3 Legs
- Allein oder zu zweit: an einem Handy oder live auf zwei Handys (Supabase Realtime)
- Eingabe pro Dart: Zahl = Single, vorher D oder T für Double/Triple
- Checkout-Weg wird angezeigt
- Training: Around the Clock, Scoring (20 oder 19), 121 Checkout, Doppel-Training
- Statistik: Übersicht, Heatmap, Verlauf, Duell

## Aufbau

- `index.html`, `css/app.css`
- `js/logic.js` Spiellogik (ohne DOM)
- `js/board.js` Scheibe, Heatmap, Liniendiagramm als SVG
- `js/db.js` Supabase-Zugriff (Projekt "Routine", Tabellen `darts_*`)
- `js/app.js` Oberfläche
- `sw.js`, `manifest.webmanifest`, `icons/` für die Installation

## Veröffentlichen

Repository > Settings > Pages > Source "Deploy from a branch", Branch `main`, Ordner `/ (root)`.

Nach Änderungen an den App-Dateien in `sw.js` die `VERSION` hochzählen, damit die Handys das Update laden.

## Installieren

- Android (Chrome): Seite öffnen > Menü > "App installieren"
- iPhone (Safari): Seite öffnen > Teilen > "Zum Home-Bildschirm"
