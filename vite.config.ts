/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { execSync } from "node:child_process";

/* The version label shown in Settings → About. On Vercel this is the commit being
   deployed; locally it falls back to the git commit, then "dev". */
function commitId(): string {
  const fromVercel = process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromVercel) return fromVercel.slice(0, 7);
  try { return execSync("git rev-parse --short HEAD").toString().trim(); }
  catch { return "dev"; }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(commitId()),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    // Vercel builds every branch except the live one as a "preview": our test copy.
    __TEST_COPY__: JSON.stringify(process.env.VERCEL_ENV === "preview"),
  },
  plugins: [
    react(),
    VitePWA({
      // We register the worker ourselves (src/pwa.ts) so an update never reloads the
      // page while a save is still pending.
      injectRegister: false,
      registerType: "prompt",
      // Keep the hand-made manifest in public/ exactly as it was.
      manifest: false,
      workbox: {
        // Only the app's own files are cached. Database traffic is never cached.
        globPatterns: ["**/*.{js,css,html,woff2,png,svg,webmanifest}"],
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/api\//], // the coach always goes to the server
        cleanupOutdatedCaches: true,
        // The barcode reader is about 1 MB, so it's fetched the first time you scan, then kept.
        runtimeCaching: [{ urlPattern: /\/assets\/[^/]+\.wasm$/, handler: "CacheFirst", options: { cacheName: "barcode-reader", expiration: { maxEntries: 2 } } }],
      },
    }),
  ],
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
