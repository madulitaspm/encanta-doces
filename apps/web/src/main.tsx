import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

/**
 * Esqueleto técnico da Fase 01. Não há telas de negócio nem identidade visual aplicada:
 * logos, mascotes, tipografia e protótipos dependem dos arquivos originais e de aprovação
 * (CLAUDE.md, docs/BRAND_GUIDELINES.md, docs/DESIGN_SYSTEM.md).
 */
function Fundacao() {
  return (
    <main>
      <h1>Encanta Doces</h1>
      <p>Fase 01 — fundação técnica. Nenhuma funcionalidade de negócio disponível nesta versão.</p>
    </main>
  );
}

const raiz = document.getElementById('root');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <Fundacao />
    </StrictMode>,
  );
}
