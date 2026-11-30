import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@pokebot/rules', '@pokebot/analysis', '@pokebot/ai'],
};

export default nextConfig;
