import { defineConfig } from 'vitest/config';

/**
 * Configuração só para capturar contratos reais (execução manual):
 *   pnpm exec vitest run --config apps/web/scripts/vitest.capturar.config.ts
 * Não faz parte de `pnpm test` nem de `pnpm verificar`.
 */
export default defineConfig({
  test: {
    root: new URL('../../..', import.meta.url).pathname,
    include: ['apps/web/scripts/capturar-contratos-03e.captura.ts'],
    environment: 'node',
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
