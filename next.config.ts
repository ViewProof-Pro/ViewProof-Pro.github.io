import type { NextConfig } from "next";

/**
 * GitHub Pages serves a project site from https://<user>.github.io/<repo>/.
 * The deploy workflow sets NEXT_PUBLIC_BASE_PATH="/<repo>" automatically.
 * Leave it empty for a user/organisation site or a custom domain.
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  assetPrefix: basePath || undefined,
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default nextConfig;
