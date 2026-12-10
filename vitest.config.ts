import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Cada teste monta o banco inteiro (~4-5 s); sob a carga do CI, 30 s estourou em testes corretos (3 execuções seguidas).
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Dois projetos: o que já existia (ambiente Node, sem alteração) e o front-end (Fase 03A),
    // que precisa do ambiente de navegador simulado (jsdom).
    projects: [
      {
        extends: true,
        test: {
          name: 'servidor',
          include: [
            'packages/*/src/**/*.test.ts',
            'apps/api/{src,spike,test}/**/*.test.ts',
            'scripts/**/*.test.mjs',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'web',
          include: ['apps/web/src/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['apps/web/src/testes/preparar.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['packages/*/src/**/*.ts', 'apps/api/src/**/*.ts', 'apps/web/src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.test.ts',
        '**/*.test.tsx',
        '**/index.ts',
        '**/*.gerado.ts',
        'apps/web/src/testes/**',
        'apps/web/src/main.tsx',
      ],
      thresholds: {
        'packages/domain/src/**': { lines: 90, functions: 90, branches: 90, statements: 90 },
      },
    },
  },
});
