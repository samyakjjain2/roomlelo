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
          {
            key: 'Content-Security-Policy',
            value:
              "default-src 'self'; object-src 'none'; script-src 'self' 'unsafe-inline' https://accounts.google.com https://maps.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; img-src 'self' data: blob: https:; font-src 'self' https://fonts.gstatic.com data:; connect-src 'self' https://roomlelo-api.onrender.com https://*.r2.cloudflarestorage.com https://us.i.posthog.com https://*.sentry.io https://accounts.google.com https://maps.googleapis.com https://*.basemaps.cartocdn.com; frame-src https://accounts.google.com; base-uri 'self'; form-action 'self' https://accounts.google.com",
          },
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
