import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  css: { postcss: { plugins: [] } },
  server: { port: 5177, proxy: { "/api": "http://127.0.0.1:8797" } },
  build: { outDir: "dist" },
});
