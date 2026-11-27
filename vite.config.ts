import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

// `npm run dev` runs the React app and the Worker (with a local D1 database) together.
export default defineConfig({
  plugins: [react(), cloudflare()],
});
