import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Enable static optimization
  output: 'standalone',
  
  // Turbopack configuration (Next.js 16+)
  // Empty config to silence warning - webpack config is still needed for FFmpeg.wasm
  turbopack: {},
  
  // Webpack configuration for FFmpeg.wasm and pdfjs
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        crypto: false,
      };
    }
    // Ignore dynamic import warnings for FFmpeg and pdfjs
    config.module = {
      ...config.module,
      unknownContextCritical: false,
    };
    return config;
  },
  
  // sharp ships a platform-specific native binary. Bundling it produces a
  // module that throws on import, which took down every method on the upload
  // route - including a GET that never touches sharp. Left external, it is
  // required from node_modules at runtime like any other native dependency.
  serverExternalPackages: ["sharp"],

  // Image optimization
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      // Listing screenshots live in Supabase Storage. Serving them through
      // next/image means Vercel's CDN caches each file at the edge, so
      // Supabase serves it once per cache period rather than once per page
      // view. The free tier allows 5 GB of egress a month, which direct
      // serving would spend in roughly 13,000 page views.
      //
      // Narrowed to the public object path: that is the only thing we ever
      // want optimised from this host, and an open pattern would turn the
      // image optimiser into a proxy for anything else served there.
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },
  
  // Compression
  compress: true,
  
  // Redirects for URL canonicalization
  async redirects() {
    return [
      // www.aisocialtools.co serves the entire site on a second hostname with a
      // 200. The canonical tag already points at the apex, so Google will most
      // likely consolidate - but a crawlable duplicate host still spends crawl
      // budget this domain has none of. A 308 says it unambiguously and costs
      // nothing. Declarative rather than middleware: middleware.ts is scoped to
      // /tools and /blog on purpose, and widening it to every route to catch a
      // hostname would be a far larger blast radius than this needs.
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.aisocialtools.co' }],
        destination: 'https://aisocialtools.co/:path*',
        permanent: true,
      },
      // Submitting now requires an account, so the old anonymous form has no
      // route to the new flow. Temporary rather than permanent: this URL has
      // been indexed, and a 308 would hand its place to an auth-gated page.
      // If a public "submit your tool" landing page is wanted back, it goes
      // here and this redirect comes out.
      {
        source: '/ai-directory/submit',
        destination: '/account/submit',
        permanent: false,
      },
      // Remove trailing slashes (except for root)
      {
        source: '/:path+/',
        destination: '/:path+',
        permanent: true,
      },
      // /ai-tools was the old AI-tools listing; merged into /ai-directory
      {
        source: '/ai-tools',
        destination: '/ai-directory',
        permanent: true,
      },
      // Author page consolidated into /about.
      { source: '/author',   destination: '/about', permanent: true },
      // The 15 SaaS-review pages were removed. Only Grammarly still redirects:
      // it has a real destination in the directory. The other 14 pointed at
      // /tools/social-media, and /tools/* is 410 Gone since cd105b4 - so they
      // resolved 308 -> 410, a two-hop chain ending in the same answer the
      // source would have given on its own. Deleted, so middleware.ts 410s them
      // directly. Same reason the finance/pdf/hub redirects below are gone.
      { source: '/tools/grammarly',      destination: '/ai-directory/grammarly', permanent: true },

      // Construction calculators moved to their own site (freeconstructiontools.com)
      // with FLAT URLs (e.g. /tools/construction/concrete-calculator -> /concrete-calculator).
      // The wildcard maps every old calculator path to its new flat equivalent.
      { source: '/tools/construction', destination: 'https://freeconstructiontools.com', permanent: true },
      { source: '/tools/construction/:slug*', destination: 'https://freeconstructiontools.com/:slug*', permanent: true },



    ];
  },

  // Headers for SEO, Security, and Performance
  async headers() {
    return [
      // Embeddable widgets — must be framable by third-party sites, so this
      // rule deliberately omits X-Frame-Options and sets frame-ancestors *.
      // It is listed FIRST and the rule below excludes /embed/, otherwise the
      // site-wide SAMEORIGIN would apply and every external embed would be
      // blocked with nothing but a console error to show for it.
      {
        source: '/embed/:path*',
        headers: [
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
          // frame-ancestors * is the modern replacement for X-Frame-Options
          // here. X-Frame-Options has no "allow any origin" value, so the only
          // way to permit third-party framing is to not send it at all.
          { key: 'Content-Security-Policy', value: "frame-ancestors *;" },
          // Widgets are static once built; let intermediaries cache them.
          { key: 'Cache-Control', value: 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      // The bulk directory index is a large, rarely-changing data file fetched
      // on demand by /ai-directory. Under the site-wide must-revalidate rule it
      // costs a round-trip on every search session, so it is excluded below and
      // cached properly here instead.
      {
        source: '/ai-directory-index.json',
        headers: [
          { key: 'Content-Type', value: 'application/json; charset=utf-8' },
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
          },
        ],
      },
      {
        // Everything except /embed/ and the directory index — see rules above.
        source: '/((?!embed/|ai-directory-index\\.json).*)',
        headers: [
          // DNS and Performance - Critical for Core Web Vitals
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on'
          },
          // Security Headers
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN'
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block'
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin'
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()'
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload'
          },
          // Content Security Policy
          {
            key: 'Content-Security-Policy',
            value: "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://www.google-analytics.com https://cdn.jsdelivr.net https://unpkg.com https://pagead2.googlesyndication.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://analytics.google.com https://www.google.com https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://api.datamuse.com https://www.google-analytics.com https://www.googletagmanager.com https://cdn.jsdelivr.net https://unpkg.com https://*.googleapis.com https://*.firebaseio.com https://*.cloudfunctions.net https://firebase.googleapis.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://image.pollinations.ai https://api.remove.bg https://api.replicate.com https://replicate.delivery https://*.replicate.delivery https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net; frame-src 'self' https://accounts.google.com https://*.supabase.co https://googleads.g.doubleclick.net https://challenges.cloudflare.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com; worker-src 'self' blob: https://cdn.jsdelivr.net https://unpkg.com; media-src 'self' blob: https:;"
          },
          // Cache Control for HTML pages — must-revalidate so content updates are picked up
          {
            key: 'Cache-Control',
            value: 'public, max-age=0, must-revalidate'
          }
        ],
      },
      // Immutable long-lived cache for Next.js hashed static assets only
      {
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable'
          }
        ],
      },
      // Cache headers for API routes
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, max-age=0'
          }
        ],
      },
    ];
  },
};

export default nextConfig;
