// Entry point: loads the global styles, turns the colours in theme.js into CSS
// variables, and mounts the app into <div id="root"> (index.html).
// (No React.StrictMode: in development it mounts everything twice, which created and
// destroyed the whole map, and refetched its tiles, on every page load.)
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import App from './App.jsx';
import { applyThemeToCss } from './theme.js';

applyThemeToCss();

createRoot(document.getElementById('root')).render(<App />);
