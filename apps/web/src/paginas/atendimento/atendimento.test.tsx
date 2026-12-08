import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, SENTINELA, violacoesAxe } from '../../testes/apoio';
const entrar = (usuario: string) =>
  userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);

const pedido = (id: string, estado: string) => ({
  id,
  origem: 'pedido',
  estado,
  modalidade: 'retirada',
  data_pedido: '2026-11-25',
  data_entrega_prevista: '2026-11-27',
  canal: null,
  cliente_nome: SENTINELA.cliente,
  cliente_contato: 'contato-ficticio',
  observacoes: null,
});

async function abrir(usuario: string, adaptar?: (api: ReturnType<typeof criarApiFalsa>) => void) {
  document.documentElement.lang = 'pt-BR';
  irPara('/atendimento');
  const api = criarApiFalsa();
  api.definir('/api/pedidos', {
    pedidos: [pedido('ped-aaaa1111', 'pronto'), pedido('ped-bbbb2222', 'encerrado')],
    total: 2,
    limite: 200,
    proximo_cursor: null,
  });
  api.definir('/api/ocorrencias-entrega', {
    ocorrencias: [
      {
        id: 'oc-1',
        pedido_id: 'ped-aaaa1111',
        data_efetiva: '2026-11-26',
        motivo: SENTINELA.motivo,
      },
    ],
  });
  adaptar?.(api);
  renderizarApp(api);
  await entrar(usuario);
  return api;
}
beforeEach(() => window.localStorage.clear());

describe('Atendimento', () => {
  it('mostra só pedidos em andamento, com cliente, e as ocorrências pendentes', async () => {
    await abrir('dev-proprietaria');
    const tabela = await screen.findByRole('table', { name: 'Pedidos em andamento' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(2); // cabeçalho + 1 pedido
    expect(tabela).toHaveTextContent(SENTINELA.cliente);
    expect(tabela).toHaveTextContent('Pronto');
    const oc = await screen.findByRole('table', { name: 'Ocorrências de entrega pendentes' });
    expect(oc).toHaveTextContent(SENTINELA.motivo);
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('lista clientes e histórico de atendimentos, com o rascunho marcado como não enviado', async () => {
    await abrir('dev-proprietaria');
    expect(await screen.findByRole('table', { name: 'Clientes cadastrados' })).toHaveTextContent(
      'Cliente Fictícia',
    );
    const h = await screen.findByRole('table', { name: 'Histórico de atendimentos' });
    expect(h).toHaveTextContent('Olá! Segue o orçamento.');
    expect(h).toHaveTextContent('não enviado');
  });

  it('Atendimento: tela só abre com a exposição reduzida e nunca mostra o motivo (texto livre)', async () => {
    await abrir('dev-atendimento');
    await screen.findByRole('heading', { name: 'Atendimento' });
    await screen.findByRole('table', { name: 'Ocorrências de entrega pendentes' });
    expect(document.body).not.toHaveTextContent(SENTINELA.motivo);
  });

  it('Produção (sem clientes:ler) não vê a tela nem consulta', async () => {
    const api = await abrir('dev-producao');
    expect((await screen.findAllByText(/Sem permissão/i)).length).toBeGreaterThan(0);
    expect(api.contar('/api/ocorrencias-entrega')).toBe(0);
  });
});

describe('Atendimento — D05 clientes recorrentes e duplicidades', () => {
  it('abre o histórico apenas ao escolher o cliente e devolve o foco ao fechar', async () => {
    const caminho = '/api/clientes/cli-1/historico';
    const api = await abrir('dev-proprietaria', (falsa) => {
      const fetchOrig = falsa.fetch;
      falsa.fetch = async (entrada, init) => {
        if (new URL(String(entrada), 'http://localhost').pathname !== caminho)
          return fetchOrig(entrada, init);
        falsa.chamadas.push({
          caminho,
          metodo: 'GET',
          usuario: 'dev-proprietaria',
          cabecalhos: {},
        });
        return new Response(
          JSON.stringify({
            cliente: { id: 'cli-1', nome: 'Cliente Fictícia' },
            pedidos: [],
            atendimentos: [],
            recompra: {
              pedidos: 0,
              ultimo_pedido: null,
              intervalo_medio_dias: null,
              recompra_esperada_em: null,
            },
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      };
    });
    const botao = await screen.findByRole('button', { name: 'Ver histórico de Cliente Fictícia' });
    expect(api.contar(caminho)).toBe(0);
    await userEvent.click(botao);
    const painel = await screen.findByRole('region', { name: 'Histórico do cliente' });
    expect(
      await within(painel).findByText('Nenhum pedido vinculado a este cliente.'),
    ).toBeInTheDocument();
    expect(api.contar(caminho)).toBe(1);
    await userEvent.click(within(painel).getByRole('button', { name: 'Fechar histórico' }));
    expect(screen.queryByRole('region', { name: 'Histórico do cliente' })).toBeNull();
    expect(botao).toHaveFocus();
  });

  it('mostra recorrência, recompra e duplicidades como sinais (sem unir nada)', async () => {
    await abrir('dev-atendimento');
    const t = await screen.findByRole('table', { name: 'Clientes recorrentes e recompra' });
    expect(t).toHaveTextContent('Maria Fictícia');
    expect(t).toHaveTextContent('7 dias');
    expect(t).toHaveTextContent('Sem informação');
    const dup = screen.getByRole('list', { name: 'Possíveis duplicidades' });
    expect(dup).toHaveTextContent('Mesmo nome');
    expect(document.body).toHaveTextContent(/Nada é unido automaticamente/);
    expect(screen.queryByRole('button', { name: /unir|mesclar/i })).toBeNull();
  });
});

describe('Atendimento — D06 canais', () => {
  it('mostra a configuração existente e avisa o que falta, sem inventar horário', async () => {
    await abrir('dev-atendimento');
    const t = await screen.findByRole('table', { name: 'Configuração dos canais' });
    expect(t).toHaveTextContent('WhatsApp');
    expect(t).toHaveTextContent('Caloroso e curto');
    expect(t).toHaveTextContent('Não informado');
    expect(document.body).toHaveTextContent(/Ainda não configurados: Instagram, E-mail/);
    expect(document.body).toHaveTextContent(/Nada é enviado automaticamente/);
  });

  it('respostas rápidas: lista os modelos com a regra das variáveis e sem envio', async () => {
    await abrir('dev-proprietaria');
    expect(await screen.findByRole('table', { name: 'Respostas rápidas' })).toBeTruthy();
    expect(screen.getByText('Confirmação')).toBeTruthy();
    expect(screen.getByText(/nada é enviado automaticamente/)).toBeTruthy();
    expect(await violacoesAxe(document.body)).toEqual([]);
  });
});
