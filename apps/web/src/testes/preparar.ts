import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Cada teste começa sem DOM, sem armazenamento e na raiz, como o anterior terminou limpo.
afterEach(() => {
  if (typeof window === 'undefined') return; // arquivos que rodam em ambiente Node
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  delete document.documentElement.dataset.movimento;
  document.title = '';
});

// jsdom não implementa rolagem; a casca rola ao topo ao trocar de tela.
if (typeof window !== 'undefined') window.scrollTo = () => {};
