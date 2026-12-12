import { defineConfig, devices } from "@playwright/test";

/**
 * Tests de la page dans de vrais navigateurs, sur la version construite (`pnpm test:e2e`).
 * Safari (WebKit) ne tourne que sur GitHub, où il s'installe : c'est le navigateur des iPhone.
 */
const safari = process.env.CI || process.env.E2E_WEBKIT;
const adresse = "http://localhost:4173/";
/** Faux projet Supabase des coulisses : les tests imitent ses réponses (voir `coulisses.e2e.ts`). */
export const SUPABASE_E2E = "https://e2e.supabase.co";

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: adresse,
    locale: "fr-FR",
    // Des animations coupées rendent les tests stables. Un test les remet exprès.
    reducedMotion: "reduce",
    trace: "off",
  },
  projects: [
    {
      name: "ordinateur",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    // Juste au-dessus du passage en deux colonnes (64rem).
    {
      name: "petit-ordinateur",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1024, height: 640 } },
    },
    { name: "telephone", use: { ...devices["Pixel 7"] } },
    // Le plus petit écran courant encore en service.
    {
      name: "petit-telephone",
      use: { ...devices["Pixel 7"], viewport: { width: 320, height: 568 } },
    },
    ...(safari ? [{ name: "iphone", use: { ...devices["iPhone 13"] } }] : []),
  ],
  webServer: {
    command: "pnpm exec vp build && node e2e/serveur.ts",
    env: { VITE_SUPABASE_URL: SUPABASE_E2E, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e" },
    url: adresse,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
