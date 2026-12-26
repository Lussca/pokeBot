import { join } from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@pokebot/rules', '@pokebot/analysis', '@pokebot/ai'],
  outputFileTracingRoot: join(import.meta.dirname, '..', '..'),
  // O banco é lido em tempo de execução: precisa ir junto no deploy.
  outputFileTracingIncludes: { '/api/*': ['./data/pokebot.db'] },
};

export default nextConfig;
