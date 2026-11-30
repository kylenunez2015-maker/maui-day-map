# Maui Day Map

A satellite and 3D terrain map of Maui for planning family days: surf at our favorite breaks, tides at the tide-dependent beaches, The Snorkel Store's daily zone ratings, community and restaurant events (with built-in weekly schedules for The Shops at Wailea, Whalers Village, Queen Kaʻahumanu Center and the main farmers markets), live weather for each town (tap a town name), a "Look Ahead" view of the next 5 days, and a 14-night stargazing outlook.

- `index.html` — the map (MapLibre GL, SunCalc). Weather loads live from Open-Meteo in the browser on every page load and every 15 minutes.
- `data/` — conditions refreshed by scheduled tasks: `snorkel.json`, `surf.json`, `tides.json` (daily), `events.json` (daily)
- `t3/`, `tiles.json` — bundled Esri World Imagery and AWS Terrain Tiles for Maui
- `geo.json` — coastline traced from 10 m elevation data, reef halo, snorkel zones

Sources: Open-Meteo weather, The Shops at Wailea events page, The Snorkel Store Maui Snorkel Report, NWS Honolulu surf forecast, Open-Meteo marine, NOAA tide predictions, Maui Now and other Maui event calendars. Imagery © Esri and its partners.
