import { createRequire } from 'module';
const require = createRequire(import.meta.url);

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone', // Docker image runs .next/standalone/server.js (see Dockerfile)
  turbopack: {},
  reactStrictMode: true,
  poweredByHeader: false,
  // the seller-website browser tests (playwright.config.js) open the dev server on 127.0.0.1
  allowedDevOrigins: ['127.0.0.1'],

  // Subdomain routing (seller / brand / distributor dashboards, sites.aajteq.com Studio, seller websites) lives in proxy.js.

  // The legal pages live on the marketplace. These run before proxy.js, so the subdomain
  // rewrite never turns them into dashboard paths. permanent → 308.
  async redirects() {
    return [
      { source: '/terms-of-service', destination: 'https://aajteq.com/terms-of-service', permanent: true },
      { source: '/privacy-policy', destination: 'https://aajteq.com/privacy-policy', permanent: true },
    ];
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      // the Website Studio must never be framed by another site
      { source: '/studio', headers: [{ key: 'X-Frame-Options', value: 'DENY' }, { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }] },
    ];
  },

  // Optional obfuscated production bundle:  npm run build:obfuscated
  webpack(config, { isServer, dev }) {
    if (!isServer && !dev && process.env.OBFUSCATE === '1') {
      const WebpackObfuscator = require('webpack-obfuscator');
      config.plugins.push(
        new WebpackObfuscator(
          {
            rotateStringArray: true,
            stringArrayEncoding: ['base64'],
            stringArrayThreshold: 0.2,
            controlFlowFlattening: false,
            deadCodeInjection: false,
            debugProtection: false,
            disableConsoleOutput: true,
          },
          []
        )
      );
    }
    return config;
  },
};

export default nextConfig;
