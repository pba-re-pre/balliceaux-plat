"""Build public/data/places.json from the "Balliceaux Historical Data Master" sheet.

Usage (from the project folder):
    pip install openpyxl            # once
    python3 scripts/build_places.py path/to/Balliceaux_Historical_Data_Master.xlsx path/to/Balliceaux_-_Archival_Database.xlsx

The second file (optional) is the "Balliceaux - Archival Database" sheet: its
"Found Documents" tab gives each reference its archive ID, title, date, author,
archive and link.

Download the sheet from Google Drive as .xlsx (File > Download > Microsoft Excel).
Reads four tabs:
  Places_Dir              -> point locations (ID, Place Name, Latitude, Longitude, ...) and
                             "Controlling language (by period)", e.g.
                             "until 1763: Kalinago (Garifuna); 1763-1779: English; from 1783: English"
  Toponym_Changes         -> "Place today": the present-day name (header on row 4)
  GPKG_toponyms           -> the names shown on the map (one row per name, with its dates)
Skipped: GPKG_toponyms rows with "Ignore" ticked, and Places_Dir rows whose ID cell is
highlighted (fill colour), which mark duplicates or places that did not exist.
Places without coordinates are left out and listed at the end.
"""
import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

OUT = Path(__file__).resolve().parent.parent / 'public' / 'data' / 'places.json'


def rows(wb, tab, header_row=1):
    ws = wb[tab]
    it = ws.iter_rows(min_row=header_row, values_only=True)
    header = [str(h).strip() if h is not None else '' for h in next(it)]
    for r in it:
        if any(c not in (None, '') for c in r):
            yield dict(zip(header, r))


def iso(value):
    """Cell value -> 'YYYY-MM-DD' or None."""
    if value in (None, '', '—'):
        return None
    if hasattr(value, 'strftime'):
        return value.strftime('%Y-%m-%d')
    m = re.match(r'^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?', str(value).strip())
    if not m:
        return None
    return f"{m.group(1)}-{m.group(2) or '01'}-{m.group(3) or '01'}"


def number(value):
    try:
        return round(float(value), 5)
    except (TypeError, ValueError):
        return None


def split_ids(value):
    return [s.strip() for s in re.split(r'[;,\n]', str(value or '')) if s.strip()]


def control_periods(text):
    """'until 1763: A; 1763-1779: B; from 1783: C' or just 'A' -> [[from, to, language], ...]."""
    periods = []
    for part in str(text or '').split(';'):
        part = part.strip()
        if not part:
            continue
        when, _, language = part.rpartition(':')
        when, language = when.strip().lower(), language.strip()
        years = [int(y) for y in re.findall(r'\d{3,4}', when)]
        if not when:
            periods.append([0, 9999, language])
        elif when.startswith('until') and years:
            periods.append([0, years[0], language])
        elif when.startswith('from') and years:
            periods.append([years[0], 9999, language])
        elif len(years) == 2:
            periods.append([years[0], years[1], language])
        else:
            print(f'  ! could not read control period: {part!r}')
    return periods


def today_name(text):
    """'St Vincent (island)' -> 'St Vincent'; 'Not identified [?] (...)' -> None."""
    text = re.sub(r'\s*(\([^)]*\)|\[[^\]]*\])', '', str(text or '')).strip()
    return None if not text or text.lower().startswith('not identified') else text


# GPKG_toponyms source_id -> Archival Database Doc_ID, where the two don't match by
# archive reference. BL-01-01 is left out on purpose: in the Master sheet it is Shephard 1831,
# in the Archival Database it is another document.
DOC_ID_EXCEPTIONS = {
    'TNA-CO-700-WI1-4': 'TNA-03-06',  # atlas sheets 1-4 (TNA-03-06 to 09); first sheet
    'GALE-01-1': 'GALE-01-01',
    'GALE-01-2': 'GALE-01-02',
    'BL-01-01': None,
}
CO700_NAMES = {'saintvincent': 'sv', 'windwardislands': 'wi', 'britishhonduras': 'bh', 'grenada': 'gr'}


def ref_key(text):
    """Archive reference or source_id -> comparable key: 'Maps K.Top.123.63.' and
    'BL-KTOP-123-63' -> 'ktop12363'; 'CO 700/SaintVincent6' and 'TNA-CO-700-SV6' -> 'co700sv6'."""
    t = str(text or '').lower()
    for long, short in CO700_NAMES.items():
        t = t.replace(long, short)
    t = re.sub(r'^(maps|bl|tna|nmm)\b|^rgs', '', t.strip())
    return re.sub(r'[^a-z0-9]', '', t)


