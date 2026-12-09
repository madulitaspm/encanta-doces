import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp } from '../../testes/apoio';

const json = (c: unknown) =>
  new Response(JSON.stringify(c), { status: 200, headers: { 'content-type': 'application/json' } });

describe('Caderneta Encantada', () => {
  it('lista pendentes e vencidos, abre o extrato e mostra o Pix só do saldo informado pelo servidor', async () => {
    const api = criarApiFalsa();
    const original = api.fetch;
    const pedidos: string[] = [];
    api.fetch = (async (e: RequestInfo | URL, init?: RequestInit) => {
      const u = new URL(String(e), 'http://x');
      pedidos.push(u.pathname + u.search);
      if (u.pathname === '/api/caderneta')
        return json({
          hoje: '2027-01-15',
          clientes: [
            {
              clienteId: 'c1',
              cliente_nome: 'Cliente Fictício',
              pendenteCentavos: 7000,
              vencidoCentavos: 2000,
              parcelasPendentes: 2,
              proximoVencimento: '2027-01-30',
            },
          ],
        });
      if (u.pathname === '/api/caderneta/clientes/c1')
        return json({
          hoje: '2027-01-15',
          cliente: { id: 'c1', cliente_nome: 'Cliente Fictício' },
          parcelas: [
            {
              parcelaId: 'p1',
              pedidoId: 'ped',
              numero: 1,
              vencimento: '2027-01-05',
              liquidoCentavos: 3000,
              alocadoCentavos: 1000,
              saldoCentavos: 2000,
              vencida: true,
              diasDeAtraso: 10,
            },
          ],
          recebimentos: [
            {
              id: 'r1',
              parcela_id: 'p1',
              valor_centavos: 1000,
              estorno_de: null,
              data_caixa: '2027-01-03',
            },
          ],
          resumo: { pendenteCentavos: 7000, vencidoCentavos: 2000 },
        });
      if (u.pathname === '/api/caderneta/pix')
        return json({ payload: '000201PIXFICTICIO6304ABCD' });
      if (u.pathname === '/api/caderneta/lembretes')
        return json({
          hoje: '2027-01-15',
          envio: 'desativado',
          motivoDoEnvioDesativado: 'Nenhum envio tarifado está autorizado.',
          itens: [
            {
              clienteId: 'c1',
              cliente_nome: 'Cliente Fictício',
              pendenteCentavos: 7000,
              vencidoCentavos: 2000,
              temContatoWhatsapp: true,
              decisao: { enviar: false, motivos: ['SEM_CONSENTIMENTO', 'SEM_CHAVE_PIX'] },
              mensagem: 'Oi, Cliente Fictício! saldo R$ 70,00',
            },
          ],
        });
      return original(e, init);
    }) as typeof fetch;
    irPara('/caderneta');
    renderizarApp(api);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
    const lista = await screen.findByRole('list', { name: 'Clientes com valores pendentes' });
    expect(lista).toHaveTextContent('Cliente Fictício');
    expect(lista).toHaveTextContent('Vencido');
    await userEvent.click(screen.getByRole('button', { name: 'Ver extrato' }));
    expect(await screen.findByText(/Vencida há 10 dia/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Recebimentos' })).toHaveTextContent(/10,00/);
    await userEvent.type(screen.getByLabelText('Chave Pix da Encanta Doces'), 'chave@exemplo.com');
    await userEvent.type(screen.getByLabelText('Cidade'), 'Sao Paulo');
    expect(await screen.findByLabelText('Pix Copia e Cola')).toHaveTextContent('000201PIXFICTICIO');
    expect(pedidos.some((p) => p.includes('valor_centavos=7000'))).toBe(true);
    expect(within(screen.getByRole('main')).getByText(/não é gravada/)).toBeInTheDocument();
    const lembretes = await screen.findByRole('list', { name: 'Lembretes preparados' });
    expect(lembretes).toHaveTextContent(
      /Bloqueado: sem consentimento registrado, chave Pix não informada/,
    );
    expect(screen.getByText(/Envio desativado/)).toBeInTheDocument();
  });
});
