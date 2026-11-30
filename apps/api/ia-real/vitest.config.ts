import { defineConfig } from 'vitest/config';

/**
 * Avaliação do modelo REAL (Workers AI). NÃO faz parte de `pnpm test`, `pnpm verificar` nem do CI:
 * só roda por comando explícito, com credenciais e limites informados pelo operador.
 *   pnpm exec vitest run --config apps/api/ia-real/vitest.config.ts
 */
export default defineConfig({
  test: {
    root: new URL('../../..', import.meta.url).pathname,
    include: ['apps/api/ia-real/**/*.ia-real.ts'],
    environment: 'node',
    testTimeout: 600_000,
    hookTimeout: 600_000,
    fileParallelism: false,
  },
});
