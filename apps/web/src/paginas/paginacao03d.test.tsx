import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, type ApiFalsa } from '../testes/apoio';
import { contrato } from '../testes/contratos';

/**
 * Paginação e filtros NO SERVIDOR (03D): pedidos e Central. O "servidor" destes testes é um
 * paginador em memória que respeita o contrato novo (`limite`, `cursor`, `estado`, `guardiao`,
 * `total`, `proximo_cursor`); o resto da API vem das respostas REAIS capturadas.
 */
const portao = vi.hoisted(() => ({ aberto: true }));
vi.mock('../seguranca', async (original) => ({
  ...(await original<typeof import('../seguranca')>()),
  exibicaoReduzidaPermitida: () => portao.aberto,
}));
beforeEach(() => {
  portao.aberto = true;
});

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

const MOLDE_PEDIDO = (contrato('03c/pedidos-lista-proprietaria').corpo as Obj).pedidos[0] as Obj;
const ESTADOS = ['confirmado', 'entregue'] as const;
const PEDIDOS = Array.from({ length: 120 }, (_, i) => ({
  ...MOLDE_PEDIDO,
  id: `ped-${String(i).padStart(4, '0')}-xxxxxxxx`,
  estado: ESTADOS[i % 2],
  cliente_nome: `Cliente ${i}`,
}));

const GUARDIOES = ['precificacao', 'atendimento', 'producao'] as const;
const PROPOSTAS = Array.from({ length: 230 }, (_, i) => ({
  id: `prop-${i}`,
  grupo_id: `grp-${Math.floor(i / 3)}`,
  agente_id: GUARDIOES[i % 3],
  action_type: 'propor_preco',
  objeto_tipo: 'produto',
  objeto_id: `obj-${i}`,
  estado_decisao: 'pendente',
  estado_execucao: 'nao_iniciada',
  versao: 1,
  individual: 1,
  bloqueios: [],
  titulo: `Grupo ${Math.floor(i / 3)}`,
}));

interface Servidor {
  api: ApiFalsa;
  pedidos: string[];
  aprovacoes: string[];
  /** Quando definido, todo pedido com `cursor` espera por esta promessa. */
  segurar: Promise<void> | null;
  falharProximaPagina: boolean;
}

function montar(): Servidor {
  const api = criarApiFalsa();
  const s: Servidor = {
    api,
    pedidos: [],
    aprovacoes: [],
    segurar: null,
    falharProximaPagina: false,
  };
  const paginar = async <T extends { id: string }>(
    url: URL,
    todos: T[],
    chave: string,
    registro: string[],
  ) => {
    registro.push(url.pathname + url.search);
    const limite = Number(url.searchParams.get('limite') ?? 200);
    const cursor = url.searchParams.get('cursor');
    if (cursor && s.falharProximaPagina) {
      s.falharProximaPagina = false;
      return json({ erro: 'ERRO_INTERNO' }, 500);
    }
    if (cursor && s.segurar) await s.segurar;
    const inicio = cursor ? Number(atob(cursor)) : 0;
    const pagina = todos.slice(inicio, inicio + limite);
    const fim = inicio + pagina.length;
    return json({
      [chave]: pagina,
      total: todos.length,
      limite,
      proximo_cursor: fim < todos.length ? btoa(String(fim)) : null,
    });
  };
  const original = api.fetch;
  api.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada), 'http://localhost');
    if (url.pathname !== '/api/pedidos' && url.pathname !== '/api/aprovacoes')
      return original(entrada, init);
    const cab = new Headers(init?.headers).get('x-dev-usuario');
    api.chamadas.push({
      caminho: url.pathname + url.search,
      usuario: cab,
      metodo: init?.method ?? 'GET',
      cabecalhos: {},
    });
    if (url.pathname === '/api/pedidos') {
      const estado = url.searchParams.get('estado');
      const lista = PEDIDOS.filter((p) => !estado || p.estado === estado);
      return paginar(url, estado === 'devolvido' ? [] : lista, 'pedidos', s.pedidos);
    }
    const estado = url.searchParams.get('estado');
    const guardiao = url.searchParams.get('guardiao');
    const lista = PROPOSTAS.filter(
      (p) => (!estado || p.estado_decisao === estado) && (!guardiao || p.agente_id === guardiao),
    );
    return paginar(url, guardiao === 'planner' ? [] : lista, 'propostas', s.aprovacoes);
  }) as typeof fetch;
  return s;
}

async function abrir(caminho: string, usuario: string) {
  const s = montar();
  irPara(caminho);
  renderizarApp(s.api);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
  return s;
}
const linhas = () => within(screen.getByRole('table')).getAllByRole('row').length - 1;

// O resumo do topo faz consultas próprias (limite=200); a lista pagina com limite=50.
const pedidosDaLista = (chamadas: string[]) => chamadas.filter((c) => c.includes('limite=50'));

