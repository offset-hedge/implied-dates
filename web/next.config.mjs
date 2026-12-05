/** Static export read from ../data at build time.
 *  Local:        npm run build            -> served at /
 *  GitHub Pages: PAGES_BASE_PATH=/implied-dates SITE_URL=https://offset-hedge.github.io/implied-dates npm run build
 */
const basePath = process.env.PAGES_BASE_PATH ?? "";

const nextConfig = {
  output: "export",
  basePath,
  trailingSlash: true, // /e/<id>/index.html, so any static host works
  images: { unoptimized: true },
  poweredByHeader: false,
};
export default nextConfig;
