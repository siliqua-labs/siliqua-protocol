import type { NextConfig } from "next";

// The browser reaches the Carat service through this site, so it needs no CORS.
const carat = process.env.CARAT_API_URL;

const config: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@siliqua/chain"],
  async rewrites() {
    return carat
      ? [{ source: "/carat-api/:path*", destination: `${carat}/:path*` }]
      : [];
  },
};

export default config;