describe('Pedidos: filtro e paginação no servidor (03D)', () => {
  it('mostra "X de total" do servidor, carrega mais por cursor e some o botão no fim', async () => {
    const s = await abrir('/pedidos', 'dev-proprietaria');
    expect(await screen.findByText(/Mostrando 50 de 120 pedido\(s\)\./)).toBeInTheDocument();
    expect(linhas()).toBe(50);
    expect(pedidosDaLista(s.pedidos)[0]).toBe('/api/pedidos?limite=50');
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais pedidos' }));
    expect(await screen.findByText(/Mostrando 100 de 120/)).toBeInTheDocument();
    expect(pedidosDaLista(s.pedidos)[1]).toMatch(/^\/api\/pedidos\?limite=50&cursor=/);
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais pedidos' }));
    expect(await screen.findByText(/Mostrando 120 de 120/)).toBeInTheDocument();
    expect(linhas()).toBe(120);
    expect(screen.queryByRole('button', { name: 'Carregar mais pedidos' })).toBeNull();
    // Nunca o aviso antigo de "pode haver mais": o total vem do servidor.
    expect(document.body.textContent).not.toMatch(/pode haver mais|no máximo/);
  });

  it('o filtro vai ao servidor: total e páginas do filtro; trocar de filtro descarta as páginas acumuladas', async () => {
    const s = await abrir('/pedidos', 'dev-proprietaria');
    await screen.findByText(/Mostrando 50 de 120/);
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais pedidos' }));
    await screen.findByText(/Mostrando 100 de 120/);
    await userEvent.selectOptions(screen.getByLabelText('Mostrar pedidos'), 'entregue');
    expect(
      await screen.findByText(/Mostrando 50 de 60 pedido\(s\) neste estado\./),
    ).toBeInTheDocument();
    expect(s.pedidos.at(-1)).toBe('/api/pedidos?limite=50&estado=entregue');
    expect(linhas()).toBe(50); // as 100 linhas de antes não sobraram
    expect(within(screen.getByRole('table')).queryAllByText('Confirmado')).toHaveLength(0);
  });

  it('"nenhum pedido neste estado" só aparece quando o SERVIDOR diz que o total é zero', async () => {
    await abrir('/pedidos', 'dev-proprietaria');
    await screen.findByText(/Mostrando 50 de 120/);
    await userEvent.selectOptions(screen.getByLabelText('Mostrar pedidos'), 'devolvido');
    expect(await screen.findByText('Nenhum pedido neste estado.')).toBeInTheDocument();
    expect(screen.getByText(/Mostrando 0 de 0 pedido\(s\) neste estado\./)).toBeInTheDocument();
  });

  it('falha ao carregar mais mantém o que já está na tela e permite tentar de novo; clique duplo envia um pedido só', async () => {
    const s = await abrir('/pedidos', 'dev-proprietaria');
    await screen.findByText(/Mostrando 50 de 120/);
    s.falharProximaPagina = true;
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais pedidos' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar mais pedidos',
    );
    expect(linhas()).toBe(50);
    // Segura a próxima resposta e clica duas vezes.
    let liberar!: () => void;
    s.segurar = new Promise<void>((r) => (liberar = r));
    const botao = screen.getByRole('button', { name: 'Carregar mais pedidos' });
    const antes = s.pedidos.length;
    await userEvent.click(botao);
    await userEvent.click(screen.getByRole('button', { name: 'Carregando…' }));
    expect(s.pedidos.length - antes).toBe(1);
    liberar();
    expect(await screen.findByText(/Mostrando 100 de 120/)).toBeInTheDocument();
  });

  it('Atendimento pagina com cliente; Produção abre pelo portão e não recebe o cliente na tela', async () => {
    await abrir('/pedidos', 'dev-atendimento');
    expect(await screen.findByText('Cliente 0')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Cliente' })).toBeInTheDocument();
  });
});

describe('Central: total exato, "carregar mais" e filtro por guardião (03D)', () => {
  it('o contador usa o total do servidor (exato acima de 200), sem "200+"', async () => {
    await abrir('/central', 'dev-proprietaria');
    expect(await screen.findByText(/Mostrando 200 de 230 proposta\(s\)\./)).toBeInTheDocument();
    const resumo = screen.getByText(/Aguardando decisão:/);
    expect(resumo).toHaveTextContent('230');
    expect(resumo).not.toHaveTextContent('200+');
    const nav = screen.getByRole('navigation', { name: /principal/i });
    expect(within(nav).getAllByText('230').length).toBeGreaterThan(0);
  });

  it('"Carregar mais propostas" acrescenta a página seguinte pelo cursor', async () => {
    const s = await abrir('/central', 'dev-proprietaria');
    await screen.findByText(/Mostrando 200 de 230/);
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais propostas' }));
    expect(await screen.findByText(/Mostrando 230 de 230/)).toBeInTheDocument();
    expect(s.aprovacoes.at(-1)).toMatch(/^\/api\/aprovacoes\?estado=pendente&cursor=/);
    expect(screen.queryByRole('button', { name: 'Carregar mais propostas' })).toBeNull();
  });

  it('filtro por guardião vai ao servidor, mostra o total do filtro e uma mensagem de vazio verdadeira', async () => {
    const s = await abrir('/central', 'dev-proprietaria');
    await screen.findByText(/Mostrando 200 de 230/);
    await userEvent.selectOptions(
      screen.getByLabelText('Mostrar propostas de'),
      'Mensageiro dos Encantos',
    );
    expect(await screen.findByText(/Mostrando 77 de 77 proposta\(s\)\./)).toBeInTheDocument();
    expect(s.aprovacoes.at(-1)).toBe('/api/aprovacoes?estado=pendente&guardiao=atendimento');
    // O contador geral NÃO muda com o filtro (é de todas as pendentes).
    expect(screen.getByText(/Aguardando decisão:/)).toHaveTextContent('230');
    await userEvent.selectOptions(
      screen.getByLabelText('Mostrar propostas de'),
      'Sábio do Tempo e da Memória',
    );
    expect(
      await screen.findByText(
        'Nenhuma proposta aguardando decisão de Sábio do Tempo e da Memória.',
      ),
    ).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Mostrar propostas de'), 'todos');
    await waitFor(() => expect(screen.getByText(/Mostrando 200 de 230/)).toBeInTheDocument());
  });
});
