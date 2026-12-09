# Maui Day Map

A satellite and 3D terrain map of Maui for planning family days: surf at our favorite breaks, tides at the tide-dependent beaches, The Snorkel Store's daily zone ratings, community and restaurant events (with built-in weekly schedules for The Shops at Wailea, Whalers Village, Queen Kaʻahumanu Center and the main farmers markets), live weather for each town (tap a town name), a "Look Ahead" view of the next 5 days, and a 14-night stargazing outlook.

- `index.html` — the map (MapLibre GL, SunCalc). Weather loads live from Open-Meteo in the browser on every page load and every 15 minutes.
- **Phones** — a Map | Planner switch at the bottom, so each gets the whole screen (the Maui Day Map header and layer buttons show only on the map). On the map, tapping a spot shows a short preview; tap it to open the card in the planner. “📍 Show on map” buttons and the plan's 📍 pins switch back to the map. Locals start on the map, visitors in the planner, and the last choice is remembered.
- **Beaches** — a sidebar section and map layer, by zone: South Maui (18 beaches, Mai Poina to Big Beach), West Side (11, Ukumehame to D.T. Fleming), North Shore (5, Kanahā to Hoʻokipa) and East Maui (4, Waiʻānapanapa to Hāmoa). Each beach opens to restrooms, showers, lifeguard, parking (free or paid, and how much), hours and picnic/playground extras, with a source link (Maui County park pages, the state park pages for Big Beach and Waiʻānapanapa, Maui Now on the Park Maui rules at Kamaʻole I and III, and travel guides where the county has no page). ☆ saves a beach to Favorites: on this device for locals, or shared with everyone on the trip for visitors. The Beaches map button asks which zone (South, West, North, East), zooms the map there and shows only that zone's beaches (map and sidebar, with “Show all zones” to go back), with Hide beaches to turn them off; South Maui's low-tide schedule sits inside the South Maui zone, and the Tides list at the bottom of the section keeps only Nakalele Blowhole. The Ask box gets the beach details when a question is about beaches.
- **Kamaʻāina or Visitor** — first visit asks which; the header button switches. Visitors set a trip (name, town they're staying in, dates), star events onto days (Find events works for any trip day), add map spots (surf breaks, snorkel areas, tide spots, Haleakalā stargazing, South Maui places) from a spot's card or a day's “Add a spot” list, with a 📍 to open the spot again, add their own activities with times (any mix of morning, afternoon and evening, all day, or a custom start and end time, and multi-day activities that show on each day they cover), plan breakfast/lunch/dinner (folded into a Meals dropdown) and notes, download the plan as a calendar file (.ics), and print it (landscape, four days per page in the family agenda layout, plus a grocery list page: three columns of plain ruled lines). Trips take a hotel name or address for where you're staying: it's looked up on the map (OpenStreetMap's Nominatim, limited to Maui) and shown with a 🏠 pin, with Directions in Google Maps and distances measured from there; if it can't be found, “Set on map” lets you tap the spot. Event cards (and beach cards) have “Directions in Google Maps” for the phone's GPS. “🛒 Open Grocery List” (next to Print itinerary) opens a shared list saved with the trip. At the top, Planned meals gathers every breakfast, lunch and dinner from the trip plan by day (tap a day to jump to it), with “Cooking for” adults and kids set by − / + and shared with the group (it also prints on the grocery page). Below that, anyone can add an item with a note (store, brand, how many), comment on it, check it off (it moves to “Got it”) or remove it, and it syncs live like the rest of the trip; the items still to get print on the grocery page. Starred events go straight into the day's schedule, in time order with the activities, marked with a ★. Each day shows a small sunrise–sunset line under the date (sunrise, a tiny arch with a sun dot: where it is right now for today, at midday otherwise, then sunset) for the trip's town. Holidays show their name under the date in the plan and on the printout; Christmas Eve and Christmas Day get a candy-cane outline and a garland. “Add a spot from the map” lists just the kinds (Surf, Snorkel, Beach, Tide pools, Stargazing, South Maui); pick one, then type where (with suggestions from the map's spots) or leave it blank. A name the map knows links to that spot; anything else is kept as typed and its 📍 shows that kind of spot on the map; stargazing is linked to the night rather than a place, and its 🌌 opens that night's dark-sky timeline. Everyone on a shared trip picks a name (kept on their device, no accounts); on a second device, tap your name under “Already planning on another device?” (or type the same name) to stay the same person on both; the Group tab has polls (several options, one vote each, folded by default), comments (for the whole trip or one day), who's planning, and a log of recent changes with who made them.
- `firebase-config.js`, `firestore.rules` — shared trips, using the Firebase project "Maui Map" (maui-map-a4ba7, free Spark plan). Set `window.MDM_FIREBASE = null` to keep trips on each device only (anyone with a trip's link can view and edit that trip).
- **Spot surf forecast** — per break, 7 days, face height: Open-Meteo swell trains (primary, secondary, tertiary, wind swell) from open-ocean points, filtered by which directions reach each break (island shadowing), Komar–Gaughan breaking height, a per-break gain, and a per-device “How was it?” calibration. NWS shore-wide numbers stay alongside as a cross-check.
- **Surf** includes a wind report per shore (offshore / cross-shore / onshore, gusts) and, on Today, the buoys. **Events** have Community (one-time), Recurring (markets, weekly) and Restaurants tabs. **Town cards** list town highlights (Road to Hāna stops to come).
- Map layers start off; opening a brief section turns its layer on (closing turns it off), and opening a card shows its layer.
- **Ask with Gemini** — when `firebase-config.js` has a model and an App Check (reCAPTCHA) site key, the Ask box also sends the question plus today's map data to Gemini through Firebase AI Logic (free tier) and shows its answer and picks; otherwise, or if Gemini fails, the built-in picks are shown.
- **South Maui Activities** and **Ask** — Kyle's favorites around Kīhei and Wailea (surf, parks, the range, shelling, sunset, the Wailea Beach Path, Aloha Field, kites at Kalama), timed for after work (workdays end 4:30 PM; Thursday and weekends are free), and a question box that ranks spots from the map's own data. No AI service is called; nothing leaves the page.
- `data/special-events.json` — hand-checked public events further ahead (resorts and hotels), merged with the daily list; the page skips any the daily list already has.
- `data/` — conditions refreshed by scheduled tasks: `snorkel.json`, `surf.json`, `tides.json` (daily), `events.json` (daily)
- `t3/`, `tiles.json` — bundled Esri World Imagery and AWS Terrain Tiles for Maui
- `geo.json` — coastline traced from 10 m elevation data, reef halo, snorkel zones

Sources: OpenStreetMap Nominatim (finding where you're staying), Maui County park pages and Hawaiʻi State Parks (beach amenities), Open-Meteo weather, The Shops at Wailea events page, The Snorkel Store Maui Snorkel Report, NWS Honolulu surf forecast, Open-Meteo marine, NOAA tide predictions, Maui Now and other Maui event calendars. Imagery © Esri and its partners.

## Tests

`tests/` holds an automated suite (Node's built-in test runner plus Playwright):

- **logic** — the page's own functions with a fixed clock: Hawaiʻi dates, tides, surf ratings, live swell, weather parsing, Snorkel Store parsing, permanent venue schedules, event de-duplication, after-work timing, Ask ranking, Milky Way season and meteor showers.
- **data** — checks `data/*.json` (written by the scheduled tasks) for missing fields, off-island coordinates, bad dates and stray email addresses.
- **visitor** — Kamaʻāina/Visitor choice, trip setup, starring events, meals and notes, reloads, the calendar file, and two people editing one shared trip (with a stand-in for Firebase).
- **ui** — what you see and tap: brief order, Kīhei weather, retry after a failed load, sections closed on start, South Maui Activities, the Ask box, Look Ahead, restaurant tab, snorkel caching, town and cam cards, stargazing tabs, phone layout.

Every outside service (weather, swell, Snorkel Store, imagery, map libraries) is answered locally, so the tests run offline and give the same result every time.

```
cd tests
npm install
npx playwright install chromium   # first time only
npm test
```

## Turning on shared trips (Firebase, free Spark plan)

1. Go to console.firebase.google.com, **Add project** (any name, e.g. maui-day-map). Google Analytics is not needed.
2. **Build → Firestore Database → Create database**, production mode, location `us-west1` (or any).
3. In Firestore, open the **Rules** tab, replace everything with the contents of `firestore.rules`, and **Publish**.
4. **Project settings (gear) → Your apps → Web (`</>`)**, register an app (no hosting), and copy the `firebaseConfig` object.
5. Put it in `firebase-config.js`: `window.MDM_FIREBASE = { apiKey: "...", authDomain: "...", projectId: "...", ... };`

These config values identify the project; they are not passwords. The rules allow reading and editing one trip at a time by its long random id, and nothing else.
