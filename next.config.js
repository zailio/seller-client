import { createRequire } from 'module';
const require = createRequire(import.meta.url);

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone', // Docker image runs .next/standalone/server.js (see Dockerfile)
  turbopack: {},
  reactStrictMode: true,

  // Subdomain → dashboard routing (seller / brand / distributor) lives in proxy.js.

  // The legal pages live on the marketplace. These run before proxy.js, so the subdomain
  // rewrite never turns them into dashboard paths. permanent → 308.
  async redirects() {
    return [
      { source: '/terms-of-service', destination: 'https://aajteq.com/terms-of-service', permanent: true },
      { source: '/privacy-policy', destination: 'https://aajteq.com/privacy-policy', permanent: true },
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
