// Place names: which names each place had at a given date, ready for the map.
// Data: public/data/places.json, built by scripts/build_places.py from the sheet.
import { TODAY_LANGUAGE, KEY_PLACES } from './config.js';
import { LANGUAGE_COLORS, DEFAULT_LANGUAGE_COLOR, darkerTone } from './theme.js';

// Date -> 'YYYY-MM-DD', the format of the dates in places.json (so they compare as text).
const iso = (d) => d.toISOString().slice(0, 10);

// Language of the group controlling a place in a given year
// (Places_Dir column "Controlling language (by period)").
function controllingLanguage(place, year) {
  const period = place.control.find(([from, to]) => year >= from && year < to);
  return period ? period[2] : null;
}

// Spelling of a (possibly combined) name closest before the date.
// variants: [[spelling, 'YYYY-MM-DD' from when it is used], ...], oldest first.
function spelling(name, day) {
  const before = name.variants.filter(([, start]) => start <= day);
  return (before.length ? before[before.length - 1] : name.variants[0])[0];
}

// date: Date or null (null = filter off = names used today).
// unit: [start, end) of the scrubber's year, month or day.
// Every place is always shown. With no name recorded at the date it shows, with grey text and a
// darker point (noData), the last names recorded before the date, or else its present-day name
// (point in the darker colour of its first recorded name's language).
// places.json is sorted by relevance: the first KEY_PLACES are also shown zoomed out (key).
export function placesToGeoJSON(places, date, unit) {
  const features = places.map((place, index) => {
    let main;
    let seconds = [];
    let language;
    let noData = false;

    // Names in use during the scrubber's year, month or day.
    let names = date ? place.names.filter((n) => n.start < iso(unit[1]) && n.end >= iso(unit[0])) : [];
    // None: fall back to the names that ended last before it, drawn darker (point) and grey (text).
    if (date && !names.length) {
      noData = true;
      const earlier = place.names.filter((n) => n.start < iso(unit[1]));
      const lastEnd = earlier.reduce((m, n) => (n.end > m ? n.end : m), '');
      names = earlier.filter((n) => n.end === lastEnd);
    }

    if (!names.length) {
      // Date filter off, or no name ever recorded before the date: present-day name.
      main = place.today;
      language = TODAY_LANGUAGE;
      // Before its first recorded name, the point takes (darker) the language of that first name.
      if (date && place.names.length) {
        language = place.names.reduce((a, n) => (n.start < a.start ? n : a)).language;
      }
    } else {
      const day = iso(date);
      const control = controllingLanguage(place, date.getUTCFullYear());
      // Main name: the controlling group's; if it has none here, the newest name.
      const mainName = names.filter((n) => n.language === control).at(-1) ?? names.at(-1);
      main = spelling(mainName, day);
      language = mainName.language;
      // Other names (each spelling once, without repeating the main name).
      seconds = [...new Set(names.filter((n) => n !== mainName).map((n) => spelling(n, day)))].filter((s) => s !== main);
    }

    return {
      type: 'Feature',
      id: place.id,
      properties: {
        id: place.id,
        main: main ?? '',
        second: seconds.join('\n'),
        gap: main && seconds.length ? '\n' : '', // line break between main and other names
        // No name at the date: the same language colour, in a darker tone.
        color: (noData ? darkerTone : (c) => c)(LANGUAGE_COLORS[language] ?? DEFAULT_LANGUAGE_COLOR),
        rank: place.rank,
        key: index < KEY_PLACES, // also shown zoomed out
        noData,
      },
      geometry: { type: 'Point', coordinates: [place.longitude, place.latitude] },
    };
  });
  return { type: 'FeatureCollection', features };
}
