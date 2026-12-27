/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@roomrenter/ui', '@roomrenter/contracts', '@roomrenter/geo-utils'],
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      {
        source: '/rooms-in/old-palasia',
        destination: '/rooms-in/palasia',
        permanent: true,
      },
      {
        source: '/rooms-in/new-palasia',
        destination: '/rooms-in/palasia',
        permanent: true,
      },
    ];
  },
};

module.exports = nextConfig;
