import { defineConfig } from "@playwright/test";
export default defineConfig({
  webServer: {
    command:
      '".venv\\Scripts\\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8001',
    cwd: "..",
    env: { MTG_DATA_DIR: "data/e2e", MTG_AUTO_REFRESH: "0" },
    url: "http://127.0.0.1:8001/api/health",
    reuseExistingServer: false,
    timeout: 30000,
  },
  testDir: "./e2e",
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:8001",
    headless: true,
    actionTimeout: 10000,
    userAgent: "TheHedron/0.1 (Chromium local integration tests)",
  },
  workers: 1,
  reporter: "list",
});
