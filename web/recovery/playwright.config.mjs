import { defineConfig } from "@playwright/test";

// Servir somente a publicação reconstruída, nunca o diretório do backup.
const baseURL = "http://127.0.0.1:4177/";
export default defineConfig({
  testDir: ".",
  testMatch: "pages.spec.mjs",
  outputDir: "../test-results/recovery",
  timeout: 120000,
  expect: { timeout: 15000 },
  use: { baseURL, serviceWorkers: "block" },
  webServer: {
    command: "python3 -m http.server 4177 --bind 127.0.0.1 --directory ../dist",
    url: baseURL,
    reuseExistingServer: false,
  },
});
