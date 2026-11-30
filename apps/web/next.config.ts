import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@pokebot/rules', '@pokebot/analysis'],
};

export default nextConfig;
