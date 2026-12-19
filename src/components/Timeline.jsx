// Bottom: zoomable timeline with a date scrubber.
// - Scroll or pinch to zoom, drag the background to pan. The span in view is the
//   time window that filters the map.
// - The scrubber marks the "current" date. Drag it, or double-click the timeline,
//   to move it. Its label (and the date filter) is a year, month or day depending
//   on the zoom. The mode control chooses how it filters: before / on / after / off.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { useStore, useCategoryFiltered, useDateFilter, precisionFor, PRECISION, eventColor } from '../state/store.jsx';
import { PALETTE } from '../theme.js';
import { TIMELINE_BOUNDS, DEFAULT_TIME_WINDOW, MIN_VISIBLE_DAYS } from '../config.js';

// Size of the drawing (px). The left margin holds the row label ("All events").
const HEIGHT = 136;
const MARGIN = { left: 90, right: 24, top: 34, bottom: 26 };
const DAY = 24 * 60 * 60 * 1000;
const fmt = d3.utcFormat('%d/%m/%Y'); // dates in the header
// Buttons of the date filter.
const MODES = [
  { id: 'before', label: 'Before' },
  { id: 'on', label: 'On' },
  { id: 'after', label: 'After' },
  { id: 'off', label: 'Off' },
];

// Zoom transform that shows exactly [start, end] on the base scale x0.
function transformFor(x0, [start, end]) {
  const [r0, r1] = x0.range();
  const k = (r1 - r0) / (x0(end) - x0(start));
  return d3.zoomIdentity.translate(r0 - k * x0(start), 0).scale(k);
}

