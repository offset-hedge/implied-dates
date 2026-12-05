/** Local-only viewer: static export read from ../data at build time. */
const nextConfig = {
  output: "export",
  trailingSlash: true, // /e/<id>/index.html, so a plain static server works
  images: { unoptimized: true },
  poweredByHeader: false,
};
export default nextConfig;
