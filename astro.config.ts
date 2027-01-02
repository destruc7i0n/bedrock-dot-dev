import { defineConfig, envField, fontProviders } from "astro/config";

import react from "@astrojs/react";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";

import vercelRedirects from "./src/integrations/vercel-redirects";

export default defineConfig({
  site: "https://bedrock.dev",
  output: "static",
  experimental: {
    incrementalBuild: true,
    parallelPrerender: { workers: 4 },
  },
  trailingSlash: "never",
  prefetch: true,
  prerenderConflictBehavior: "error",
  integrations: [react(), vercelRedirects()],
  adapter: vercel(),
  build: {
    redirects: false,
  },
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      include: ["nprogress"],
    },
    server: {
      // vite rejects unknown Host headers
      allowedHosts: true,
    },
  },
  env: {
    schema: {
      PUBLIC_GA_MEASUREMENT_ID: envField.string({
        context: "client",
        access: "public",
        optional: true,
      }),
      R2_ACCESS_KEY_ID_BEDROCK: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      R2_SECRET_ACCESS_KEY_BEDROCK: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      R2_BUCKET_NAME_BEDROCK: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      R2_ENDPOINT_BEDROCK: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
    },
  },
  fonts: [
    {
      provider: fontProviders.google(),
      name: "Inter",
      cssVariable: "--font-inter",
      weights: [400, 500, 600, 700],
      styles: ["normal"],
      subsets: ["latin"],
      display: "swap",
    },
    {
      provider: fontProviders.google(),
      name: "Fira Code",
      cssVariable: "--font-fira-code",
      weights: [400, 500, 600, 700],
      styles: ["normal"],
      subsets: ["latin"],
      display: "swap",
    },
    {
      provider: fontProviders.local(),
      name: "Monocraft",
      cssVariable: "--font-monocraft",
      options: {
        variants: [
          {
            weight: 400,
            style: "normal",
            src: ["./src/assets/fonts/Monocraft.ttf"],
            display: "swap",
          },
        ],
      },
    },
  ],
});
