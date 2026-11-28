import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

// A new id for every build. The app has it baked in (__BUILD_ID__) and the build also writes it
// to /version.json, so an installed app that stays open for days can notice a newer deploy.
const BUILD_ID = Date.now().toString(36);

function versionFile(): Plugin {
  return {
    name: "version-file",
    apply: "build",
    generateBundle() {
      if (this.environment?.name !== "client") return;
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ build: BUILD_ID }) });
    },
  };
}

// `npm run dev` runs the React app and the Worker (with a local D1 database) together.
export default defineConfig({
  plugins: [react(), cloudflare(), versionFile()],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
});
