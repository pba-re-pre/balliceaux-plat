// Left panel: title, event count, map layers and category filters (phases, themes).
import { useStore, useVisibleEvents } from '../state/store.jsx';
import { FILTER_GROUPS, COLOR_BY_PHASE } from '../config.js';
import { PALETTE, PHASE_COLORS } from '../theme.js';

// One row with a label, an optional colour swatch and a round toggle (styled in .check).
function Toggle({ checked, onChange, swatch, children }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={onChange} />
      {swatch}
      {children}
    </label>
  );
}

export default function LayersPanel() {
  const { state, dispatch } = useStore();
  const { layers, associations } = state.domain;
  const { visibleLayers, filters } = state.app;
  const visibleCount = useVisibleEvents().length;

  return (
    <aside className="panel left-panel">
      <header className="brand">
        <h1>Balliceaux</h1>
        <p className="subtitle">Work in progress</p>
      </header>

      <p className="count">
        <span className="count-number">{visibleCount}</span> selected events on the timeline
      </p>
      <button className="pill-button" disabled={!filters.length} onClick={() => dispatch({ type: 'CLEAR_FILTERS' })}>
        Reset filters
      </button>

      {/* Map layers from layers.json. Place names get a dot, line layers a line. */}
      <section>
        <h2><span className="chevron">▾</span> Layers</h2>
        {layers.map((layer) => (
          <Toggle
            key={layer.id}
            checked={visibleLayers.includes(layer.id)}
            onChange={() => dispatch({ type: 'TOGGLE_LAYER', id: layer.id })}
            swatch={layer.type === 'places'
              ? <span className="swatch dot" style={{ background: PALETTE.text }} />
              : <span className="swatch line" style={{ background: layer.color }} />}
          >
            {layer.title}
          </Toggle>
        ))}
      </section>

      {/* One section per filter group that has categories in associations.json. */}
      {FILTER_GROUPS.map((group) => {
        const items = associations.filter((a) => a.group === group.id);
        if (!items.length) return null;
        return (
          <section key={group.id}>
            <h2><span className="chevron">▾</span> {group.title}</h2>
            {items.map((a) => (
              <Toggle
                key={a.id}
                checked={filters.includes(a.id)}
                onChange={() => dispatch({ type: 'TOGGLE_FILTER', id: a.id })}
                swatch={COLOR_BY_PHASE && PHASE_COLORS[a.id] && <span className="swatch dot" style={{ background: PHASE_COLORS[a.id] }} />}
              >
                {a.title}
              </Toggle>
            ))}
          </section>
        );
      })}
    </aside>
  );
}
