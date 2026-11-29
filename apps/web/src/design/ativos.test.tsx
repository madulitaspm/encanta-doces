import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Ativo, EspacoReservado } from '../componentes/EspacoReservado';
import { violacoesAxe } from '../testes/apoio';
import { arquivoDoAtivo, ATIVOS, caminhoPermitido } from './ativos';

describe('ativos e espaços reservados (03A-3)', () => {
  it('há identificador para logos, mascotes e os sete guardiões, todos sem arquivo (pendentes)', () => {
    expect(ATIVOS.filter((a) => a.tipo === 'logo').length).toBeGreaterThanOrEqual(7);
    expect(ATIVOS.filter((a) => a.tipo === 'mascote').length).toBeGreaterThanOrEqual(4);
    expect(ATIVOS.filter((a) => a.tipo === 'guardiao')).toHaveLength(7);
    expect(ATIVOS.every((a) => a.arquivo === null)).toBe(true);
  });

  it.each(ATIVOS.map((a) => [a.id, a.nome] as const))(
    '%s mostra moldura com o nome da arte pendente',
    (id, nome) => {
      render(<Ativo id={id} />);
      const moldura = screen.getByRole('img');
      expect(moldura).toHaveAccessibleName(expect.stringContaining(nome));
      expect(moldura).toHaveAccessibleName(expect.stringContaining('pendente'));
    },
  );

  it('identificador desconhecido também cai na moldura (nunca imagem quebrada)', () => {
    render(<Ativo id="nao-existe" />);
    expect(screen.getByRole('img')).toHaveAccessibleName(expect.stringContaining('pendente'));
  });

  it('a moldura não tem violações de acessibilidade', async () => {
    const { container } = render(<EspacoReservado nome="Potinho — feliz" />);
    expect(await violacoesAxe(container)).toEqual([]);
  });

  describe('caminhos aceitos', () => {
    it.each([
      ['mascote', 'assets/brand/mascotes/potinho-feliz.png'],
      ['guardiao', 'assets/guardioes/planner.webp'],
      ['logo', 'assets/brand/logos/principal.svg'],
    ] as const)('%s aceita %s', (tipo, caminho) => {
      expect(caminhoPermitido(tipo, caminho)).toBe(true);
    });

    it.each([
      ['mascote', 'assets/guardioes/planner.png'], // pasta de outro tipo
      ['guardiao', 'assets/brand/mascotes/potinho.png'],
      ['mascote', 'assets/brand/mascotes/../../segredo.png'],
      ['mascote', 'https://exemplo.com/assets/brand/mascotes/x.png'],
      ['mascote', 'assets/brand/mascotes/x.exe'],
      ['mascote', 'assets/brand/mascotes/'],
      ['mascote', 'assets/brand/mascotes//x.png'],
      ['mascote', 'assets/brand/mascotes\\x.png'],
      ['logo', '/etc/passwd'],
    ] as const)('%s recusa %s', (tipo, caminho) => {
      expect(caminhoPermitido(tipo, caminho)).toBe(false);
    });

    it('arquivo inválido num ativo não é usado (fail-closed)', () => {
      expect(
        arquivoDoAtivo({ id: 'x', tipo: 'mascote', nome: 'x', arquivo: 'assets/guardioes/x.png' }),
      ).toBeNull();
      expect(
        arquivoDoAtivo({
          id: 'x',
          tipo: 'mascote',
          nome: 'x',
          arquivo: 'assets/brand/mascotes/x.png',
        }),
      ).toBe('/assets/brand/mascotes/x.png');
    });
  });
});
