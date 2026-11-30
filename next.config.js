/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Photo uploads are JSON with about 1.2MB of base64, plus a little wrapping.
    // Keep the parser limit above that. The photo route also checks the bytes.
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
};
module.exports = nextConfig;