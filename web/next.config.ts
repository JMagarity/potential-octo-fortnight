import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  webpack(config, { dev, webpack }) {
    // Test-only fixtures must never ship in a production bundle.
    if (!dev) config.plugins.push(new webpack.IgnorePlugin({ resourceRegExp: /e2e[\\/]fixtures[\\/]adapter$/ }));
    return config;
  },
};

export default nextConfig;
