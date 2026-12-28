import { defineConfig } from "vite";

export default defineConfig({
  build: {
    // Three.js forms most of the single game bundle; this is expected.
    chunkSizeWarningLimit: 800,
  },
});
