import type { NextConfig } from 'next'
const config: NextConfig = {
  poweredByHeader: false,
  turbopack: { root: process.cwd() },
  devIndicators: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
          },
        ],
      },
    ]
  },
}
export default config
