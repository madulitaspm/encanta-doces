import { useSyncExternalStore } from 'react';

/** Largura a partir da qual o menu vira barra lateral. Mantida igual no CSS (`app.css`). */
export const LARGURA_MENU_LATERAL = 861;
const CONSULTA = `(min-width: ${LARGURA_MENU_LATERAL}px)`;

const assinar = (aviso: () => void) => {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const m = window.matchMedia(CONSULTA);
  m.addEventListener('change', aviso);
  return () => m.removeEventListener('change', aviso);
};
const largo = () =>
  typeof window.matchMedia === 'function' ? window.matchMedia(CONSULTA).matches : true;

/** true em telas estreitas (barra inferior). Sem matchMedia, assume tela larga. */
export const useCompacto = (): boolean => !useSyncExternalStore(assinar, largo, () => true);
