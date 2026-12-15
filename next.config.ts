import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The service worker must always be re-checked so offline fixes reach the phone.
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }];
  },
};

export default nextConfig;
