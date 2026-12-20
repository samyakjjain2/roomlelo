/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@roomrenter/ui', '@roomrenter/contracts', '@roomrenter/geo-utils'],
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
};

module.exports = nextConfig;
