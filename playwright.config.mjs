import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  timeout: 45_000,
  expect: { timeout: 6_000 },
  workers: 1,
  // On GitHub: mark failures on the commit, and give a slow machine one more go.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
});
