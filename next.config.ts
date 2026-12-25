import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server for the Docker image; `next start` does not support it, so it is opt-in.
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "s4.anilist.co" }],
  },
};

export default nextConfig;
