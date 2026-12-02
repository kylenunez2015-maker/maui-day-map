# Maui Day Map

A satellite and 3D terrain map of Maui for planning family days: surf at our favorite breaks, tides at the tide-dependent beaches, The Snorkel Store's daily zone ratings, community and restaurant events (with built-in weekly schedules for The Shops at Wailea, Whalers Village, Queen Kaʻahumanu Center and the main farmers markets), live weather for each town (tap a town name), a "Look Ahead" view of the next 5 days, and a 14-night stargazing outlook.

- `index.html` — the map (MapLibre GL, SunCalc). Weather loads live from Open-Meteo in the browser on every page load and every 15 minutes.
- Map layers start off; opening a brief section turns its layer on (closing turns it off), and opening a card shows its layer.
- **South Maui Activities** and **Ask** — Kyle's favorites around Kīhei and Wailea (surf, parks, the range, shelling, sunset, the Wailea Beach Path, Aloha Field, kites at Kalama), timed for after work (workdays end 4:30 PM; Thursday and weekends are free), and a question box that ranks spots from the map's own data. No AI service is called; nothing leaves the page.
- `data/` — conditions refreshed by scheduled tasks: `snorkel.json`, `surf.json`, `tides.json` (daily), `events.json` (daily)
- `t3/`, `tiles.json` — bundled Esri World Imagery and AWS Terrain Tiles for Maui
- `geo.json` — coastline traced from 10 m elevation data, reef halo, snorkel zones

Sources: Open-Meteo weather, The Shops at Wailea events page, The Snorkel Store Maui Snorkel Report, NWS Honolulu surf forecast, Open-Meteo marine, NOAA tide predictions, Maui Now and other Maui event calendars. Imagery © Esri and its partners.

## Tests

`tests/` holds an automated suite (Node's built-in test runner plus Playwright):

- **logic** — the page's own functions with a fixed clock: Hawaiʻi dates, tides, surf ratings, live swell, weather parsing, Snorkel Store parsing, permanent venue schedules, event de-duplication, after-work timing, Ask ranking, Milky Way season and meteor showers.
- **data** — checks `data/*.json` (written by the scheduled tasks) for missing fields, off-island coordinates, bad dates and stray email addresses.
- **ui** — what you see and tap: brief order, Kīhei weather, retry after a failed load, sections closed on start, South Maui Activities, the Ask box, Look Ahead, restaurant tab, snorkel caching, town and cam cards, stargazing tabs, phone layout.

Every outside service (weather, swell, Snorkel Store, imagery, map libraries) is answered locally, so the tests run offline and give the same result every time.

```
cd tests
npm install
npx playwright install chromium   # first time only
npm test
```
