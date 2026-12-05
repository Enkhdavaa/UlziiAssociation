import { defineConfig, envField } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  output: "server",
  adapter: cloudflare({
    // The site doesn't use astro:assets, so serve images from public/ as they are
    // instead of setting up a Cloudflare Images binding.
    imageService: "passthrough",
  }),
  // Sign-in sessions live in D1 (src/lib/auth.ts), not in Astro sessions.
  // Turning Astro sessions off keeps the adapter from adding a KV namespace.
  session: false,
  site: "http://localhost:8080",
  // Astro 7 changed the default to "jsx", which strips whitespace between
  // inline elements. Keep the Astro 6 behavior so text doesn't run together.
  compressHTML: true,
  server: {
    port: 8080,
    open: true,
  },
  env: {
    // Secrets are read from the Worker's environment on each request, so none
    // of them end up in the built bundle. Set them with `wrangler secret put`
    // (or in the Cloudflare dashboard), and locally in `.dev.vars`.
    schema: {
      GOOGLE_CLIENT_ID: envField.string({ context: "server", access: "secret", optional: true }),
      GOOGLE_CLIENT_SECRET: envField.string({ context: "server", access: "secret", optional: true }),
      // Comma-separated list of admin emails.
      ADMIN_EMAIL: envField.string({ context: "server", access: "secret", optional: true }),
      RESEND_API_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      CONTACT_EMAIL: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
});
