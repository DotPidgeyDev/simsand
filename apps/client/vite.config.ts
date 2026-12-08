import { defineConfig } from 'vite';

const COMMAND_SERVER = `http://127.0.0.1:${process.env.SIMSAND_COMMAND_PORT ?? 8768}`;

// Locally the command API stays on loopback with no token. Vite forwards
// /streamer so the panel can use relative URLs. Production builds set
// VITE_SIMSAND_COMMAND_URL (+ CORS / bearer token on the server) instead.
export default defineConfig({
  server: {
    proxy: {
      '/streamer': COMMAND_SERVER,
    },
  },
});
