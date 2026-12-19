# Balliceaux map platform (skeleton)

A static web map platform for research on the Garifuna genocide on Balliceaux,
St Vincent (1796–97). This is the **structural skeleton**: layout, shared state,
map, timeline and data loading. Real data so far: the place names (`places.json`);
events, filters and sources are empty until their data is added.

Stack: React + Vite, MapLibre GL JS, D3 (timeline). No server, no database:
the build is a folder of static files that can be hosted anywhere (GitHub Pages,
Netlify, any web server).

## Run locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # development server at http://localhost:5173
npm run build      # static site in dist/
npm run preview    # serve the built site locally
```

## Layout

| Area | Component | Role |
| --- | --- | --- |
| Left | `src/components/LayersPanel.jsx` | Map layers + categorical filters (phases, themes) |
| Centre | `src/components/MapView.jsx` | MapLibre map: pan, zoom, hover, select |
| Map right edge | `src/components/ControlsBox.jsx` | Small controls box (zoom, reset, basemap, legend) — placeholder contents |
| Right | `src/components/SourcesPanel.jsx` | Event details + sources; opens when an event is selected |
| Bottom | `src/components/Timeline.jsx` | Zoomable timeline (scroll/pinch to zoom, drag to pan, 1650 to March 2027, opens on 1700–1800). The span in view filters the map. A draggable date marker (default 9 March 1797) filters events before / on / after that date, or is off; its precision (year, month, day) follows the zoom. Click a point to select |

All panels read and write one shared store (`src/state/store.jsx`):
active filters, time window, selected and hovered event, visible layers and basemap.
Changing any of them updates every panel.

Settings (basemaps, initial view, time range, colours, filter groups) live in `src/config.js`.
**All colours live in `src/theme.js`** (provisional blues and greens). The map,
the timeline and the CSS all read from it, so changing a value there recolours the
whole platform. Layer colours are set per layer in `public/data/layers.json`.
Layout and typography are in `src/styles.css`.

If the project folder's path contains a colon (`:`), `npm run dev` fails. Start the
dev server with `node node_modules/vite/bin/vite.js` instead.

## Data files (`public/data/`)

Modelled on timemap-style platforms (Forensic Architecture / Berta Cáceres):

- `events.json`: one object per event: `id`, `title`, `date` (ISO), `description`,
  `location`, `latitude`, `longitude`, `precision`, `associations` (ids), `sources` (ids).
- `associations.json`: filter categories: `id`, `group` (`phase` or `theme`), `title`.
- `sources.json`: `id`, `title`, `type`, `date`, `archive`, `url`, `description`.
- `layers.json`: registry of GeoJSON layers: `id`, `title`, `group`, `file`,
  `type` (`line`, `fill` or `circle`), `color`, `dashed`, `visible`.
- `geojson/*.geojson`: layer geometries in WGS84 (EPSG:4326).
- `places.json`: places with their historical names (real data). **Do not edit by hand**:
  it is built from the "Balliceaux Historical Data Master" sheet (tabs Places_Dir,
  GPKG_toponyms, Toponym_Changes). Download the sheet as .xlsx, then run
  `pip install openpyxl` (once) and
  `python3 scripts/build_places.py <Master sheet.xlsx> <Archival Database.xlsx>`
  (the second file adds each reference's archive ID, title, date, author, archive and link).
  The script lists the places and names it left out (no coordinates, no date).

### Place names on the map

Each place is a point coloured by the language of its name, with its names above it.
The names follow the timeline's date marker: names recorded at that date (year, month
or day, by zoom). Every place always shows: with no name recorded at that date, it shows
in grey the last names recorded before it, or else its present-day name. The name in
the language of the group controlling the place at that date is the main name (bold);
if there is none, the newest name is. The others are listed below it, smaller. Who
controlled each place, and when, is the Places_Dir column "Controlling language (by
period)", written like `until 1763: Kalinago (Garifuna); 1763-1779: English; from 1783: English`.
With the date filter off, places show their present-day name (Toponym_Changes
"Place today", else Places_Dir "Place Name"). Zoomed out (below `PLACES_ALL_FROM_ZOOM`) only the `KEY_PLACES`
most relevant places show (events at the place + names recorded); zoomed in, all of them.
Labels that still overlap hide, most relevant first.
Click a place (its point or names) to list in the right panel every reference that
mentions it: the sources of its names in GPKG_toponyms (oldest first, with the names each
records), then the other sources in Places_Dir "Sources" (full citation from Sources_Dir). Basemap labels are off (`BASEMAP_LABELS` in config.js);
language colours are in `src/theme.js`.

### HMS Experiment voyage (1797)

Layer "HMS Experiment, 1797" (off on load; switching it on frames St Vincent to Roatán).
`voyage.json` is built from the Master sheet tabs Voyage_HMS_Experiment and
Voyage_bearings. **Do not edit by hand**: download the sheet as .xlsx and run
`python3 scripts/build_voyage.py ~/Downloads/Balliceaux\ Historical\ Data\ Master.xlsx`.

- Route: one line between each pair of logged noon positions (map_lat / map_lon),
  coloured by where the Caribs are: amber = on board the Experiment (3 to 10 Mar),
  orange = on the transports she escorted (11 Mar to 11 Apr, landing at Roatán),
  thin grey = the legs before and after. The periods are set in `CARIB_PERIODS` in the
  script; hide the grey legs with `VOYAGE_SHOW_OTHER_LEGS` in config.js.
- Dashed: days with no position in the log, so the line is drawn straight across.
- Large dots: the five days the journal mentions the Caribs (hover for its words).
  Small black dots: anchorages, with the days in harbour. Small rings: ship positions
  worked out from landmark bearings (from zoom 5).
- The timeline date marker drives it: legs after the date are faint, and at month or
  day zoom a white dot shows where the ship is on that date.
- Positions are the log's own, mostly dead reckoning; the Jamaica to Roatán longitudes
  seem about 1.5° too far east (see the notes under the sheet table).

### Data rules

- **Never put exact coordinates of human remains in any file in this repository.**
  Everything here is public once deployed. Use generalised probability areas only.
- All text is rendered as plain text (no raw HTML), so data cannot inject markup.

## Basemaps

No API keys are needed. Dark blue (default), Dark, Light and Streets come from [OpenFreeMap](https://openfreemap.org)
(OpenStreetMap data). Satellite uses Esri World Imagery tiles; check Esri's terms
before public launch or replace it.
