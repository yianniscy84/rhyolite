/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    globals: true,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8090',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/react/') || id.includes('/react-dom/')) return 'react-vendor';
          if (
            (id.includes('/@codemirror/') || id.includes('/@lezer/')) &&
            !id.includes('/@codemirror/language-data/') &&
            !id.includes('/@codemirror/legacy-modes/') &&
            !id.includes('/@lezer/')
          ) {
            return 'codemirror';
          }
          if (id.includes('/d3-force/') || id.includes('/d3-quadtree/') || id.includes('/d3-dispatch/') || id.includes('/d3-timer/')) return 'd3-graph';
          if (id.includes('/marked/') || id.includes('/dompurify/')) return 'markdown';
          if (id.includes('/lucide-react/')) return 'icons';
          return undefined;
        },
      },
    },
  },
});
