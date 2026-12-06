// Static export for GitHub Pages. PAGES_BASE_PATH is set by the Pages workflow
// (e.g. "/implied-dates"); empty for local builds.
const basePath = process.env.PAGES_BASE_PATH ?? "";
// PGlite (in-browser Postgres, ~20 MB) is only needed for the local dev exchange.
const localExchange = process.env.NEXT_PUBLIC_EXCHANGE === "local" && !process.env.NEXT_PUBLIC_SUPABASE_URL;

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  turbopack: localExchange ? {} : { resolveAlias: { "@electric-sql/pglite": "./lib/exchange/pglite-stub.ts" } },
};

export default nextConfig;
