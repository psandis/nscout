import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { UI_CONFIG } from "./ui-config.js";

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      [UI_CONFIG.apiPrefix]: `http://${UI_CONFIG.host}:${UI_CONFIG.port}`,
    },
  },
  build: {
    outDir: UI_CONFIG.outDir,
  },
});
