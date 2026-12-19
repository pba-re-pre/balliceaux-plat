// Right panel: details and sources for the selected event, or the references that
// mention the selected place. Opens on a click on the map or timeline; × closes it.
// All text is rendered as plain text (no raw HTML), so data cannot inject markup.
import { useStore, precisionFor, unitOf } from '../state/store.jsx';

// Does a reference's [from, to] years fall within the timeline's date filter?
// Same rule as for events: before / on / after the year, month or day of the date marker.
function inTimeFilter(years, { currentDate, dateMode, timeWindow }) {
  if (!years || dateMode === 'off') return false;
  const [start, end] = unitOf(currentDate, precisionFor(timeWindow));
  const startYear = start.getUTCFullYear();
  const endYear = new Date(end - 1).getUTCFullYear();
  const [from, to] = years;
  if (dateMode === 'before') return from <= endYear;
  if (dateMode === 'after') return to >= startYear;
  return from <= endYear && to >= startYear; // 'on'
}

// "1796-07-15" -> "15/07/1796"; partial dates ("1796", "1796-07") pass through.
const formatDate = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('/') : d);

export default function SourcesPanel() {
  const { state } = useStore();
  return state.app.selectedPlaceId ? <PlaceSources /> : <EventSources />;
}

// A place: its present-day name, then every reference that mentions it (sources of its
// names, with the names each records, and the other sources listed in Places_Dir).
// Ordered oldest to newest by build_places.py; those within the timeline's date filter
// are highlighted.
function PlaceSources() {
  const { state, dispatch } = useStore();
  const place = state.domain.places.find((p) => p.id === state.app.selectedPlaceId);
  if (!place) return null;
  return (
    <aside className="panel right-panel">
      <button className="close" aria-label="Close" onClick={() => dispatch({ type: 'SELECT_PLACE', id: null })}>
        ×
      </button>
      <p className="meta strong">Place</p>
      <h2 className="event-title">{place.today}</h2>
      <p className="meta">Location precision: {place.precision}</p>

      <h3>References ({place.references.length})</h3>
      {place.references.map((r, i) => (
        <article key={i} className={`source-card ${inTimeFilter(r.years, state.app) ? 'in-time' : ''}`}>
          <div className="source-head">
            {(r.doc || r.id) && <span className="source-type">{r.doc || r.id}</span>}
            {r.date && <span className="source-date">{r.date}</span>}
          </div>
          {/* From the Archival Database when the document is there, else the citation. */}
          {r.title ? (
            <>
              <h4>{r.title}</h4>
              {r.author && <p>{r.author}</p>}
              {r.archive && <p className="meta">{r.archive}{r.type ? ` · ${r.type}` : ''}</p>}
            </>
          ) : (
            <p>{r.citation}</p>
          )}
          {r.locator && <p className="meta">{r.locator}</p>}
          {r.names.length > 0 && <p className="meta">Names: {r.names.join(', ')}</p>}
          {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer">Open document</a>}
        </article>
      ))}
    </aside>
  );
}

function EventSources() {
  const { state, dispatch } = useStore();
  const { events, sources, associations } = state.domain;
  const event = events.find((e) => e.id === state.app.selectedId);
  if (!event) return null;

  // Look up the event's source and category ids (missing ones are skipped).
  const eventSources = event.sources.map((id) => sources.find((s) => s.id === id)).filter(Boolean);
  const tags = event.associations.map((id) => associations.find((a) => a.id === id)?.title).filter(Boolean);

  return (
    <aside className="panel right-panel">
      <button className="close" aria-label="Close" onClick={() => dispatch({ type: 'SELECT', id: null })}>
        ×
      </button>
      {/* Event details */}
      <p className="meta strong">{formatDate(event.date)}</p>
      <p className="meta strong">{event.location}</p>
      <p className="meta">Location precision: {event.precision}</p>
      <h2 className="event-title">{event.title}</h2>
      <p>{event.description}</p>
      <div className="tags">
        {tags.map((t) => (
          <span key={t} className="tag">{t}</span>
        ))}
      </div>

      {/* One card per source */}
      <h3>Sources ({eventSources.length})</h3>
      {eventSources.map((s) => (
        <article key={s.id} className="source-card">
          <span className="source-type">{s.type}</span>
          {s.date && <p className="meta">{s.date}</p>}
          <h4>{s.title}</h4>
          <p>{s.description}</p>
          <p className="meta">{s.archive}</p>
          {s.url && (
            <a href={s.url} target="_blank" rel="noopener noreferrer">Open source</a>
          )}
        </article>
      ))}
    </aside>
  );
}
