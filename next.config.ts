import type { NextConfig } from "next";
import bundleAnalyzer from '@next/bundle-analyzer';

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
})

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Verification documents are uploaded through a server action (limit: 4 MB; the host's hard limit is ~4.5 MB).
  experimental: { serverActions: { bodySizeLimit: '4mb' } },
  async redirects() {
    // The old v1 hubs are replaced by the student/tutor portals.
    return [
      { source: '/dashboard', destination: '/home', permanent: false },
      { source: '/gps', destination: '/home', permanent: false },
    ];
  },
};

export default withBundleAnalyzer(nextConfig);
