# Plan: Turm-Aufbauspiel fürs Handy

Arbeitstitel: „Mein Turm“. Stand: 28.12.2026. Etappen 1 und 2 sind am Handy getestet, Etappe 3 zum Teil. Etappe 4 ist gebaut und wartet auf den Test.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Spielidee | Kern von SimTower, moderne Bedienung, eigene Ideen |
| Ziel | Aufbauspiel mit langem Spielspaß |
| Plattform | Browser, zuerst fürs Handy; Desktop später |
| Look | C „Pixel mit Licht“ für die Spielwelt, B „Modern Flat“ für die Menüs |
| Format | Hochformat |
| Erste eigene Idee | Aufträge |
| Rechte | Eigener Name, eigene Grafik, eigene Sounds |

## Bedienung auf dem Handy

- **Ein Finger** verschiebt die Ansicht, **zwei Finger** zoomen, **Tippen** wählt aus.
- **Bauen in zwei Schritten:** Vorschau an den Platz ziehen, dann bestätigen. So baut niemand aus Versehen.
- Beim Bauen zoomt die Ansicht heran, damit eine Etage gut mit dem Finger zu treffen ist.
- Alles Häufige liegt unten im Daumenbereich. Infos öffnen sich als Blatt von unten.
- Tippflächen mindestens 44 px, Schrift in Menüs mindestens 13 px.
- Meldungen führen per Tippen direkt zum Problem („Etage 4: lange Wartezeit“).
- Stress wird nie nur über Farbe gezeigt, sondern auch mit Text oder Symbol.
- Das Spiel speichert laufend und pausiert, wenn die App in den Hintergrund geht.

## Technik

- **TypeScript + Vite**
- **PixiJS** (WebGL) für die Spielwelt: viele Figuren und Lichteffekte
- **HTML/CSS** für die Menüs: scharfe Schrift, barrierearm, später leicht an Desktop anpassbar
- **PWA:** lässt sich auf den Startbildschirm legen und offline spielen
- **Spielstand** lokal im Browser (localStorage, rund 100 KB), dazu Kopieren und Einfügen als Text, weil Browser lokale Daten löschen können
- **Simulation getrennt von der Darstellung:** fester Takt, gleicher Startwert ergibt gleiches Ergebnis. Dadurch automatisch testbar, und die Desktop-Version nutzt denselben Kern.

Leistungsziel: flüssig (60 Bilder/s, mindestens 30) bei 3.000 Bewohnern auf einem Mittelklasse-Handy. Das messen wir ab Etappe 1.

## Etappen

### 1. Erste spielbare Version (gebaut)
Ziel: Der Kern macht schon mit wenigen Räumen Spaß.
- Lobby, Etagen, Büro, Wohnung, Imbiss
- Treppe und normaler Aufzug (Schacht verlängern, Kabinen ergänzen)
- Leute mit Tagesablauf, Warteschlangen und Stress
- Miete, Baukosten, Unterhalt, Quartalsabrechnung
- Tag und Nacht, Pause und drei Geschwindigkeiten
- Aufstieg von 1 auf 2 Sterne bei 200 Bewohnern
- Speichern und Laden, kurze Einführung

**Fertig, wenn:** Man am Handy ohne Erklärung bis 2 Sterne kommt und dabei mindestens einmal ein Aufzugproblem lösen muss.

### 2. Bis 3 Sterne (gebaut)
Hotel mit Reinigung, Läden, Restaurant, Rolltreppen, Personallift, Sicherheitsdienst, Lärm, Stress-Ansicht, Finanzübersicht, Sound.

Für den 3. Stern braucht man 400 Bewohner und einen Sicherheitsdienst. Mit dem 2. Stern wird der Bauplatz breiter.

Nach dem Test von Etappe 1 geändert: Menüs lassen sich nach unten wischen, das Spiel läuft bei jeder Stufe um ein Drittel langsamer. Alle Klänge entstehen aus Code, es gibt keine Tondateien.

### 3. Bis 5 Sterne (gebaut)
Express-Aufzug und Umsteige-Lobbys, Aufzug-Zeitpläne, Kino, Partysaal, Parkhaus, Klinik, Recycling, U-Bahn, VIP-Besuch.

- **4. Stern:** 700 Bewohner, Klinik, Recycling und ein zufriedener VIP
- **5. Stern:** 1.100 Bewohner, Kino und U-Bahn
- Drei Untergeschosse ab 3 Sternen. Bauhöhe: 29 Etagen, ab 3 Sternen 44, ab 4 Sternen 59.
- Normale Schächte überspannen höchstens 33 Etagen. Höher geht es nur mit Umsteigen.
- Umsteige-Lobbys sind ab Etage 10 erlaubt, mit 10 Etagen Abstand. Im Original lagen sie fest auf jeder 15. Etage. So passt es auch in schon gebaute Türme.
- Positiv statt strafend: Parkplätze bringen mehr Miete, statt dass Büros ohne Parkplatz ausziehen.

