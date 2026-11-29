import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tabela } from './Tabela';

const colunas = [{ id: 'a', titulo: 'A', celula: (x: { id: string }) => x.id }];
const linhas = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }));

describe('Tabela: aviso de limite do servidor (03D, revisão complementar)', () => {
  it('lista que atingiu o limite avisa que pode haver mais registros', () => {
    render(
      <Tabela
        legenda="Teste"
        colunas={colunas}
        linhas={linhas(3)}
        chave={(x) => x.id}
        limiteDoServidor={3}
      />,
    );
    expect(screen.getByRole('note')).toHaveTextContent(/no máximo 3 registros.*pode haver mais/);
  });

  it('abaixo do limite ou sem limite informado: nenhum aviso', () => {
    const { rerender } = render(
      <Tabela
        legenda="Teste"
        colunas={colunas}
        linhas={linhas(2)}
        chave={(x) => x.id}
        limiteDoServidor={3}
      />,
    );
    expect(screen.queryByRole('note')).toBeNull();
    rerender(<Tabela legenda="Teste" colunas={colunas} linhas={linhas(5)} chave={(x) => x.id} />);
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getAllByRole('row')).toHaveLength(6);
  });
});
