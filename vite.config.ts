// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv, mergeConfig, type ConfigEnv } from "vite";

const baseConfig = defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    // Pre-bundle router internals up front so the dev server never re-optimizes mid-session,
    // which reloads a second React copy and crashes with "resolveDispatcher().use".
    optimizeDeps: {
      include: [
        "@tanstack/router-core",
        "@tanstack/router-core/isServer",
        "@tanstack/router-core/ssr/client",
        "seroval",
      ],
    },
  },
});

export default async (env: ConfigEnv) => {
  const config = await baseConfig(env);
  const values = loadEnv(env.mode, process.cwd(), "");
  // Only public connection settings belong in the browser bundle, never private keys.
  const publicSettings = {
    VITE_SUPABASE_URL: values['VITE_SUPABASE_URL'] || values['SUPABASE_URL'],
    VITE_SUPABASE_PUBLISHABLE_KEY: values['VITE_SUPABASE_PUBLISHABLE_KEY'] || values['SUPABASE_PUBLISHABLE_KEY'],
  };
  const definitions: Record<string, string> = {};
  for (const [key, value] of Object.entries(publicSettings)) {
    if (value) definitions[`import.meta.env.${key}`] = JSON.stringify(value);
  }
  return mergeConfig(config, { define: definitions });
};
