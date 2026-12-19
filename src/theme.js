// ONE PLACE FOR ALL COLOURS.
import { color as d3color } from 'd3';
// Provisional palette: blues and greens taken from the Berta Cáceres platform
// (re/presentare). Replace these values when the final colours are decided;
// the CSS (as --variables) and the map/timeline both read from here.

export const PALETTE = {
  // Surfaces
  bg: '#000000',            // page and panels
  surface: '#0f1a24',       // timeline track, map background while loading
  rule: '#ffffff',          // 1px panel dividers
  ruleSoft: 'rgba(255, 255, 255, 0.3)',

  // Text
  text: '#ffffff',
  muted: '#a0a0a0',

  // Brand colours
  green: '#00a261',         // primary accent: buttons, active toggles
  greenLight: '#2ecc71',    // events on map and timeline
  blue: '#4c7be1',          // association tags, timeline track

  // Selection / hover ring
  highlight: '#ffffff',
};

// Event colours (map + timeline).
export const EVENT_COLOR = PALETTE.greenLight;
export const PHASE_COLORS = {
  'phase-1': '#7fb3ff',
  'phase-2': PALETTE.blue,
  'phase-3': PALETTE.green,
  'phase-4': PALETTE.greenLight,
};

// Place-name colours, by language of the name (point colour).
export const LANGUAGE_COLORS = {
  'Kalinago (Garifuna)': '#2ecc71',
  Arawak: '#a3e635',
  English: '#4c7be1',
  French: '#f2c14e',
  Spanish: '#e8743b',
  Dutch: '#c77dff',
  Latin: '#9aa5b1',
  'Present-day name': '#ffffff',
};
export const DEFAULT_LANGUAGE_COLOR = '#a0a0a0';
// Places with no name recorded at the timeline date: text in grey, point in a darker
// tone of its language colour (NO_DATA_DARKEN: 0 = same colour, higher = darker).
export const NO_DATA_COLOR = '#7a7a7a';
export const NO_DATA_DARKEN = 1.6;
export const darkerTone = (color) => d3color(color).darker(NO_DATA_DARKEN).formatHex();

// HMS Experiment voyage: route colour by where the Caribs are.
export const VOYAGE_COLORS = {
  experiment: '#ffb000',    // Caribs on board the Experiment (amber, as in the sheet)
  convoy: '#ff6a3d',        // Caribs on the transports in the convoy
  before: '#a0a0a0',        // other legs
  after: '#a0a0a0',
  fix: '#ffffff',           // positions from bearings
};

// Expose the palette to CSS as variables: --bg, --surface, --text, --green, ...
// (camelCase keys become kebab-case: ruleSoft -> --rule-soft). Called once in main.jsx.
export function applyThemeToCss(root = document.documentElement) {
  for (const [key, value] of Object.entries(PALETTE)) {
    const name = '--' + key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
    root.style.setProperty(name, value);
  }
}
