// Central settings. Edit here rather than inside components.
// (Colours are not here: they all live in src/theme.js.)

// BASEMAP AND VIEW

// Free basemaps that need no API key.
export const BASEMAPS = [
  { id: 'fiord', title: 'Dark blue', style: 'https://tiles.openfreemap.org/styles/fiord' },
  { id: 'dark', title: 'Dark', style: 'https://tiles.openfreemap.org/styles/dark' },
  { id: 'positron', title: 'Light', style: 'https://tiles.openfreemap.org/styles/positron' },
  { id: 'liberty', title: 'Streets', style: 'https://tiles.openfreemap.org/styles/liberty' },
  {
    id: 'satellite',
    title: 'Satellite',
    style: {
      version: 8,
      sources: {
        esri: {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
        },
      },
      // Fonts for map labels (the place names) on this raster basemap.
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      layers: [{ id: 'esri', type: 'raster', source: 'esri' }],
    },
  },
];

// Hide the basemap's own labels (towns, roads...) so the historical place names stand alone.
export const BASEMAP_LABELS = false;

// Initial view: St Vincent and the northern Grenadines.
export const INITIAL_VIEW = { center: [-61.2, 13.08], zoom: 9.3 };

// TIMELINE
// How far you can zoom out (the outer limits), and what is shown on load.
// The part of the timeline in view is the time filter for the map.
export const TIMELINE_BOUNDS = [new Date('1650-01-01T00:00:00Z'), new Date('2027-03-31T23:59:59Z')];
export const DEFAULT_TIME_WINDOW = [new Date('1700-01-01T00:00:00Z'), new Date('1800-12-31T23:59:59Z')];
// Date scrubber: the "current" date on load, and how it filters events.
// Modes: 'before' (up to and including the date), 'on', 'after' (from the date on), 'off'.
export const DEFAULT_CURRENT_DATE = new Date('1797-03-09T00:00:00Z');
export const DEFAULT_DATE_MODE = 'before';
// Precision of the current date follows the zoom: visible span (in years) above which
// the date is read as a year, else as a month, else as a day.
export const DATE_PRECISION_YEARS_ABOVE = 40;
export const DATE_PRECISION_MONTHS_ABOVE = 2;
// Deepest zoom: the shortest span the timeline can show, in days.
export const MIN_VISIBLE_DAYS = 7;

// EVENTS
// Event colours are in src/theme.js. Set COLOR_BY_PHASE to true to colour events by phase.
export const COLOR_BY_PHASE = false;

// Filter groups shown in the left panel, in order.
export const FILTER_GROUPS = [
  { id: 'phase', title: 'Phases' },
  { id: 'theme', title: 'Themes' },
];

// PLACE NAMES
// Who controlled each place, and so whose name is the "main" one (larger, bold), is set
// per place in the sheet: Places_Dir column "Controlling language (by period)".
// With the date filter off, places show their present-day name (Places_Dir "Place Name").
export const TODAY_LANGUAGE = 'Present-day name';
// Label sizes (px). Secondary names are drawn at NAME_SECOND_SCALE of the main size.
export const NAME_MAIN_SIZE = 12;
export const NAME_SECOND_SCALE = 0.85;
// Zoomed out (below PLACES_ALL_FROM_ZOOM) only the KEY_PLACES most relevant places show
// (relevance = events at the place + names recorded). Zoomed in, all places show.
export const KEY_PLACES = 15;
export const PLACES_ALL_FROM_ZOOM = 9;

// HMS EXPERIMENT VOYAGE (1797)
// Where the Caribs are on each leg; the periods themselves are set in scripts/build_voyage.py.
export const VOYAGE_STATUS_LABELS = {
  before: 'Before the Caribs came on board',
  experiment: 'Caribs on board HMS Experiment',
  convoy: 'Caribs on the transports, escorted by HMS Experiment',
  after: 'After the Caribs were landed at Roatán',
};
// Show the legs without the Caribs (Martinique before, Roatán to Halifax after) as a faint line.
export const VOYAGE_SHOW_OTHER_LEGS = true;
// Switching the layer on frames the legs with the Caribs (St Vincent to Roatán).
export const VOYAGE_FIT_ON_SHOW = true;
