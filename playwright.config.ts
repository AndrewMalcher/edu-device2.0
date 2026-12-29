import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 65000,
  expect: { timeout: 20000 },
  use: {
    actionTimeout: 15000,
    baseURL: "http://127.0.0.1:3176",
    channel: process.platform === "win32" ? "chrome" : undefined,
  },
  webServer: {
    env: { DATABASE_URL: process.env.TEST_RUNTIME_URL ?? "" },
    command: "npm run dev -- --hostname 127.0.0.1 --port 3176",
    url: "http://127.0.0.1:3176/login",
    reuseExistingServer: false,
    timeout: 120000,
  },
});
