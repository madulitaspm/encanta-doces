import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoricoCliente } from './HistoricoCliente';

const m = vi.hoisted(() => ({
  obter: vi.fn(),
  permissoes: ['clientes:ler', 'pedidos:ler'] as string[],
}));
vi.mock('../../sessao/SessaoProvider', () => ({
  useSessaoAtiva: () => ({
    cliente: m,
    sessao: { perfil: 'proprietaria', permissoes: m.permissoes },
  }),
}));

const FICTICIO = {
  cliente: { id: 'cliente-1', nome: 'Compra Fictícia', contato: 'CONTATO_SENTINELA' },
  pedidos: [
    {
      id: 'pedido-1',
      data_pedido: '2026-12-01',
      data_entrega_prevista: '2026-12-03',
      estado: 'entregue',
      preco: 'VALOR_SENTINELA',
    },
  ],
  atendimentos: [
    {
      id: 'atend-1',
      data: '2026-12-03',
      canal: 'whatsapp',
      status: 'resolvido',
      observacoes: 'OBS_SENTINELA',
    },
  ],
  recompra: {
    pedidos: 2,
    ultimo_pedido: '2026-12-01',
    intervalo_medio_dias: 2.5,
    recompra_esperada_em: '2026-12-04',
  },
};

beforeEach(() => {
  m.permissoes = ['clientes:ler', 'pedidos:ler'];
  m.obter.mockReset();
  m.obter.mockImplementation(async (_: string, validar: (r: unknown) => unknown) =>
    validar(FICTICIO),
  );
});

describe('D05 — histórico do cliente', () => {
  it('mostra pedidos vinculados, recompra e metadados de atendimento, sem dados extras', async () => {
    const fechar = vi.fn();
    render(<HistoricoCliente clienteId="cliente-1" aoFechar={fechar} />);
    const pedidos = await screen.findByRole('table', { name: 'Pedidos vinculados a este cliente' });
    const atendimentos = screen.getByRole('table', { name: 'Atendimentos deste cliente' });
    expect(screen.getByText('Compra Fictícia')).toBeInTheDocument();
    expect(screen.getByText('2,5 dias')).toBeInTheDocument();
    expect(within(pedidos).getByRole('link')).toHaveAttribute('href', '/pedidos/pedido-1');
    expect(within(atendimentos).getByText('WhatsApp')).toBeInTheDocument();
    expect(within(atendimentos).getByText('Resolvido')).toBeInTheDocument();
    expect(screen.queryByText(/_SENTINELA/)).toBeNull();
    expect(m.obter).toHaveBeenCalledWith('/api/clientes/cliente-1/historico', expect.any(Function));
    await userEvent.click(screen.getByRole('button', { name: 'Fechar histórico' }));
    expect(fechar).toHaveBeenCalledOnce();
  });

  it('não mostra pedido ou recompra sem pedidos:ler, nem consulta sem clientes:ler', async () => {
    m.permissoes = ['clientes:ler'];
    const r = render(<HistoricoCliente clienteId="cliente-1" aoFechar={() => {}} />);
    expect(
      await screen.findByRole('table', { name: 'Atendimentos deste cliente' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Intervalo médio')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    r.unmount();

    m.obter.mockClear();
    m.permissoes = ['pedidos:ler'];
    render(<HistoricoCliente clienteId="cliente-1" aoFechar={() => {}} />);
    expect(screen.queryByRole('region', { name: 'Histórico do cliente' })).toBeNull();
    expect(m.obter).not.toHaveBeenCalled();
  });

  it('não mostra o histórico anterior ao trocar de cliente e rejeita resposta de outro ID', async () => {
    const { rerender } = render(<HistoricoCliente clienteId="cliente-1" aoFechar={() => {}} />);
    expect(await screen.findByText('Compra Fictícia')).toBeInTheDocument();

    rerender(<HistoricoCliente clienteId="cliente-2" aoFechar={() => {}} />);
    expect(screen.queryByText('Compra Fictícia')).toBeNull();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Compra Fictícia')).toBeNull();
  });

  it('distingue ausência de registros de dados de recompra não informados', async () => {
    m.obter.mockImplementationOnce(async (_: string, validar: (r: unknown) => unknown) =>
      validar({
        ...FICTICIO,
        pedidos: [],
        atendimentos: [],
        recompra: { pedidos: 0, intervalo_medio_dias: null },
      }),
    );
    render(<HistoricoCliente clienteId="cliente-1" aoFechar={() => {}} />);
    expect(await screen.findByText('Nenhum pedido vinculado a este cliente.')).toBeInTheDocument();
    expect(
      screen.getByText('Nenhum atendimento registrado para este cliente.'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Sem informação').length).toBeGreaterThan(0);
  });
});
