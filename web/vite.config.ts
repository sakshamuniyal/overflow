import { defineConfig } from "vite";

export default defineConfig({
  // Relative base so the built page works from any static host or subfolder.
  base: "./",
  build: {
    // Keep off: the CSS minifier reorders a font rule in index.html and the
    // numbers turn into old-style figures.
    cssMinify: false,
  },
});
