// Small box on the map's right edge: zoom buttons, basemap choice and the legend.
// The legend only lists what is on the map (layers switched on, languages in the data).
import { useState } from 'react';
import { useStore } from '../state/store.jsx';
import {
  BASEMAPS, INITIAL_VIEW, COLOR_BY_PHASE, TODAY_LANGUAGE, VOYAGE_STATUS_LABELS, VOYAGE_SHOW_OTHER_LEGS,
} from '../config.js';
import { EVENT_COLOR, PHASE_COLORS, LANGUAGE_COLORS, darkerTone, VOYAGE_COLORS } from '../theme.js';

// One legend line: a swatch (dot, line, ring...) and its text.
function LegendRow({ swatch = 'dot', color, style, children }) {
  return (
    <div className="legend-row">
      <span className={`swatch ${swatch}`} style={{ background: color, ...style }} />
      {children}
    </div>
  );
}

export default function ControlsBox({ mapRef }) {
  const { state, dispatch } = useStore();
  const [open, setOpen] = useState(true);
  // Read the map when clicked: it does not exist yet on the first render.
  const map = () => mapRef.current;
  const placesOn = state.app.visibleLayers.includes('places');
  const voyageOn = state.app.visibleLayers.includes('voyage');
  // Languages that occur in the data, in the order of the colour table.
  const used = new Set(state.domain.places.flatMap((p) => p.names.map((n) => n.language)));
  const languages = Object.keys(LANGUAGE_COLORS).filter((l) => used.has(l) || l === TODAY_LANGUAGE);
  // Voyage route colours shown in the legend.
  const voyageStatuses = ['experiment', 'convoy', ...(VOYAGE_SHOW_OTHER_LEGS ? ['before'] : [])];

  return (
    <div className={`controls-box ${open ? 'open' : ''}`}>
      <button className="controls-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="chevron">{open ? '▾' : '▸'}</span> Controls
      </button>
      {open && (
        <div className="controls-body">
          {/* Zoom in / out / back to the initial view */}
          <div className="btn-row">
            <button title="Zoom in" onClick={() => map()?.zoomIn()}>+</button>
            <button title="Zoom out" onClick={() => map()?.zoomOut()}>−</button>
            <button title="Reset view" onClick={() => map()?.flyTo({ ...INITIAL_VIEW, bearing: 0, pitch: 0 })}>⟲</button>
          </div>

          <label className="field">
            Basemap
            <select value={state.app.basemap} onChange={(e) => dispatch({ type: 'SET_BASEMAP', id: e.target.value })}>
              {BASEMAPS.map((b) => (
                <option key={b.id} value={b.id}>{b.title}</option>
              ))}
            </select>
          </label>

          <div className="legend">
            <strong>Legend</strong>
            {!COLOR_BY_PHASE && <LegendRow color={EVENT_COLOR}>Event</LegendRow>}

            {placesOn && (
              <>
                <div className="legend-sub">Place names, by language</div>
                {languages.map((l) => <LegendRow key={l} color={LANGUAGE_COLORS[l]}>{l}</LegendRow>)}
                <LegendRow color={darkerTone(LANGUAGE_COLORS['Kalinago (Garifuna)'])}>Darker: no name recorded at this date</LegendRow>
              </>
            )}

            {voyageOn && (
              <>
                <div className="legend-sub">HMS Experiment, 1797</div>
                {voyageStatuses.map((s) => (
                  <LegendRow key={s} swatch="line" color={VOYAGE_COLORS[s]}>
                    {s === 'before' ? 'Other legs' : VOYAGE_STATUS_LABELS[s]}
                  </LegendRow>
                ))}
                <LegendRow swatch="line dashed">No position logged</LegendRow>
                <LegendRow color={VOYAGE_COLORS.convoy} style={{ boxShadow: '0 0 0 1.5px #fff' }}>Journal mentions the Caribs</LegendRow>
                <LegendRow color="#fff">Ship at the timeline date</LegendRow>
                <LegendRow swatch="ring">Anchorage / bearing fix</LegendRow>
              </>
            )}

            {/* Only when events are coloured by phase */}
            {COLOR_BY_PHASE && state.domain.associations.filter((a) => a.group === 'phase').map((p) => (
              <LegendRow key={p.id} color={PHASE_COLORS[p.id]}>{p.title}</LegendRow>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
