import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // The application is served from the domain root. Hashed asset names
  // keep deployment URLs stable while allowing long-lived browser caching.
  base: "/",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    manifest: true
  }
});