export default function Timeline() {
  const { state, dispatch } = useStore();
  const events = useCategoryFiltered();
  const passesDate = useDateFilter();
  const wrapRef = useRef(null);
  const svgRef = useRef(null);
  const axisRef = useRef(null);
  const scrubberRef = useRef(null);
  const zoomRef = useRef(null);
  const [width, setWidth] = useState(800); // follows the panel width
  // Current d3-zoom transform: how far the timeline is zoomed and panned.
  const [transform, setTransform] = useState(d3.zoomIdentity);
  // Time window when the zoom is (re)built, without making it a dependency.
  const windowRef = useRef(state.app.timeWindow);
  windowRef.current = state.app.timeWindow;

  // Redraw at the new width when the window is resized.
  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  // Drawing area: x from left to right, events on the middle line.
  const left = MARGIN.left;
  const right = Math.max(left + 1, width - MARGIN.right);
  const top = MARGIN.top;
  const bottom = HEIGHT - MARGIN.bottom;
  const midY = (top + bottom) / 2;
  // Base scale covers the full bounds; the zoom transform rescales it.
  const x0 = useMemo(() => d3.scaleUtc().domain(TIMELINE_BOUNDS).range([left, right]), [left, right]);
  const x = transform.rescaleX(x0);

  // Scrubber date and how precisely it is read at this zoom.
  const { currentDate, dateMode } = state.app;
  const precision = precisionFor(state.app.timeWindow);
  const { interval, format } = PRECISION[precision];

  // Latest values for d3 handlers.
  const live = useRef({});
  live.current = { x, interval };

  // Snap a pixel position to a date at the current precision, inside the bounds.
  function dateAt(px) {
    const { x, interval } = live.current;
    const clamped = Math.max(left, Math.min(right, px));
    const d = interval.round(x.invert(clamped));
    return new Date(Math.max(+TIMELINE_BOUNDS[0], Math.min(+TIMELINE_BOUNDS[1], +d)));
  }

  // d3-zoom: wheel, trackpad pinch, drag and touch. Ignores the scrubber.
  useEffect(() => {
    const fullSpan = TIMELINE_BOUNDS[1] - TIMELINE_BOUNDS[0];
    const zoom = d3
      .zoom()
      .scaleExtent([1, fullSpan / (MIN_VISIBLE_DAYS * DAY)])
      .extent([[left, 0], [right, HEIGHT]])
      .translateExtent([[left, 0], [right, HEIGHT]])
      .filter((e) => !e.target.closest?.('.scrubber') && (!e.ctrlKey || e.type === 'wheel') && !e.button)
      .on('zoom', (e) => {
        setTransform(e.transform);
        if (e.sourceEvent) dispatch({ type: 'SET_TIME_WINDOW', window: e.transform.rescaleX(x0).domain() });
      });
    zoomRef.current = zoom;
    const svg = d3.select(svgRef.current).call(zoom).on('dblclick.zoom', null);
    svg.call(zoom.transform, transformFor(x0, windowRef.current));
    // Double-click on the timeline moves the date there.
    svg.on('dblclick.date', (e) => {
      if (e.target.closest?.('.scrubber')) return;
      dispatch({ type: 'SET_CURRENT_DATE', date: dateAt(d3.pointer(e, svgRef.current)[0]) });
    });
    return () => svg.on('.zoom', null).on('dblclick.date', null);
  }, [x0]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dragging the scrubber.
  useEffect(() => {
    const drag = d3
      .drag()
      .container(svgRef.current)
      .on('start', (e) => e.sourceEvent?.stopPropagation())
      .on('drag', (e) => dispatch({ type: 'SET_CURRENT_DATE', date: dateAt(e.x) }));
    const g = d3.select(scrubberRef.current);
    g.call(drag);
    return () => g.on('.drag', null);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // Axis follows the zoom.
  useEffect(() => {
    d3.select(axisRef.current).call(d3.axisBottom(x).ticks(Math.max(2, Math.floor(width / 90))));
  });

  // Animate the zoom to a transform, then update the time window (and so the map).
  function animateTo(t) {
    d3.select(svgRef.current)
      .transition()
      .duration(400)
      .call(zoomRef.current.transform, t)
      .on('end', () => dispatch({ type: 'SET_TIME_WINDOW', window: t.rescaleX(x0).domain() }));
  }
  // +/- buttons: zoom around the centre of the timeline, within the zoom limits.
  const zoomBy = (factor) => {
    const t = d3.zoomTransform(svgRef.current);
    const cx = (left + right) / 2;
    const [kMin, kMax] = zoomRef.current.scaleExtent();
    const k = Math.max(kMin, Math.min(kMax, t.k * factor));
    let next = d3.zoomIdentity.translate(cx - ((cx - t.x) / t.k) * k, 0).scale(k);
    next = zoomRef.current.constrain()(next, [[left, 0], [right, HEIGHT]], [[left, 0], [right, HEIGHT]]);
    animateTo(next);
  };
  // Pan (keeping the zoom) so the current date sits in the middle.
  const centreOnDate = () => {
    const [s, e] = state.app.timeWindow;
    const half = (e - s) / 2;
    let start = +currentDate - half;
    let end = +currentDate + half;
    if (start < +TIMELINE_BOUNDS[0]) { end += +TIMELINE_BOUNDS[0] - start; start = +TIMELINE_BOUNDS[0]; }
    if (end > +TIMELINE_BOUNDS[1]) { start -= end - +TIMELINE_BOUNDS[1]; end = +TIMELINE_BOUNDS[1]; }
    animateTo(transformFor(x0, [new Date(start), new Date(end)]));
  };

  const [start, end] = state.app.timeWindow;
  // "Reset time" is greyed out when the default window is already shown.
  const isDefault = +start === +DEFAULT_TIME_WINDOW[0] && +end === +DEFAULT_TIME_WINDOW[1];

  // Scrubber position and label.
  const label = format(currentDate);
  const sx = x(currentDate);
  const offLeft = sx < left;
  const offRight = sx > right;
  const labelW = label.length * 7.5 + 20; // label pill width, estimated from the text
  const off = dateMode === 'off';

  return (
    <footer className="panel timeline" ref={wrapRef}>
      {/* Header: visible span, hint, date filter mode, zoom and reset buttons */}
      <div className="timeline-header">
        <span>
          <strong>{fmt(start)}</strong> to <strong>{fmt(end)}</strong>
        </span>
        <span className="hint">Drag the date marker to filter. Scroll or pinch to zoom.</span>
        <span className="timeline-buttons">
          <span className="segmented" role="radiogroup" aria-label="Date filter">
            <span className="segmented-label">Date filter</span>
            {MODES.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={dateMode === m.id}
                className={dateMode === m.id ? 'active' : ''}
                onClick={() => dispatch({ type: 'SET_DATE_MODE', mode: m.id })}
              >
                {m.label}
              </button>
            ))}
          </span>
          <button className="round-button" title="Zoom in" onClick={() => zoomBy(2)}>+</button>
          <button className="round-button" title="Zoom out" onClick={() => zoomBy(0.5)}>−</button>
          <button className="pill-button small" disabled={isDefault} onClick={() => animateTo(transformFor(x0, DEFAULT_TIME_WINDOW))}>
            Reset time
          </button>
        </span>
      </div>
      <svg ref={svgRef} width={width} height={HEIGHT} className="timeline-svg">
        {/* Events are clipped to the drawing area */}
        <defs>
          <clipPath id="timeline-clip">
            <rect x={left - 10} y={0} width={right - left + 20} height={HEIGHT} />
          </clipPath>
        </defs>
        <rect className="timeline-bg" x={left} y={top} width={right - left} height={bottom - top} />
        {/* Shade the part of the timeline the date filter leaves out. */}
        {!off && !offLeft && !offRight && (() => {
          const u0 = Math.max(left, x(interval.floor(currentDate)));
          const u1 = Math.min(right, x(interval.offset(interval.floor(currentDate), 1)));
          const rects = dateMode === 'before' ? [[u1, right]] : dateMode === 'after' ? [[left, u0]] : [[left, u0], [u1, right]];
          return rects.map(([a, b], i) => b > a && <rect key={i} className="timeline-excluded" x={a} y={top} width={b - a} height={bottom - top} />);
        })()}
        <line className="timeline-track" x1={left - 20} x2={right} y1={midY} y2={midY} />
        <text className="timeline-label" x={left - 24} y={midY} dy="0.32em" textAnchor="end">All events</text>
        <g ref={axisRef} className="timeline-axis" transform={`translate(0,${bottom})`} />
        {/* One dot per event: faint if the date filter leaves it out; click to select. */}
        <g clipPath="url(#timeline-clip)">
          {events.map((ev) => {
            const cx = x(ev.datetime);
            if (cx < left - 10 || cx > right + 10) return null;
            const selected = ev.id === state.app.selectedId;
            const hovered = ev.id === state.app.hoveredId;
            const included = passesDate(ev);
            return (
              <circle
                key={ev.id}
                cx={cx}
                cy={midY}
                r={selected || hovered ? 8 : 6}
                fill={eventColor(ev)}
                fillOpacity={included ? 0.85 : 0.2}
                stroke={PALETTE.highlight}
                strokeWidth={selected ? 2 : hovered ? 1 : 0}
                className="timeline-event"
                onClick={() => dispatch({ type: 'SELECT', id: ev.id })}
                onMouseEnter={() => dispatch({ type: 'HOVER', id: ev.id })}
                onMouseLeave={() => dispatch({ type: 'HOVER', id: null })}
              >
                <title>{`${ev.date} · ${ev.title}`}</title>
              </circle>
            );
          })}
        </g>

        {/* The scrubber. When the date is outside the view, a marker at the edge recentres on it. */}
        {offLeft || offRight ? (
          <g className="scrubber-edge" onClick={centreOnDate} transform={`translate(${offLeft ? left : right - labelW - 14},4)`}>
            <title>Show the selected date</title>
            <rect width={labelW + 14} height={20} rx={10} />
            <text x={(labelW + 14) / 2} y={14} textAnchor="middle">{offLeft ? `◂ ${label}` : `${label} ▸`}</text>
          </g>
        ) : (
          <g ref={scrubberRef} className={`scrubber ${off ? 'is-off' : ''}`} transform={`translate(${sx},0)`}>
            <line y1={24} y2={bottom} />
            <rect className="scrubber-hit" x={-8} y={0} width={16} height={bottom} />
            <rect className="scrubber-label" x={-labelW / 2} y={4} width={labelW} height={20} rx={10} />
            <text y={18} textAnchor="middle">{label}</text>
          </g>
        )}
      </svg>
    </footer>
  );
}