def public_url(url):
    """Drop query strings that carry a library's subscriber ID (e.g. Gale's ?u=...)."""
    if 'gale.com' in url:
        return url.split('?', 1)[0]
    return url


def load_archive(xlsx):
    """Archival Database: Doc_ID -> document details, and archive-reference key -> Doc_ID."""
    wb = load_workbook(xlsx, data_only=True)
    repository = {r['Collection_ID']: r.get('Repository') for r in rows(wb, 'Collection_ID Reference') if r.get('Collection_ID')}
    docs, by_ref = {}, {}
    for r in rows(wb, 'Found Documents'):
        doc_id = str(r.get('Doc_ID') or '').strip()
        if doc_id.count('-') == 1 and str(r.get('Collection_ID') or '').count('-') == 2:
            doc_id = str(r['Collection_ID']).strip()  # rows with the two ID columns swapped
        if not doc_id or doc_id in docs:
            continue
        def clean(v):
            if v in (None, '', 'n/a'):
                return ''
            if isinstance(v, float) and v.is_integer():
                v = int(v)  # a year typed as a number: 1828.0 -> 1828
            return v.strftime('%-d %B %Y') if hasattr(v, 'strftime') else str(v).strip()
        url = clean(r.get('URL'))
        docs[doc_id] = {
            'doc': doc_id,
            'title': clean(r.get('Title')),
            'date': clean(r.get('Date')),
            'author': clean(r.get('Author')),
            'type': clean(r.get('Document_Type')),
            'archive': ', '.join(x for x in [clean(repository.get(r.get('Collection_ID'))), clean(r.get('Archive_Reference'))] if x),
            'url': public_url(url) if url.startswith('http') else '',
        }
        by_ref.setdefault(ref_key(r.get('Archive_Reference')), doc_id)
    return docs, by_ref


def archive_doc(source_id, docs, by_ref):
    """The Archival Database document for a GPKG source_id, or None."""
    if source_id in DOC_ID_EXCEPTIONS:
        return docs.get(DOC_ID_EXCEPTIONS[source_id])
    return docs.get(source_id) or docs.get(by_ref.get(ref_key(source_id)))


def source_date(citation):
    """Date of the source itself, from its citation: 'Fraser, A. (2024, March 1). ...' ->
    '2024, March 1'; else the first year in the text ('Young 1795 p. 4' -> '1795')."""
    m = re.search(r'\(((?:c\. )?[^()]*?(?:\d{2}|century|n\.d\.)[^()]*)\)\.', citation)
    if m:
        return m.group(1).strip()
    m = re.search(r'\b1[0-9]{3}\b|\b20[0-9]{2}\b', citation)
    return m.group(0) if m else ''


def year_span(date):
    """'c. 1808-1828' -> [1808, 1828]; '1790s' -> [1790, 1799]; 'early 18th century' ->
    [1700, 1799]; 'July 14, 1817' -> [1817, 1817]; no year -> None."""
    text = str(date or '')
    years = []
    for m in re.finditer(r'\b(1[0-9]{3}|20[0-9]{2})(s)?\b', text):
        y = int(m.group(1))
        years += [y, y + 9] if m.group(2) else [y]
    for m in re.finditer(r'\b(1[0-9]{2})([0-9])[-–]([0-9]{2})\b', text):  # '1719-25'
        years.append(int(m.group(1)[:2] + m.group(3)))
    for m in re.finditer(r'\b(1[0-9]|20)(?:st|nd|rd|th) century', text):
        c = (int(m.group(1)) - 1) * 100
        years += [c, c + 99]
    m = re.search(r'\b(1[0-9])XX\b', text)
    if m:
        years += [int(m.group(1)) * 100, int(m.group(1)) * 100 + 99]
    return [min(years), max(years)] if years else None


def references(refs, places_dir_sources, full_citation, archive):
    """All references for a place: sources of its names (oldest first), then the other
    sources listed in Places_Dir "Sources" (full citation from Sources_Dir when found)."""
    out = sorted(refs.values(), key=lambda r: r['start'])
    known = {r['id'] for r in out} | {r['citation'] for r in out}
    for token in [t.strip() for t in re.split(r'[;\n]', str(places_dir_sources or '')) if t.strip()]:
        if token in ('—', '-') or token in known:
            continue
        citation = full_citation.get(token, token)
        if citation in known:
            continue
        known.add(citation)
        out.append({'id': '', 'citation': citation, 'locator': '', 'names': []})
    for r in out:
        r.pop('start', None)
        r['date'] = source_date(r['citation'])
        # Archival Database details (title, date, author, archive, link) win where found.
        doc = archive_doc(r['id'], *archive) if r['id'] else None
        if doc:
            r.update({k: v for k, v in doc.items() if v})
        r['years'] = year_span(r['date'])  # [from, to], for sorting and the time filter
    # Oldest first; references with no date at the end.
    out.sort(key=lambda r: r['years'] or [9999, 9999])
    return out


