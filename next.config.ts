import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep `next dev` from writing AGENTS.md into the repository; CLAUDE.md is maintained by hand.
  agentRules: false,

  // Image optimization
  images: {
    // Enable modern image formats
    formats: ['image/avif', 'image/webp'],
    // Cache optimized images for 1 year (they have hash in filename)
    minimumCacheTTL: 31536000,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'truenas-scale.fold-pence.ts.net',
        pathname: '**',
      },
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
        pathname: '**',
      },
      {
        protocol: 'https',
        hostname: 'img.clerk.com',
        pathname: '**',
      },
      {
        protocol: 'https',
        hostname: '*.clerk.com',
        pathname: '**',
      },
    ],
  },
  
  // Every screen that writes a song lives in the Studio; old addresses keep working.
  async redirects() {
    return [
      ['/musics/create', '/studio/new'],
      ['/admin/dashboard/musics/create', '/studio/new'],
      ['/admin/dashboard/fastcreate', '/studio/new'],
      ['/admin/dashboard/musics/:id/edit', '/studio/songs/:id'],
      ['/admin/review', '/studio/review'],
      ['/admin/review/:id', '/studio/review/:id'],
    ].map(([source, destination]) => ({ source, destination, permanent: false }));
  },

  // Compression
  compress: true,
  
  // Performance optimization
  experimental: {
    // Same reason as agentRules above: no generated upgrade notes in AGENTS.md.
    agentUpgrade: false,
    // The SNL agenda uploaded in the liturgy admin page is larger than the 1 MB default.
    serverActions: { bodySizeLimit: '4mb' },
    // Tree shake unused code more aggressively
    optimizePackageImports: ['lucide-react'],
  },
  
  env: {
    NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
    NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF: process.env.VERCEL_GIT_COMMIT_REF,
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
};

export default nextConfig;
  
