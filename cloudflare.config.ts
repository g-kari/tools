import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "tools",
    entrypoint: "@tanstack/react-start/server-entry",
    compatibilityDate: "2025-01-01",
    compatibilityFlags: ["nodejs_compat"],
    observability: { enabled: true },
  },
});
