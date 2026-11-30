// Builds each MCP App view as one self-contained HTML file (scripts and styles
// inlined), which the server serves as a ui:// resource. One view per build:
//   vite build --mode plan && vite build --mode history

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const view = mode === 'history' ? 'history' : 'plan';
  return {
    plugins: [react(), viteSingleFile()],
    build: {
      outDir: 'dist',
      emptyOutDir: view === 'plan',
      rollupOptions: { input: `${view}.html` },
    },
  };
});
