"""Build public/data/voyage.json (HMS Experiment, 1797) from the "Balliceaux Historical Data Master" sheet.

Usage (from the project folder):
    pip install openpyxl            # once
    python3 scripts/build_voyage.py path/to/Balliceaux_Historical_Data_Master.xlsx

Download the sheet from Google Drive as .xlsx (File > Download > Microsoft Excel).
Reads two tabs:
  Voyage_HMS_Experiment  -> one row per journal day (nautical day ending at noon):
                            voyage phase, Caribs, ship status, map_lat / map_lon, map point basis
  Voyage_bearings        -> landmark bearings; the ship's position worked out from each one
Rows below the table (the notes) are ignored: a day row must have a numeric "seq".

Where the Caribs are on each day is set by CARIB_PERIODS below (the amber rows of the sheet):
received on the Experiment at Kingstown on 3 March, moved to a transport at Grenada on
11 March, landed at Port Royal, Roatán, on 11 April 1797.
"""
import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

OUT = Path(__file__).resolve().parent.parent / 'public' / 'data' / 'voyage.json'

# status, first day, last day (inclusive), label
CARIB_PERIODS = [
    ('experiment', '1797-03-03', '1797-03-10', 'Caribs on board HMS Experiment'),
    ('convoy', '1797-03-11', '1797-04-11', 'Caribs on the transports, escorted by HMS Experiment'),
]
# Where a Carib mention happened, when it is not the day's noon position.
# 1 May: the noon position is at sea; the entry (PM, 30 Apr civil) is off Roatán,
# where the journal takes its departure from the south-west end of Rattan (bearings row 21).
MOMENT_PLACE = {
    '1797-05-01': ('West End, Roatán', 16.25, -86.6),
}


def rows(wb, tab):
    ws = wb[tab]
    it = ws.iter_rows(values_only=True)
    header = [str(h).strip() if h is not None else '' for h in next(it)]
    for r in it:
        yield dict(zip(header, r))


def col(row, prefix):
    """Value of the first column whose header starts with prefix (headers carry notes in brackets)."""
    for k, v in row.items():
        if k.startswith(prefix):
            return v
    return None


def text(value):
    return '' if value is None else str(value).strip()


def number(value):
    try:
        return round(float(value), 5)
    except (TypeError, ValueError):
        return None


def iso(value):
    if hasattr(value, 'strftime'):
        return value.strftime('%Y-%m-%d')
    m = re.match(r'^(\d{4}-\d{2}-\d{2})', text(value))
    return m.group(1) if m else None


def carib_status(date):
    for status, start, end, _ in CARIB_PERIODS:
        if start <= date <= end:
            return status
    return 'before' if date < CARIB_PERIODS[0][1] else 'after'


def anchorage_name(basis):
    """'Anchorage or harbour: Kingstown Bay, St Vincent (GPKG T-02)' -> 'Kingstown Bay, St Vincent'."""
    m = re.match(r'Anchorage or harbour:\s*(.+?)(?:\s*\((?:GPKG|approx)[^)]*\))?$', basis)
    return m.group(1).strip() if m else None


def main(xlsx):
    wb = load_workbook(xlsx, read_only=True, data_only=True)

    days, moments = [], []
    for r in rows(wb, 'Voyage_HMS_Experiment'):
        seq = number(r.get('seq'))
        date = iso(col(r, 'journal_date'))
        if seq is None or not date:
            continue
        basis = text(col(r, 'map point basis'))
        lat, lon = number(col(r, 'map_lat')), number(col(r, 'map_lon'))
        caribs = text(col(r, 'Caribs'))
        quote = None
        m = re.match(r'^"(.+?)"\s*(?:\((.+)\))?', caribs)
        if m:
            quote = m.group(1)
            place = anchorage_name(basis) or re.sub(r'^(?:at|AM|PM)\b,?\s*', '', m.group(2) or '')
            name, mlat, mlon = MOMENT_PLACE.get(date, (place, lat, lon))
            moments.append({'date': date, 'quote': quote, 'place': name, 'lat': mlat, 'lon': mlon,
                            'status': carib_status(date)})
        days.append({
            'seq': int(seq),
            'date': date,
            'phase': text(col(r, 'voyage phase')),
            'ship': text(col(r, 'ship status')),
            'caribs': caribs,
            'status': carib_status(date),
            'lat': lat,
            'lon': lon,
            # 'anchorage' (harbour point), 'log' (noon position, mostly dead reckoning) or None
            'kind': None if lat is None else ('anchorage' if basis.startswith('Anchorage') else 'log'),
            'anchorage': anchorage_name(basis),
        })

    fixes = []
    for r in rows(wb, 'Voyage_bearings'):
        lat, lon = number(col(r, 'ship_lat')), number(col(r, 'ship_lon'))
        if lat is None or lon is None:
            continue
        fixes.append({
            'date': iso(col(r, 'journal_date')),
            'time': text(col(r, 'time')),
            'landmark': text(col(r, 'landmark identified as')) or text(col(r, 'landmark (as written)')),
            'bearing': text(col(r, 'bearing (as written')),
            'distance': text(col(r, 'distance (as written')),
            'lat': lat,
            'lon': lon,
        })

    out = {
        'title': 'HMS Experiment, 1797',
        'source': 'Journal of HMS Experiment kept by Acting Lt Thomas Cumming, ADM/L/E/198 (25 Jan to 3 Jun 1797)',
        'caribPeriods': [{'status': s, 'from': a, 'to': b, 'label': l} for s, a, b, l in CARIB_PERIODS],
        'days': days,
        'moments': moments,
        'fixes': fixes,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    missing = [d['date'] for d in days if d['lat'] is None]
    print(f'{len(days)} days ({len(days) - len(missing)} with a position), {len(moments)} Carib entries, '
          f'{len(fixes)} bearing fixes -> {OUT}')
    if missing:
        print('No position (route drawn straight across, dashed):', ', '.join(missing))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
