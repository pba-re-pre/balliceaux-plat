// Centre: the MapLibre map. Draws events, place names, the HMS Experiment voyage and any
// GeoJSON layers from layers.json; handles hover popups and clicking an event to select it.
// The map itself is created once; later effects push new data and settings into it.
import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
// Bundlers move the library, so tell MapLibre where its web worker file ends up.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useStore, useVisibleEvents, usePlacesGeoJSON, useVoyageGeoJSON, eventColor } from '../state/store.jsx';
import {
  BASEMAPS, INITIAL_VIEW, BASEMAP_LABELS, NAME_MAIN_SIZE, NAME_SECOND_SCALE, PLACES_ALL_FROM_ZOOM,
  VOYAGE_SHOW_OTHER_LEGS, VOYAGE_FIT_ON_SHOW,
} from '../config.js';
import { PALETTE, NO_DATA_COLOR, VOYAGE_COLORS } from '../theme.js';
import { caribBounds } from '../voyage.js';
import ControlsBox from './ControlsBox.jsx';

maplibregl.setWorkerUrl(workerUrl);

// Map layer ids of the place names: [points, labels] for zoomed out and zoomed in.
const PLACE_LAYERS = { out: ['places-points-key', 'places-key'], in: ['places-points', 'places'] };
const PLACE_CLICKABLE = [...PLACE_LAYERS.out, ...PLACE_LAYERS.in];
// Ring around the selected place.
const PLACE_SELECTED = 'places-selected';
// Map layer ids of the HMS Experiment voyage, bottom to top. All of them show a text on hover.
// The grey legs (before and after the Caribs) are left out when VOYAGE_SHOW_OTHER_LEGS is false.
const VOYAGE_LAYERS = [
  ...(VOYAGE_SHOW_OTHER_LEGS ? ['voyage-other', 'voyage-other-gap'] : []),
  'voyage-caribs', 'voyage-caribs-gap', 'voyage-fixes', 'voyage-stops', 'voyage-moments', 'voyage-ship',
];
// The map layer ids that belong to one entry of layers.json.
const layerIdsOf = (layer) => layer.type === 'places' ? [...PLACE_CLICKABLE, PLACE_SELECTED]
  : layer.type === 'voyage' ? VOYAGE_LAYERS : [layer.id];

// Paint of plain GeoJSON layers (layers.json type 'fill', 'circle' or 'line').
const simplePaint = (layer) => ({
  fill: { 'fill-color': layer.color, 'fill-opacity': 0.25 },
  circle: { 'circle-color': layer.color, 'circle-radius': 4 },
  line: { 'line-color': layer.color, 'line-width': 2, ...(layer.dashed ? { 'line-dasharray': [2, 2] } : {}) },
});

// Events -> GeoJSON points for the map.
function eventsToGeoJSON(events) {
  return {
    type: 'FeatureCollection',
    features: events.map((e) => ({
      type: 'Feature',
      id: e.id,
      properties: { id: e.id, title: e.title, date: e.date, color: eventColor(e) },
      geometry: { type: 'Point', coordinates: [e.longitude, e.latitude] },
    })),
  };
}

// Place names: a coloured point (language of the main name) with the names above it.
// Two zoom bands: zoomed out only key places, zoomed in all. Labels that would still
// overlap are hidden, most relevant places (rank) first.
function addPlaces(map, data, visibility, selectedPlaceId) {
  if (map.getSource('places')) return;
  map.addSource('places', { type: 'geojson', data });
  const bands = [
    [PLACE_LAYERS.out, { maxzoom: PLACES_ALL_FROM_ZOOM, filter: ['get', 'key'] }],
    [PLACE_LAYERS.in, { minzoom: PLACES_ALL_FROM_ZOOM }],
  ];
  for (const [[pointsId, labelsId], zoom] of bands) {
    map.addLayer({
      id: pointsId, type: 'circle', source: 'places', layout: { visibility }, ...zoom,
      paint: {
        'circle-color': ['get', 'color'],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 2.5, 11, 5],
      },
    });
    map.addLayer({
      id: labelsId, type: 'symbol', source: 'places', ...zoom,
      layout: {
        visibility,
        // Main name in bold, then (smaller, regular) the other names, one per line.
        'text-field': ['format',
          ['get', 'main'], { 'text-font': ['literal', ['Noto Sans Bold']] },
          ['get', 'gap'], {},
          ['get', 'second'], { 'font-scale': NAME_SECOND_SCALE, 'text-font': ['literal', ['Noto Sans Regular']] },
        ],
        'text-font': ['Noto Sans Regular'],
        'text-size': NAME_MAIN_SIZE,
        'text-anchor': 'bottom',
        'text-offset': [0, -0.6],
        'text-line-height': 1.15,
        'symbol-sort-key': ['-', ['get', 'rank']],
      },
      paint: {
        'text-color': ['case', ['get', 'noData'], NO_DATA_COLOR, PALETTE.text],
        'text-halo-color': 'rgba(0, 0, 0, 0.55)',
        'text-halo-width': 1,
      },
    });
  }
  map.addLayer({
    id: PLACE_SELECTED, type: 'circle', source: 'places', layout: { visibility },
    filter: ['==', ['get', 'id'], selectedPlaceId ?? ''],
    paint: { 'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': PALETTE.highlight, 'circle-stroke-width': 2 },
  });
}

