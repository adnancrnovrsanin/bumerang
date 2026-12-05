import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vitest/config";

/**
 * Convex Auth hashes passwords with `password-hash-wasm`, which imports its
 * `.wasm` file as a compiled `WebAssembly.Module`, the way the Convex bundler
 * loads it. Vite has no such loader, so this plugin provides one for tests.
 */
function wasmModule(): Plugin {
  return {
    name: "wasm-module",
    enforce: "pre",
    load(id) {
      const path = id.split("?")[0];
      if (!path.endsWith(".wasm")) {
        return null;
      }
      const base64 = readFileSync(path).toString("base64");
      return [
        `const bytes = Uint8Array.from(atob("${base64}"), (c) => c.charCodeAt(0));`,
        "export default new WebAssembly.Module(bytes);",
      ].join("\n");
    },
  };
}

export default defineConfig({
  plugins: [wasmModule()],
  test: {
    environment: "edge-runtime",
    // Convex Auth checks token issuers against the deployment URL.
    env: { CONVEX_CLOUD_URL: "https://test.convex.cloud" },
    server: {
      deps: {
        inline: ["convex-test", "@convex-dev/auth", "password-hash-wasm"],
      },
    },
  },
});
