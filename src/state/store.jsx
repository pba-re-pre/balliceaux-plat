// Shared app state (timemap-style): one store drives every panel.
// `domain` holds the data loaded from public/data/ (never changes after loading);
// `app` holds what the visitor has chosen (filters, dates, selection, layers, basemap).
// Components read it with useStore() and change it with dispatch({ type: ... }).
import { createContext, useContext, useEffect, useMemo, useReducer } from 'react';
import * as d3 from 'd3';
import {
  DEFAULT_TIME_WINDOW, DEFAULT_CURRENT_DATE, DEFAULT_DATE_MODE,
  DATE_PRECISION_YEARS_ABOVE, DATE_PRECISION_MONTHS_ABOVE, COLOR_BY_PHASE,
} from '../config.js';
import { EVENT_COLOR, PHASE_COLORS } from '../theme.js';
import { placesToGeoJSON } from '../places.js';
import { voyageToGeoJSON } from '../voyage.js';

// The data files loaded at start-up, in this order.
const DATA_FILES = ['events', 'associations', 'sources', 'layers', 'places', 'voyage'];

const initialState = {
  loaded: false,
  error: null,
  domain: { events: [], associations: [], sources: [], layers: [], places: [], voyage: null },
  app: {
    filters: [],                       // active association ids (left panel)
    timeWindow: DEFAULT_TIME_WINDOW,   // [start, end] Date: the span visible on the timeline
    currentDate: DEFAULT_CURRENT_DATE, // date set by the timeline scrubber
    dateMode: DEFAULT_DATE_MODE,       // 'before' | 'on' | 'after' | 'off'
    selectedId: null,                  // selected event id (opens the right panel)
    selectedPlaceId: null,             // selected place id (right panel lists its references)
    hoveredId: null,                   // event under the mouse (map or timeline)
    visibleLayers: [],                 // ids of map layers switched on
    basemap: 'fiord',
  },
};

// Add the id to the list if missing, remove it if present.
const toggle = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

// Every change to the state goes through here: action.type says what changed.
function reducer(state, action) {
  const set = (changes) => ({ ...state, app: { ...state.app, ...changes } });
  switch (action.type) {
    case 'LOADED': {
      // Layers marked "visible" in layers.json start switched on.
      const visibleLayers = action.domain.layers.filter((l) => l.visible).map((l) => l.id);
      return { ...state, loaded: true, domain: action.domain, app: { ...state.app, visibleLayers } };
    }
    case 'ERROR': return { ...state, error: action.error };
    case 'TOGGLE_FILTER': return set({ filters: toggle(state.app.filters, action.id) });
    case 'CLEAR_FILTERS': return set({ filters: [] });
    case 'SET_TIME_WINDOW': return set({ timeWindow: action.window });
    case 'SET_CURRENT_DATE': return set({ currentDate: action.date });
    case 'SET_DATE_MODE': return set({ dateMode: action.mode });
    // One selection at a time: an event or a place.
    case 'SELECT': return set({ selectedId: action.id, selectedPlaceId: null });
    case 'SELECT_PLACE': return set({ selectedPlaceId: action.id, selectedId: null });
    case 'HOVER': return set({ hoveredId: action.id });
    case 'TOGGLE_LAYER': return set({ visibleLayers: toggle(state.app.visibleLayers, action.id) });
    case 'SET_BASEMAP': return set({ basemap: action.id });
    default: return state;
  }
}

const StoreContext = createContext(null);

