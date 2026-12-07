// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Outside Lovable (local dev, Docker builds) nothing injects server secrets, and Vite
// only exposes VITE_* values to the browser. Load .env / .env.local into process.env
// so server functions can read SUPABASE_* and the AI keys. Never overrides values that
// are already set, so hosted environments are unaffected.
{
  const mode = process.env.NODE_ENV === "production" ? "production" : "development";
  const fileEnv = loadEnv(mode, process.cwd(), "");
  for (const [k, v] of Object.entries(fileEnv)) {
    if (process.env[k] === undefined && v !== "") process.env[k] = v;
  }
  const alias = (target: string, ...sources: string[]) => {
    if (process.env[target]) return;
    const found = sources.map((s) => process.env[s]).find(Boolean);
    if (found) process.env[target] = found;
  };
  // Older docs used the "anon key" name for the same public key.
  alias("VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY");
  alias("VITE_SUPABASE_URL", "SUPABASE_URL");
  // Server-side code reads the un-prefixed names.
  alias("SUPABASE_URL", "VITE_SUPABASE_URL");
  alias("SUPABASE_PUBLISHABLE_KEY", "VITE_SUPABASE_PUBLISHABLE_KEY");
}

// vite-plugin-pwa writes sw.js into Vite's top-level build.outDir ("dist"), but Nitro
// serves client files from its own folder, so outside Lovable the service worker was
// never published (404 on /sw.js). Point it at the folder each Nitro preset serves.
// Lovable's own build serves "dist" already, so it is left alone.
const pwaOutDir = (() => {
  const preset = process.env.NITRO_PRESET ?? process.env.SERVER_PRESET;
  if (preset === "vercel" || process.env.VERCEL === "1") return ".vercel/output/static";
  if (preset === "node-server" || preset === "node") return ".output/public";
  return undefined;
})();

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: [
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: null,
        filename: "sw.js",
        ...(pwaOutDir ? { outDir: pwaOutDir } : {}),
        devOptions: { enabled: false },
        includeAssets: ["favicon.png", "apple-touch-icon.png"],
        manifest: {
          name: "Pratikriya — Instant AI feedback",
          short_name: "Pratikriya",
          description:
            "Ask any academic question and get calm, personalized AI feedback in seconds.",
          theme_color: "#8FB89C",
          background_color: "#F7F5F0",
          display: "standalone",
          start_url: "/",
          scope: "/",
          icons: [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
          ],
        },
        workbox: {
          navigateFallback: "/",
          navigateFallbackDenylist: [/^\/~oauth/, /^\/api\//, /^\/_serverFn\//],
          globPatterns: ["**/*.{js,css,html,ico,png,svg,webp,woff,woff2}"],
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === "navigate",
              handler: "NetworkFirst",
              options: {
                cacheName: "pratikriya-pages",
                networkTimeoutSeconds: 4,
                expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 * 7 },
              },
            },
            {
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && /\.(?:js|css|woff2?|png|jpg|jpeg|svg|webp|ico)$/.test(url.pathname),
              handler: "CacheFirst",
              options: {
                cacheName: "pratikriya-assets",
                expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
          ],
        },
      }),
    ],
  },
});
