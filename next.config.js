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
  },
};
module.exports = nextConfig;