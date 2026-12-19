// Page layout: left panel | map | right panel (only when an event or place is selected),
// timeline across the bottom. The grid itself is in styles.css (.app).
import { StoreProvider, useStore } from './state/store.jsx';
import LayersPanel from './components/LayersPanel.jsx';
import MapView from './components/MapView.jsx';
import SourcesPanel from './components/SourcesPanel.jsx';
import Timeline from './components/Timeline.jsx';

function Shell() {
  const { state } = useStore();
  // Wait for the data files before drawing anything.
  if (state.error) return <div className="message">Error: {state.error}</div>;
  if (!state.loaded) return <div className="message">Loading…</div>;
  const selected = Boolean(state.app.selectedId || state.app.selectedPlaceId);
  return (
    <div className={`app ${selected ? 'with-sources' : ''}`}>
      <LayersPanel />
      <main className="map-area">
        <MapView />
      </main>
      {selected && <SourcesPanel />}
      <Timeline />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
