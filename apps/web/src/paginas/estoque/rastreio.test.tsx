import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RastreioLote } from './RastreioLote';

const m = vi.hoisted(() => ({ obter: vi.fn(), permissoes: [] as string[] }));
vi.mock('../../sessao/SessaoProvider', () => ({
  useSessaoAtiva: () => ({ cliente: m, sessao: { permissoes: m.permissoes } }),
}));

const resposta = {
  aviso: 'Rastreio sobre registros aprovados.',
  producoes: [{ id: 'producao-1', lote_produto_id: 'lote-produto-1' }],
  entregas: [
    {
      lote_produto_id: 'lote-produto-1',
      entrega_id: 'entrega-1',
      data_efetiva: '2026-12-03',
      quantidade: 4,
      pedido_id: 'pedido-1',
    },
  ],
  pedidos_ocultos: false,
};

beforeEach(() => {
  m.obter.mockReset();
  m.obter.mockImplementation(async (_: string, validar: (r: unknown) => unknown) =>
    validar(resposta),
  );
});

describe('Rastreio de lote: leitura com permissões existentes', () => {
  it('mostra a cadeia de produção e entrega e usa os vínculos aprovados', async () => {
    m.permissoes = ['estoque:ler', 'producao:ler', 'pedidos:ler'];
    render(<RastreioLote id="lote-insumo-1" />);
    const producoes = await screen.findByRole('table', { name: 'Produções que consumiram o lote' });
    const entregas = screen.getByRole('table', { name: 'Entregas feitas com o lote' });
    expect(
      within(producoes)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual(['/producao/producao-1', '/estoque/lote/lote-produto-1']);
    expect(within(entregas).getByRole('link')).toHaveAttribute('href', '/pedidos/pedido-1');
    expect(within(entregas).getByText('03/12/2026')).toBeInTheDocument();
    expect(m.obter).toHaveBeenCalledWith(
      '/api/estoque/lotes/lote-insumo-1/rastreio',
      expect.any(Function),
    );
  });

  it('sem permissão de pedidos ou produção não mostra detalhes protegidos', async () => {
    m.permissoes = ['estoque:ler'];
    render(<RastreioLote id="lote-insumo-1" />);
    const entregas = await screen.findByRole('table', { name: 'Entregas feitas com o lote' });
    expect(within(entregas).queryByRole('columnheader', { name: 'Pedido' })).toBeNull();
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/estoque/lote/lote-produto-1',
    ]);
  });

  it('sem estoque:ler não carrega nada', () => {
    m.permissoes = ['pedidos:ler'];
    render(<RastreioLote id="lote-insumo-1" />);
    expect(m.obter).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Rastreio do lote' })).toBeNull();
  });
});
