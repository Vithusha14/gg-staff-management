import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    serverActions: {
      bodySizeLimit: "11mb",
    },
  },
  async redirects() {
    return [
      // Legacy Software Engineer portal URL -> official /portal/software-engineer.
      {
        source: "/portal/engineering",
        destination: "/portal/software-engineer",
        permanent: true,
      },
      {
        source: "/portal/engineering/:path*",
        destination: "/portal/software-engineer/:path*",
        permanent: true,
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
