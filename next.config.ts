import type { NextConfig } from "next";

const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
})

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async redirects() {
    // The old v1 hubs are replaced by the student/tutor portals.
    return [
      { source: '/dashboard', destination: '/home', permanent: false },
      { source: '/gps', destination: '/home', permanent: false },
    ];
  },
};

export default withBundleAnalyzer(nextConfig);
