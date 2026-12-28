import { defineConfig } from "vite";

export default defineConfig({
  // The site is served from https://<user>.github.io/protocol-vs-zil/
  base: "/protocol-vs-zil/",
  build: {
    // Three.js forms most of the single game bundle; this is expected.
    chunkSizeWarningLimit: 800,
  },
});
