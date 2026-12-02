import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';
const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

const pedido = (id: string, estado: string, canal: string | null) => ({
  id,
  origem: 'pedido',
  estado,
  modalidade: 'retirada',
  data_pedido: '2026-11-25',
  data_entrega_prevista: '2026-11-27',
  canal,
});

async function abrir(usuario: string) {
  document.documentElement.lang = 'pt-BR';
  irPara('/vendas');
  const api = criarApiFalsa();
  api.definir('/api/pedidos', {
    pedidos: [
      pedido('p1', 'confirmado', 'WhatsApp'),
      pedido('p2', 'confirmado', 'WhatsApp'),
      pedido('p3', 'entregue', null),
    ],
    total: 3,
    limite: 200,
    proximo_cursor: null,
  });
  renderizarApp(api);
  await entrar(usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Vendas', () => {
  it('conta pedidos por situação e por canal, sem valores em dinheiro', async () => {
    await abrir('dev-proprietaria');
    const porSituacao = await screen.findByRole('table', { name: 'Pedidos por situação' });
    expect(within(porSituacao).getByText('Confirmado').closest('tr')).toHaveTextContent('2');
    expect(within(porSituacao).getByText('Entregue').closest('tr')).toHaveTextContent('1');
    const porCanal = screen.getByRole('table', { name: 'Pedidos por canal' });
    expect(within(porCanal).getByText('WhatsApp').closest('tr')).toHaveTextContent('2');
    expect(within(porCanal).getByText('Sem canal informado')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/R\$/);
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('Marketing (sem pedidos:ler) não vê a tela nem consulta', async () => {
    const api = await abrir('dev-marketing');
    expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
    expect(api.contar('/api/pedidos')).toBe(0);
  });
});