Nach dem Test von Etappe 2 geändert: Der Turm bleibt stehen, wenn ein Menü schließt. Für die Lobby wählt man die Seite per Knopf, und Pfosten zeigen das Ende des Bauplatzes.

### 4. Langzeitspaß (gebaut)
Feuer, Bombendrohung, Schatzfunde, großes Finale im 100. Stock, dazu eigene Ideen (siehe unten).

- **Feuer** (ab 3 Sternen): Feuerwehr rufen oder die Sicherheit löschen lassen. Es erwischt nie mehr als 6 Räume, die Versicherung zahlt die Hälfte.
- **Bombendrohung** (ab 3 Sternen): Koffer im Turm suchen und antippen, oder Lösegeld zahlen. Mehr Sicherheitsdienste verkleinern das Suchgebiet.
- **Schätze:** 10 Fundstücke, die beim Graben unter der Lobby auftauchen können.
- **Finale** (5 Sterne): Sternwarte im 100. Stock. Am Wochenende müssen 40 von 60 Ehrengästen bis 18 Uhr oben sein. Der **Rohbau** zieht dafür 10 leere Etagen auf einmal hoch.
- **Ratgeber:** nennt die wichtigsten Bremsen und springt zur Stelle.
- **Leichterer Anfang** nach dem Test von Etappe 3: 200 statt 300 Bewohner für den 2. Stern (danach 400 und 700), und Mieter sind mit 1 und 2 Sternen geduldiger. Vorher schafften Testspieler mit zu wenig Kabinen den 2. Stern oft nie.

Nach dem Test von Etappe 4 geändert:

- Die Menüleiste bleibt bei offenem Menü sichtbar, man wechselt direkt zwischen den Punkten.
- Am linken Rand läuft ein durchsichtiger Streifen mit den Etagennummern mit. Beim Bauen und Antippen leuchtet die Etage dort blau.
- Ein Knopf blendet die Baubreite ein und aus (heller Bereich, rot-weiße Linien, Pfosten).

### 5. Feinschliff und Desktop (wartet, erst wird das Bestehende verbessert)
Balance, Barrierefreiheit, Desktop-Layout mit Maus und Tastatur.

## Eigene Ideen (zur Auswahl)

- **Aufträge (in Etappe 1 gebaut):** kleine Ziele wie „20 Hotelgäste an einem Abend“, passend für kurze Runden am Handy
- **Stammbewohner:** einzelne Leute mit Namen, denen man folgen kann
- **Verschiedene Bauplätze:** Innenstadt, Strand oder Berg mit eigenen Regeln
- **Forschung:** schnellere Aufzüge oder besserer Schallschutz
- **Turm-Album:** Foto vom Turm bei jedem neuen Stern

## Startwerte

Kosten, Mieten und Stressregeln beginnen mit den Werten des Originals und werden danach fürs Handy angepasst. Quelle ist die Dokumentation von [tower-together](https://github.com/phulin/tower-together) (MIT-Lizenz). Wir schreiben eigenen Code. Falls wir doch Code übernehmen, legen wir den Lizenzhinweis bei.

Angepasst in Etappe 1 (alle Werte in `src/sim/config.ts`):
- Aufzüge sind schneller und fassen 12 Leute.
- Zieht ein Wohnungsbesitzer aus, zahlt man die Hälfte zurück. Gebrauchte Wohnungen bringen nur den halben Preis.
- An einem Tag ziehen höchstens 15 % der Mieter aus, damit ein Problem den Turm nicht sofort leert.
- Neu: Der **Ruf** des Turms. Gestresste Mieter schrecken neue ab.

## Größte Risiken

| Risiko | Gegenmittel |
|---|---|
| Räume und Leute sind auf dem Handy zu klein | In Etappe 1 früh auf echten Geräten testen |
| Aufzüge fühlen sich unfair an | Grund für Stress immer anzeigen, Regeln automatisch testen |
| Viele Leute machen das Spiel langsam | Nur Sichtbares zeichnen, Leistung ab Etappe 1 messen |

## Bilder

Entwürfe, kein laufendes Spiel:
[Übersicht](docs/look/handy-1-uebersicht.png) · [Raum-Info](docs/look/handy-2-raum-info.png) · [Bauen](docs/look/handy-3-bauen.png) · [Look C](docs/look/C-pixel-abendlicht.png) · [Look B](docs/look/B-modern-flat.png)
