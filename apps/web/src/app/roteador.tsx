import {
  useCallback,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
  type MouseEvent,
} from 'react';

/** Roteador mínimo sobre a History API (sem dependência externa). */
const EVENTO = 'encanta:navegacao';

const assinar = (aviso: () => void) => {
  window.addEventListener('popstate', aviso);
  window.addEventListener(EVENTO, aviso);
  return () => {
    window.removeEventListener('popstate', aviso);
    window.removeEventListener(EVENTO, aviso);
  };
};
const instantaneo = () => window.location.pathname;

export function navegar(para: string): void {
  if (para === window.location.pathname) return;
  window.history.pushState(null, '', para);
  window.dispatchEvent(new Event(EVENTO));
}

export const useCaminho = (): string => useSyncExternalStore(assinar, instantaneo, () => '/');

export function Link({
  para,
  onClick,
  children,
  ...resto
}: { para: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const aoClicar = useCallback(
    (e: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(e);
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return;
      e.preventDefault();
      navegar(para);
    },
    [onClick, para],
  );
  return (
    <a href={para} onClick={aoClicar} {...resto}>
      {children}
    </a>
  );
}
