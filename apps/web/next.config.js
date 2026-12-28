/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@roomrenter/ui', '@roomrenter/contracts', '@roomrenter/geo-utils'],
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self), microphone=()' },
        ],
      },
    ];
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
