import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist' },
  server: {
    // O ambiente de testes pode expor este servidor à rede doméstica (`--host`): nunca servir o
    // banco de teste, backups, segredos nem o histórico do Git (negações padrão + as do projeto).
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.teste-proprietaria/**',
        '**/*.sqlite*',
        '**/*.sql',
      ],
    },
    // Desenvolvimento local: a API roda com `pnpm --filter @encanta/api dev` (wrangler, porta 8787).
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
