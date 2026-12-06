/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Bid file uploads are rejected above 4MB in the extract route so they stay
    // under the host request limit. Storm photos are still rejected above 1.2MB
    // in the storm photo handler.
    serverActions: {
      bodySizeLimit: '4mb',
    },
    // Next 14 name for the option Next 15 calls serverExternalPackages.
    // pdfjs-dist stays a runtime require so its optional `canvas` import is not
    // bundled into the compare route.
    serverComponentsExternalPackages: ['pdfjs-dist', 'canvas'],
  },
  webpack: (config) => {
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      canvas: false,
    };
    return config;
  },
};
module.exports = nextConfig;