// Load one file from public/data/ (works under any sub-path thanks to BASE_URL).
async function fetchJson(name) {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`);
  if (!res.ok) throw new Error(`Could not load data/${name}.json (${res.status})`);
  return res.json();
}

// Wraps the app: loads all data files once, then provides { state, dispatch } to every component.
export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  useEffect(() => {
    Promise.all(DATA_FILES.map(fetchJson))
      .then((files) => {
        const domain = Object.fromEntries(DATA_FILES.map((name, i) => [name, files[i]]));
        // Event dates arrive as text ("1796-07-15"): keep a Date beside them for the timeline.
        domain.events = domain.events.map((e) => ({ ...e, datetime: new Date(e.date) }));
        dispatch({ type: 'LOADED', domain });
      })
      .catch((error) => dispatch({ type: 'ERROR', error: error.message }));
  }, []);

  return <StoreContext.Provider value={{ state, dispatch }}>{children}</StoreContext.Provider>;
}

export function useStore() {
  return useContext(StoreContext);
}

// Colour of an event: one colour for all, or (COLOR_BY_PHASE) the colour of its first phase.
export function eventColor(event) {
  if (!COLOR_BY_PHASE) return EVENT_COLOR;
  const phase = event.associations.find((a) => PHASE_COLORS[a]);
  return phase ? PHASE_COLORS[phase] : EVENT_COLOR;
}

// Category filters only (ignores time). Within one group, any match passes;
// across groups, every group with active filters must match.
export function useCategoryFiltered() {
  const { state } = useStore();
  const { events, associations } = state.domain;
  const { filters } = state.app;
  return useMemo(() => {
    if (!filters.length) return events;
    const byGroup = {};
    for (const id of filters) {
      const group = associations.find((a) => a.id === id)?.group ?? 'other';
      (byGroup[group] ||= []).push(id);
    }
    return events.filter((e) => Object.values(byGroup).every((ids) => ids.some((id) => e.associations.includes(id))));
  }, [events, associations, filters]);
}

// DATE SCRUBBER
// The scrubber date is read as a whole year, month or day ("precision"), depending on
// how much time the timeline shows. Each precision has a d3 time interval and a label format.
const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000;
export const PRECISION = {
  year: { interval: d3.utcYear, format: d3.utcFormat('%Y') },
  month: { interval: d3.utcMonth, format: d3.utcFormat('%b %Y') },
  day: { interval: d3.utcDay, format: d3.utcFormat('%-d %b %Y') },
};
export function precisionFor([start, end]) {
  const years = (end - start) / YEAR_MS;
  if (years > DATE_PRECISION_YEARS_ABOVE) return 'year';
  if (years > DATE_PRECISION_MONTHS_ABOVE) return 'month';
  return 'day';
}

// [start, end) of the year, month or day that holds the date.
export function unitOf(date, precision) {
  const { interval } = PRECISION[precision];
  const start = interval.floor(date);
  return [start, interval.offset(start, 1)];
}

// Precision at the current zoom of the timeline.
function usePrecision() {
  const { state } = useStore();
  return precisionFor(state.app.timeWindow);
}

// Test for the date filter. The current date covers its whole year, month or day,
// depending on the precision, and that unit is included in 'before' and 'after'.
export function dateFilterTest(date, mode, precision) {
  if (mode === 'off') return () => true;
  const [unitStart, unitEnd] = unitOf(date, precision);
  if (mode === 'before') return (e) => e.datetime < unitEnd;
  if (mode === 'after') return (e) => e.datetime >= unitStart;
  return (e) => e.datetime >= unitStart && e.datetime < unitEnd; // 'on'
}

export function useDateFilter() {
  const { state } = useStore();
  const { currentDate, dateMode } = state.app;
  const precision = usePrecision();
  return useMemo(() => dateFilterTest(currentDate, dateMode, precision), [currentDate, dateMode, precision]);
}

// Category filters + time window + date filter: what the map shows.
export function useVisibleEvents() {
  const { state } = useStore();
  const [start, end] = state.app.timeWindow;
  const filtered = useCategoryFiltered();
  const passesDate = useDateFilter();
  return useMemo(
    () => filtered.filter((e) => e.datetime >= start && e.datetime <= end && passesDate(e)),
    [filtered, start, end, passesDate]
  );
}

// Place names at the scrubber date (or present-day names when the date filter is off).
export function usePlacesGeoJSON() {
  const { state } = useStore();
  const { currentDate, dateMode } = state.app;
  const { places } = state.domain;
  const precision = usePrecision();
  return useMemo(
    () => (dateMode === 'off' ? placesToGeoJSON(places, null) : placesToGeoJSON(places, currentDate, unitOf(currentDate, precision))),
    [places, currentDate, dateMode, precision]
  );
}

// HMS Experiment voyage at the scrubber date. Legs up to the end of the date's year, month
// or day (by zoom) are "travelled"; the ship is drawn where it is on the date, except when
// the timeline is zoomed out to whole years. With the date filter off, all legs show.
export function useVoyageGeoJSON() {
  const { state } = useStore();
  const { currentDate, dateMode } = state.app;
  const { voyage } = state.domain;
  const precision = usePrecision();
  return useMemo(() => {
    if (dateMode === 'off') return voyageToGeoJSON(voyage, null, null);
    const [, unitEnd] = unitOf(currentDate, precision);
    return voyageToGeoJSON(voyage, unitEnd, precision === 'year' ? null : currentDate);
  }, [voyage, currentDate, dateMode, precision]);
}
