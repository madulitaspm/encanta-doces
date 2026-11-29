import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LARGURA_MENU_LATERAL, useCompacto } from './useCompacto';

function Sonda() {
  return <p>{useCompacto() ? 'compacto' : 'largo'}</p>;
}

type Ouvinte = () => void;

function simularMatchMedia(inicial: boolean) {
  let largo = inicial;
  const ouvintes = new Set<Ouvinte>();
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    get matches() {
      return consulta.includes(String(LARGURA_MENU_LATERAL)) ? largo : false;
    },
    addEventListener: (_: string, f: Ouvinte) => ouvintes.add(f),
    removeEventListener: (_: string, f: Ouvinte) => ouvintes.delete(f),
  }));
  return (novo: boolean) => {
    largo = novo;
    ouvintes.forEach((f) => f());
  };
}

describe('useCompacto (menu lateral × barra inferior)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('o ponto de corte é o mesmo valor usado no CSS (861 px)', () => {
    expect(LARGURA_MENU_LATERAL).toBe(861);
  });

  it('sem matchMedia assume tela larga (nunca esconde o menu)', () => {
    vi.stubGlobal('matchMedia', undefined);
    render(<Sonda />);
    expect(screen.getByText('largo')).toBeInTheDocument();
  });

  it('tela estreita → compacto; reage à mudança de largura', () => {
    const mudar = simularMatchMedia(false);
    render(<Sonda />);
    expect(screen.getByText('compacto')).toBeInTheDocument();
    act(() => mudar(true));
    expect(screen.getByText('largo')).toBeInTheDocument();
    act(() => mudar(false));
    expect(screen.getByText('compacto')).toBeInTheDocument();
  });
});
