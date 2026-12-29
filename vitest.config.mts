import "dotenv/config";
import { defineConfig } from "vitest/config";
const url = process.env.DIRECT_URL;
const local = url && new URL(url).hostname === "127.0.0.1";
// Test fixtures are rolled back by a local migration role. E2E uses a restricted application role.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    env: local ? { DATABASE_URL: url } : {},
  },
});
