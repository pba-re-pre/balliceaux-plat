import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The production build is served from GitHub Pages at
// https://<user>.github.io/balliceaux-plat/, so assets and public/data
// paths are prefixed with that sub-path. Local dev stays at the root.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/balliceaux-plat/' : '/',
  plugins: [react()],
}));