// HMS Experiment voyage. Route coloured by where the Caribs are; legs after the
// timeline date are faint; dashed where the log gives no position in between.
// Drawn under the place names.
function addVoyage(map, data, visibility) {
  if (map.getSource('voyage')) return;
  map.addSource('voyage', { type: 'geojson', data });
  const before = map.getLayer('places-points-key') ? 'places-points-key' : undefined;
  const add = (layer) => map.addLayer({ source: 'voyage', ...layer, layout: { visibility, ...layer.layout } }, before);
  const kind = (k) => ['==', ['get', 'kind'], k];
  const travelledOpacity = ['case', ['get', 'travelled'], 1, 0.35];

  // Route lines: legs with / without the Caribs, each solid or dashed (gap in the log).
  const caribs = ['in', ['get', 'status'], ['literal', ['experiment', 'convoy']]];
  const route = (id, onCaribs, gap) => add({
    id, type: 'line',
    filter: ['all', kind('route'), onCaribs ? caribs : ['!', caribs], ['==', ['get', 'gap'], gap]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['match', ['get', 'status'], 'experiment', VOYAGE_COLORS.experiment, 'convoy', VOYAGE_COLORS.convoy, VOYAGE_COLORS.before],
      'line-width': onCaribs ? 3 : 1.2,
      'line-opacity': ['case', ['get', 'travelled'], onCaribs ? 1 : 0.7, 0.3],
      ...(gap ? { 'line-dasharray': [1.5, 2] } : {}),
    },
  });
  if (VOYAGE_SHOW_OTHER_LEGS) {
    route('voyage-other', false, false);
    route('voyage-other-gap', false, true);
  }
  route('voyage-caribs', true, false);
  route('voyage-caribs-gap', true, true);

  // Small rings: positions from landmark bearings (from zoom 5).
  add({
    id: 'voyage-fixes', type: 'circle', minzoom: 5, filter: kind('fix'),
    paint: { 'circle-radius': 2.5, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': VOYAGE_COLORS.fix, 'circle-stroke-width': 1, 'circle-stroke-opacity': ['*', 0.7, travelledOpacity] },
  });
  // Black dots: anchorages (amber ring if the Caribs were on board).
  add({
    id: 'voyage-stops', type: 'circle', filter: kind('stop'),
    paint: {
      'circle-radius': 4, 'circle-color': '#000000', 'circle-opacity': travelledOpacity,
      'circle-stroke-color': ['case', ['get', 'caribs'], VOYAGE_COLORS.experiment, VOYAGE_COLORS.before],
      'circle-stroke-width': 1.5, 'circle-stroke-opacity': travelledOpacity,
    },
  });
  // Large dots: days the journal mentions the Caribs.
  add({
    id: 'voyage-moments', type: 'circle', filter: kind('moment'),
    paint: {
      'circle-radius': 6, 'circle-opacity': travelledOpacity, 'circle-stroke-opacity': travelledOpacity,
      'circle-color': ['match', ['get', 'status'], 'experiment', VOYAGE_COLORS.experiment, VOYAGE_COLORS.convoy],
      'circle-stroke-color': PALETTE.highlight, 'circle-stroke-width': 1.5,
    },
  });
  // White dot: the ship at the timeline date.
  add({
    id: 'voyage-ship', type: 'circle', filter: kind('ship'),
    paint: {
      'circle-radius': 8, 'circle-color': PALETTE.highlight,
      'circle-stroke-color': ['match', ['get', 'status'], 'experiment', VOYAGE_COLORS.experiment, 'convoy', VOYAGE_COLORS.convoy, VOYAGE_COLORS.before],
      'circle-stroke-width': 3,
    },
  });
}

// Event points, plus a ring around the selected one.
function addEvents(map, events, selectedId) {
  if (map.getSource('events')) return;
  map.addSource('events', { type: 'geojson', data: eventsToGeoJSON(events) });
  const hovered = ['boolean', ['feature-state', 'hover'], false];
  map.addLayer({
    id: 'events', type: 'circle', source: 'events',
    paint: {
      'circle-color': ['get', 'color'],
      'circle-opacity': 0.85,
      'circle-radius': ['case', hovered, 9, 7],
      'circle-stroke-color': PALETTE.highlight,
      'circle-stroke-width': ['case', hovered, 1.5, 0],
    },
  });
  map.addLayer({
    id: 'events-selected', type: 'circle', source: 'events',
    filter: ['==', ['get', 'id'], selectedId ?? ''],
    paint: { 'circle-radius': 12, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': PALETTE.highlight, 'circle-stroke-width': 2 },
  });
}

export default function MapView() {
  const { state, dispatch } = useStore();
  const visibleEvents = useVisibleEvents();
  const placesGeo = usePlacesGeoJSON();
  const voyageGeo = useVoyageGeoJSON();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  // Latest values for map handlers, which outlive a render (style reloads).
  const latest = useRef({});
  latest.current = { visibleEvents, placesGeo, voyageGeo, state };

  // Add our sources and layers on top of the basemap. Runs on first load and after
  // each basemap change (changing the style removes them).
  function addOverlays(map) {
    const { state, visibleEvents, placesGeo, voyageGeo } = latest.current;

    // Hide the basemap's own labels so the historical place names stand alone.
    if (!BASEMAP_LABELS) {
      for (const l of map.getStyle().layers) {
        if (l.type === 'symbol') map.setLayoutProperty(l.id, 'visibility', 'none');
      }
    }

    for (const layer of state.domain.layers) {
      const visibility = state.app.visibleLayers.includes(layer.id) ? 'visible' : 'none';
      if (layer.type === 'places') addPlaces(map, placesGeo, visibility, state.app.selectedPlaceId);
      else if (layer.type === 'voyage') addVoyage(map, voyageGeo, visibility);
      else if (!map.getSource(layer.id)) {
        // Plain GeoJSON file in public/data/: fill, circle or (default) line.
        const url = new URL(`${import.meta.env.BASE_URL}data/${layer.file}`, window.location.href);
        map.addSource(layer.id, { type: 'geojson', data: `${url}` });
        const type = layer.type === 'fill' || layer.type === 'circle' ? layer.type : 'line';
        map.addLayer({ id: layer.id, type, source: layer.id, layout: { visibility }, paint: simplePaint(layer)[type] });
      }
    }

    addEvents(map, visibleEvents, state.app.selectedId);
  }

  // Create the map once, with its popup, scale bar and mouse handlers.
  useEffect(() => {
    const basemap = BASEMAPS.find((b) => b.id === latest.current.state.app.basemap) ?? BASEMAPS[0];
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: basemap.style,
      center: INITIAL_VIEW.center,
      zoom: INITIAL_VIEW.zoom,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    // One popup for all hover texts. setText, never setHTML: data is shown as plain text.
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10 });
    map.addControl(new maplibregl.ScaleControl(), 'bottom-left');
    map.on('style.load', () => addOverlays(map));

    // Hovering an event: enlarge it, show its date and title, tell the timeline.
    let hovered = null;
    const unhover = () => {
      if (hovered !== null) map.setFeatureState({ source: 'events', id: hovered }, { hover: false });
    };
    map.on('mousemove', 'events', (e) => {
      const f = e.features[0];
      unhover();
      hovered = f.id;
      map.setFeatureState({ source: 'events', id: hovered }, { hover: true });
      map.getCanvas().style.cursor = 'pointer';
      popup.setLngLat(f.geometry.coordinates).setText(`${f.properties.date} · ${f.properties.title}`).addTo(map);
      dispatch({ type: 'HOVER', id: f.properties.id });
    });
    map.on('mouseleave', 'events', () => {
      unhover();
      hovered = null;
      map.getCanvas().style.cursor = '';
      popup.remove();
      dispatch({ type: 'HOVER', id: null });
    });

    // Hovering the voyage: show the date, place and journal words of what is under the mouse.
    let voyageHover = false;
    map.on('mousemove', (e) => {
      const layers = VOYAGE_LAYERS.filter((id) => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none');
      const f = layers.length ? map.queryRenderedFeatures(e.point, { layers })[0] : null;
      if (f) {
        voyageHover = true;
        map.getCanvas().style.cursor = 'pointer';
        popup.setLngLat(e.lngLat).setText(f.properties.label).addTo(map);
      } else if (voyageHover) {
        voyageHover = false;
        map.getCanvas().style.cursor = '';
        popup.remove();
      }
    });

    // Click: select the event under the mouse, else the place (its point or names),
    // else clear the selection. A selected place lists its references in the right panel.
    const visible = (ids) => ids.filter((id) => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none');
    map.on('click', (e) => {
      const event = map.queryRenderedFeatures(e.point, { layers: visible(['events']) })[0];
      if (event) return dispatch({ type: 'SELECT', id: event.properties.id });
      const place = map.queryRenderedFeatures(e.point, { layers: visible(PLACE_CLICKABLE) })[0];
      dispatch({ type: 'SELECT_PLACE', id: place ? place.properties.id : null });
    });
    // Pointer over places, to show they can be clicked.
    for (const id of PLACE_CLICKABLE) {
      map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
    }

    return () => map.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the map's data in step with the filters and the date scrubber.
  useEffect(() => { mapRef.current?.getSource('events')?.setData(eventsToGeoJSON(visibleEvents)); }, [visibleEvents]);
  useEffect(() => { mapRef.current?.getSource('places')?.setData(placesGeo); }, [placesGeo]);
  useEffect(() => { mapRef.current?.getSource('voyage')?.setData(voyageGeo); }, [voyageGeo]);

  // Switching the voyage on frames the legs with the Caribs.
  const voyageOn = state.app.visibleLayers.includes('voyage');
  const voyageWasOn = useRef(voyageOn);
  useEffect(() => {
    const bounds = caribBounds(state.domain.voyage);
    if (VOYAGE_FIT_ON_SHOW && voyageOn && !voyageWasOn.current && bounds) {
      // Extra padding on the right: the controls box covers that edge.
      mapRef.current?.fitBounds(bounds, { padding: { top: 50, bottom: 50, left: 50, right: 280 }, maxZoom: 7 });
    }
    voyageWasOn.current = voyageOn;
  }, [voyageOn, state.domain.voyage]);

  // Move the ring to the selected place.
  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer(PLACE_SELECTED)) map.setFilter(PLACE_SELECTED, ['==', ['get', 'id'], state.app.selectedPlaceId ?? '']);
  }, [state.app.selectedPlaceId]);

  // Move the ring to the selected event.
  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer('events-selected')) {
      map.setFilter('events-selected', ['==', ['get', 'id'], state.app.selectedId ?? '']);
    }
  }, [state.app.selectedId]);

  // Show or hide map layers as they are switched on and off in the left panel.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const layer of state.domain.layers) {
      const visibility = state.app.visibleLayers.includes(layer.id) ? 'visible' : 'none';
      for (const id of layerIdsOf(layer)) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
      }
    }
  }, [state.app.visibleLayers, state.domain.layers]);

  // Swap the basemap (skipped on first render: the map was just created with it).
  // Our overlays are re-added on style.load.
  const firstBasemap = useRef(true);
  useEffect(() => {
    if (firstBasemap.current) { firstBasemap.current = false; return; }
    const basemap = BASEMAPS.find((b) => b.id === state.app.basemap);
    if (basemap) mapRef.current?.setStyle(basemap.style, { diff: false });
  }, [state.app.basemap]);

  // Fly to the selected event when it is chosen elsewhere (e.g. timeline) and is off screen.
  useEffect(() => {
    const event = state.domain.events.find((e) => e.id === state.app.selectedId);
    const map = mapRef.current;
    if (!event || !map) return;
    if (!map.getBounds().contains([event.longitude, event.latitude])) {
      map.flyTo({ center: [event.longitude, event.latitude], zoom: Math.max(map.getZoom(), 8) });
    }
  }, [state.app.selectedId, state.domain.events]);

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="map" />
      <ControlsBox mapRef={mapRef} />
    </div>
  );
}
