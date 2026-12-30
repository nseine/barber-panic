import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    modulePreload: false,
  },
  server: {
    port: 5173,
    host: true,
  },
});
