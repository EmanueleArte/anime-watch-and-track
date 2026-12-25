import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

/** This machine's LAN addresses, so phones and tablets on the same network can use `next dev`. */
function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address);
}

const nextConfig: NextConfig = {
  // The whole app (pages, assets, image optimizer) is served under /anime-watch.
  basePath: "/anime-watch",
  // Next blocks its dev WebSocket for any host but localhost, and without it the page never hydrates.
  allowedDevOrigins: process.env.NODE_ENV === "development" ? lanAddresses() : undefined,
  // Self-contained server for the Docker image; `next start` does not support it, so it is opt-in.
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "s4.anilist.co" }],
  },
};

export default nextConfig;
