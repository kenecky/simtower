# Mein Turm

Ein Aufbauspiel fürs Handy: Hochhaus bauen, Aufzüge planen, Bewohner bei Laune halten. Inspiriert von den Turmspielen der 90er, mit eigener Grafik und eigenem Code.

Entscheidungen und Etappen stehen im [Plan](PLAN.md).

```bash
npm install
npm run dev           # Entwicklung
npm test              # Regeln und Balance prüfen
npm run build         # installierbare Web-App in dist/
npm run build:single  # alles in einer HTML-Datei in dist-single/
```

- `src/sim`: Spielregeln, ohne Grafik. Gleicher Startwert ergibt gleiches Ergebnis. Alle Zahlen stehen in `config.ts`.
- `src/render`: Pixelgrafik (komplett im Code gezeichnet) und Kamera
- `src/audio`: Geräusche und Hintergrundklang, komplett im Code erzeugt
- `src/ui`: Menüs und Touch-Bedienung
- `tests/bot.ts`: spielt automatisch und zeigt, ob die Balance stimmt
