// HMS Experiment, 1797: the voyage that carried and escorted the Caribs from St Vincent
// to Roatán. Data: public/data/voyage.json, built by scripts/build_voyage.py from the
// Master sheet (tabs Voyage_HMS_Experiment and Voyage_bearings).
//
// voyageToGeoJSON(voyage, cutoff, shipDate) returns one FeatureCollection with:
//   kind 'route'  : one line per leg between two logged positions
//                   (status: before | experiment | convoy | after; gap: days with no position;
//                    travelled: the leg ends before the cutoff date; no cutoff = all)
//   kind 'stop'   : each anchorage, with the days the ship lay there
//   kind 'moment' : the days the journal mentions the Caribs, with its words
//   kind 'fix'    : ship positions worked out from landmark bearings
//   kind 'ship'   : where the ship is at shipDate (between two noon positions), if given
// All text goes in `label` and is shown as plain text.
import * as d3 from 'd3';
import { VOYAGE_STATUS_LABELS } from './config.js';

const fmtDay = d3.utcFormat('%-d %b');
const fmtFull = d3.utcFormat('%-d %b %Y');
// Journal days are nautical days: the position is the noon position at the end of the date.
const noon = (iso) => new Date(`${iso}T12:00:00Z`);

// A GeoJSON point feature.
function point(coordinates, properties) {
  return { type: 'Feature', properties, geometry: { type: 'Point', coordinates } };
}

// '3 Mar – 10 Mar 1797', or one date if both are the same day.
function range(from, to) {
  return from === to ? fmtFull(noon(from)) : `${fmtDay(noon(from))} – ${fmtFull(noon(to))}`;
}

export function voyageToGeoJSON(voyage, cutoff, shipDate) {
  if (!voyage) return { type: 'FeatureCollection', features: [] };
  const features = [];
  const days = voyage.days;
  const placed = days.filter((d) => d.lat != null);
  // Before the scrubber date (or no date filter): drawn at full strength.
  const travelled = (iso) => !cutoff || noon(iso) < cutoff;

  // Route legs.
  for (let i = 1; i < placed.length; i++) {
    const a = placed[i - 1];
    const b = placed[i];
    if (a.lat === b.lat && a.lon === b.lon) continue; // still at anchor
    const gap = b.seq - a.seq > 1;
    features.push({
      type: 'Feature',
      properties: {
        kind: 'route', status: b.status, gap, travelled: travelled(b.date),
        label: `${range(a.date, b.date)}\n${b.phase.replace(/^\d+\s*/, '')}\n${VOYAGE_STATUS_LABELS[b.status]}`
          + (gap ? '\nNo position logged in between: straight line' : '')
          + (b.kind === 'log' ? '\nNoon position from the log (dead reckoning)' : ''),
      },
      geometry: { type: 'LineString', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] },
    });
  }

  // Anchorages: consecutive days at the same harbour form one stop.
  let stop = null;
  const flush = () => {
    if (!stop) return;
    const caribs = stop.statuses.has('experiment') || stop.statuses.has('convoy');
    features.push(point([stop.lon, stop.lat], {
      kind: 'stop', caribs, travelled: travelled(stop.from),
      label: `${stop.name}\n${range(stop.from, stop.to)}`,
    }));
    stop = null;
  };
  for (const d of days) {
    if (d.kind === 'anchorage' && stop && stop.name === d.anchorage) {
      stop.to = d.date;
      stop.statuses.add(d.status);
    } else {
      flush();
      if (d.kind === 'anchorage') {
        stop = { name: d.anchorage, lat: d.lat, lon: d.lon, from: d.date, to: d.date, statuses: new Set([d.status]) };
      }
    }
  }
  flush();

  // Days the journal mentions the Caribs, with its words.
  for (const m of voyage.moments) {
    features.push(point([m.lon, m.lat], {
      kind: 'moment', status: m.status, travelled: travelled(m.date),
      label: `${fmtFull(noon(m.date))} · ${m.place}\n“${m.quote}”\nJournal of HMS Experiment`,
    }));
  }

  // Positions worked out from landmark bearings.
  for (const f of voyage.fixes) {
    features.push(point([f.lon, f.lat], {
      kind: 'fix', travelled: travelled(f.date),
      label: `${fmtFull(noon(f.date))}, ${f.time}\nPosition from a bearing: ${f.landmark} ${f.bearing}, ${f.distance}`,
    }));
  }

  // The ship at the scrubber date.
  const ship = shipAt(placed, shipDate);
  if (ship) features.push(point(ship.coordinates, { kind: 'ship', status: ship.status, label: ship.label }));

  return { type: 'FeatureCollection', features };
}

// Ship position at the date, between the two logged noon positions around it.
// The nautical day that holds the date ends at the next noon (b): its status applies.
function shipAt(placed, date) {
  if (!date || !placed.length) return null;
  const t = date.getTime();
  const first = placed[0];
  const last = placed[placed.length - 1];
  if (t < noon(first.date).getTime() - 864e5 || t > noon(last.date).getTime()) return null;
  let i = placed.findIndex((d) => noon(d.date).getTime() >= t);
  if (i <= 0) i = 1;
  const a = placed[i - 1];
  const b = placed[i];
  const ta = noon(a.date).getTime();
  const tb = noon(b.date).getTime();
  const k = Math.max(0, Math.min(1, (t - ta) / (tb - ta)));
  return {
    coordinates: [a.lon + (b.lon - a.lon) * k, a.lat + (b.lat - a.lat) * k],
    status: b.status,
    label: `HMS Experiment, ${fmtFull(date)}\n${b.ship}\n${VOYAGE_STATUS_LABELS[b.status]}`,
  };
}

// Bounds of the legs with the Caribs, to frame the map when the layer is switched on.
export function caribBounds(voyage) {
  const pts = (voyage?.days ?? []).filter((d) => d.lat != null && (d.status === 'experiment' || d.status === 'convoy'));
  if (!pts.length) return null;
  const lons = pts.map((d) => d.lon);
  const lats = pts.map((d) => d.lat);
  return [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]];
}
