import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  server: {
    port: 5173,
    proxy: {
      // Proxy API + WS to the backend during dev so the frontend can use
      // same-origin URLs and we don't fight CORS.
      '/api': { target: 'http://localhost:4040', changeOrigin: true },
      '/ws':  { target: 'ws://localhost:4040',   ws: true },
    },
  },
});