def main(xlsx, archive_xlsx=None):
    archive = load_archive(archive_xlsx) if archive_xlsx else ({}, {})
    wb = load_workbook(xlsx, data_only=True)

    today = {r['ID']: today_name(r.get('Place today')) for r in rows(wb, 'Toponym_Changes', header_row=4) if r.get('ID')}

    names_by_place = {}
    refs_by_place = {}
    undated = []
    # Sources_Dir: short citation or index id -> full citation (for Places_Dir "Sources").
    full_citation = {}
    for r in rows(wb, 'Sources_Dir'):
        apa = str(r.get('APA 7th ed.') or '').strip()
        if not apa:
            continue
        for key in [r.get('Short Citation'), *split_ids(r.get('Index file ID(s)'))]:
            if key:
                full_citation.setdefault(str(key).strip(), apa)
    for r in rows(wb, 'GPKG_toponyms'):
        if not r.get('name_id') or not r.get('name') or r.get('Ignore') is True:
            continue
        start, end = iso(r.get('start_date')), iso(r.get('end_date'))
        if not start:
            undated.append(f"{r['place_id']} {r['name']}")
            continue
        name = str(r['name']).strip()
        language = str(r.get('language') or 'Unknown').split(';')[0].strip()
        # References: one per source, with the names it records for the place.
        ref_key = str(r.get('source_id') or r.get('source_apa') or '').strip()
        if ref_key:
            refs = refs_by_place.setdefault(r['place_id'], {})
            ref = refs.setdefault(ref_key, {
                'id': str(r.get('source_id') or '').strip(),
                'citation': str(r.get('source_apa') or r.get('source_id')).strip(),
                'locator': str(r.get('source_locator') or '').strip(),
                'start': start,
                'names': [],
            })
            ref['start'] = min(ref['start'], start)
            label = f"{name} ({start[:4]})"
            if label not in ref['names']:
                ref['names'].append(label)
        names_by_place.setdefault(r['place_id'], []).append({
            'id': r['name_id'],
            'language': language,
            'type': r.get('name_type'),
            'certainty': r.get('certainty'),
            'start': start,
            'end': end or start,
            'variants': [[name, start]],
        })

    highlighted = set()
    for row in wb['Places_Dir'].iter_rows(min_row=2, max_col=1):
        cell = row[0]
        if cell.value and cell.fill.fill_type == 'solid' and cell.fill.fgColor.rgb not in ('FFFFFFFF', '00000000'):
            highlighted.add(cell.value)

    places, unlocated = [], []
    for p in rows(wb, 'Places_Dir'):
        pid = p.get('ID')
        if pid in highlighted:
            continue
        lat, lon = number(p.get('Latitude')), number(p.get('Longitude'))
        if pid not in names_by_place:   # only places with recorded names
            continue
        if lat is None or lon is None:
            if pid in names_by_place:
                unlocated.append(f"{pid} {p.get('Place Name')}")
            continue
        names = sorted(names_by_place.get(pid, []), key=lambda n: n['start'])
        key_events = split_ids(p.get('Key Events'))
        places.append({
            'id': pid,
            # Present-day name: Toponym_Changes "Place today", else Places_Dir "Place Name".
            'today': today.get(pid) or str(p.get('Place Name') or '').strip(),
            'control': control_periods(p.get('Controlling language (by period)')),
            'precision': p.get('Precision'),
            'longitude': lon,
            'latitude': lat,
            # Relevance: events at the place + names recorded for it. Higher wins label space.
            'rank': len(key_events) + len(names),
            'names': names,
            'references': references(refs_by_place.get(pid, {}), p.get('Sources'), full_citation, archive),
        })

    places.sort(key=lambda p: -p['rank'])
    OUT.write_text(json.dumps(places, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'Wrote {len(places)} places ({sum(len(p["names"]) for p in places)} names) to {OUT}')
    if highlighted:
        print(f'\nSkipped, highlighted in Places_Dir ({len(highlighted)}): ' + ', '.join(sorted(highlighted)))
    if unlocated:
        print(f'\nLeft out, no coordinates in Places_Dir ({len(unlocated)}):\n  ' + '\n  '.join(unlocated))
    if undated:
        print(f'\nLeft out, no start_date ({len(undated)}):\n  ' + '\n  '.join(undated))


if __name__ == '__main__':
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    main(*sys.argv[1:])
