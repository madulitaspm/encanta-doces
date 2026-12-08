import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, type ApiFalsa } from '../../testes/apoio';
import { criarApi03c } from '../../testes/api03c';
import { contrato } from '../../testes/contratos';

/**
 * Fase 03D: Informar (formulários por tipo, acompanhamento) e correção de proposta. O servidor
 * destes testes grava os POSTs e devolve respostas no formato REAL (contratos capturados); a regra
 * de negócio continua só no servidor.
 */
const portao = vi.hoisted(() => ({ aberto: true }));
vi.mock('../../seguranca', async (original) => ({
  ...(await original<typeof import('../../seguranca')>()),
  exibicaoReduzidaPermitida: () => portao.aberto,
}));
beforeEach(() => {
  portao.aberto = true;
});

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

interface Post {
  caminho: string;
  corpo: Obj;
}
interface Servidor {
  api: ApiFalsa;
  posts: Post[];
  /** Respostas para os próximos POSTs (em ordem). Vazio → 202 padrão. */
  respostasPost: (Response | 'rede')[];
  /** Situação devolvida por GET /api/entradas/:id. */
  entrada: { corpo: Obj; status: number };
  entradaGets: string[];
  retido: { promessa: Promise<void> | null };
}

const PROPOSTA_ID = 'prop-compromisso-1';
const GRUPO_ID = 'grp-compromisso-1';
const proposta = (extra: Obj = {}): Obj => ({
  ...structuredClone((contrato<Obj>('grupo-a').corpo.propostas as Obj[])[0]),
  id: PROPOSTA_ID,
  grupo_id: GRUPO_ID,
  agente_id: 'planner',
  action_type: 'compromisso.registrar',
  objeto_tipo: 'compromisso',
  objeto_id: 'comp-1',
  individual: 0,
  nivel: 'aprovacao',
  estado_decisao: 'pendente',
  estado_execucao: 'nao_iniciada',
  versao: 3,
  bloqueios: [],
  faltantes: [],
  antes: null,
  depois: {
    id: 'comp-1',
    tipo: 'tarefa',
    descricao: 'Limpar câmara fria',
    prazo: '2027-02-10',
    responsavel: 'producao',
  },
  ...extra,
});

function montar(propostas: Obj[] = [proposta()]): Servidor {
  const api = criarApiFalsa();
  // `criarApi03c` delega ao `fetch` ORIGINAL da API falsa (cópia rasa: o fetch novo não o recursa).
  const a03 = criarApi03c({ ...api });
  const s: Servidor = {
    api,
    posts: [],
    respostasPost: [],
    entrada: {
      status: 200,
      corpo: {
        entrada: {
          id: 'ent-0001',
          tipo: 'estruturada',
          status: 'recebida',
          erro: null,
          simulacao: 0,
          recebida_em: 1_800_000_000_000,
        },
        grupo: null,
      },
    },
    entradaGets: [],
    retido: { promessa: null },
  };
  const grupoBase = structuredClone(contrato<Obj>('grupo-a').corpo.grupo);
  const grupo = { ...grupoBase, id: GRUPO_ID, titulo: 'Compromisso: Limpar câmara fria' };
  api.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada), 'http://localhost');
    const metodo = init?.method ?? 'GET';
    const cab = new Headers(init?.headers).get('x-dev-usuario');
    const registra = () =>
      api.chamadas.push({
        caminho: url.pathname + url.search,
        usuario: cab,
        metodo,
        cabecalhos: {},
      });
    if (metodo === 'POST') {
      registra();
      s.posts.push({ caminho: url.pathname, corpo: JSON.parse(String(init?.body ?? '{}')) });
      if (s.retido.promessa) await s.retido.promessa;
      const r = s.respostasPost.shift();
      if (r === 'rede') throw new TypeError('rede');
      if (r) return r;
      return json(
        { entrada_id: 'ent-0001', correlacao_id: 'cor-1', reenvio: false, possivel_reenvio_de: [] },
        202,
      );
    }
    if (/^\/api\/entradas\/[^/]+$/.test(url.pathname)) {
      registra();
      s.entradaGets.push(url.pathname);
      return json(s.entrada.corpo, s.entrada.status);
    }
    if (url.pathname === '/api/aprovacoes') {
      registra();
      return json({
        propostas: propostas.map((p) => ({ ...p, titulo: grupo.titulo })),
        total: propostas.length,
        limite: 200,
        proximo_cursor: null,
      });
    }
    let m = /^\/api\/aprovacoes\/grupos\/([^/]+)$/.exec(url.pathname);
    if (m) {
      registra();
      return json({ grupo, propostas, dependencias: [] });
    }
    m = /^\/api\/aprovacoes\/propostas\/([^/]+)$/.exec(url.pathname);
    if (m) {
      registra();
      const p = propostas.find((x) => x.id === m![1]);
      return p
        ? json({ proposta: p, efeitos: [], decisoes: [] })
        : json({ erro: 'NAO_ENCONTRADO' }, 404);
    }
    return a03.fetch(entrada, init);
  }) as typeof fetch;
  return s;
}

async function abrir(caminho: string, usuario: string, s = montar()) {
  irPara(caminho);
  renderizarApp(s.api);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
  return s;
}
const escolher = async (nome: string) => {
  await screen.findByRole('heading', { name: 'Informar' });
  await userEvent.selectOptions(screen.getByLabelText('O que você quer informar?'), nome);
};
const opcoesDoTipo = () =>
  within(screen.getByLabelText('O que você quer informar?'))
    .getAllByRole('option')
    .map((o) => o.textContent)
    .filter((t) => t !== 'Selecione…');

describe('Informar: quem vê o quê (Política A)', () => {
  it('proprietária vê todos os formulários; Produção só os das suas permissões; sem conta financeira', async () => {
    await abrir('/informar', 'dev-proprietaria');
    await screen.findByRole('heading', { name: 'Informar' });
    expect(opcoesDoTipo()).toEqual([
      'Novo compromisso ou prazo',
      'Nova rotina (tarefa ou lembrete recorrente)',
      'Registrar ocorrência, pausar ou encerrar uma rotina',
      'Concluir compromisso',
      'Cancelar compromisso',
      'Perda, descarte ou ajuste de lote',
      'Novo fornecedor',
      'Nova conta da empresa',
      'Nova receita (e produto do cardápio)',
      'Compra de insumos',
      'Produção realizada',
      'Novo pedido de cliente',
      'Entrega ou retirada de pedido',
      'Recebimento (dinheiro que entrou)',
      'Planejar ou alterar publicação ou campanha',
      'Definir ou alterar meta',
      'Registrar progresso de meta personalizada',
      'Registrar métricas de um conteúdo ou campanha',
      'Cadastrar ou alterar material da biblioteca',
      'Vincular ou desvincular material de um conteúdo',
      'Vincular pedido a um cliente cadastrado',
      'Registrar a origem de um pedido (campanha)',
      'Configurar um canal de atendimento',
      'Definir ou desativar limite de sugestão automática',
      'Configurar a empresa',
      'Abrir inventário (contagem física)',
      'Registrar contagem do inventário',
      'Encerrar inventário e propor ajustes',
      'Criar, alterar ou desativar resposta rápida',
      'Cadastrar ou alterar cliente',
      'Registrar atendimento',
      'Planejar produção',
      'Inventário inicial de estoque',
      'Saldo inicial de uma conta',
      'Conta a pagar ou a receber',
      'Transferência entre contas',
      'Conciliar movimento com parcela',
      'Propor novo preço de venda',
      'Cadastrar conta de rede social (simulada)',
      'Agendar publicação de conteúdo aprovado',
      'Cancelar publicação agendada',
      'Resolver publicação de resultado incerto',
      'Receita composta (usar massa, recheio, cobertura…)',
      'Parâmetros de custo e lucro',
    ]);
  });

  it('Produção: vê receita, compra e produção; NÃO vê pedido, entrega nem recebimento (o servidor também recusa)', async () => {
    await abrir('/informar', 'dev-producao');
    await screen.findByRole('heading', { name: 'Informar' });
    const t = opcoesDoTipo();
    for (const ok of [
      'Nova receita (e produto do cardápio)',
      'Compra de insumos',
      'Produção realizada',
    ])
      expect(t).toContain(ok);
    for (const no of [
      'Novo pedido de cliente',
      'Entrega ou retirada de pedido',
      'Recebimento (dinheiro que entrou)',
    ])
      expect(t).not.toContain(no);
  });

  it('Produção: sem conta financeira (permissão financeiro:ler ausente)', async () => {
    await abrir('/informar', 'dev-producao');
    await screen.findByRole('heading', { name: 'Informar' });
    expect(opcoesDoTipo()).not.toContain('Nova conta da empresa');
    expect(opcoesDoTipo()).toContain('Perda, descarte ou ajuste de lote');
  });

  it('o menu lista Informar para Produção (que pode criar entradas)', async () => {
    await abrir('/', 'dev-producao');
    expect(await screen.findAllByRole('link', { name: 'Informar' })).not.toHaveLength(0);
  });

  it('lista os tipos que continuam sem formulário, com o motivo (nada é simulado)', async () => {
    await abrir('/informar', 'dev-proprietaria');
    expect(await screen.findByText(/O que ainda não há formulário/)).toBeInTheDocument();
    expect(screen.getByText(/Depende de IA real, que segue bloqueada/)).toBeInTheDocument();
    expect(screen.getByText(/Anexos \(D7\) negados a todos/)).toBeInTheDocument();
  });
});

describe('Informar: respostas rápidas versionadas (D06)', () => {
  const tituloFormulario = 'Criar, alterar ou desativar resposta rápida';

  it('exige título e texto só para criar, sem buscar modelos antes de abrir o formulário', async () => {
    const s = await abrir('/informar', 'dev-proprietaria');
    await screen.findByRole('heading', { name: 'Informar' });
    expect(s.api.contar('/api/respostas-rapidas')).toBe(0);
    await escolher(tituloFormulario);
    await screen.findByLabelText(/Modelo existente/);
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    expect(screen.getAllByText('Preencha este campo.')).toHaveLength(2);
    expect(s.posts).toHaveLength(0);
    await userEvent.type(screen.getByLabelText('Título do modelo'), 'Confirmação fictícia');
    await userEvent.type(screen.getByLabelText('Texto da mensagem'), 'Seu pedido está pronto.');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    await screen.findByText(/Entrada recebida/);
    expect(s.posts).toHaveLength(1);
    expect(s.posts[0]).toMatchObject({
      caminho: '/api/entradas',
      corpo: {
        conteudo: {
          tipo: 'resposta_rapida',
          titulo: 'Confirmação fictícia',
          texto: 'Seu pedido está pronto.',
        },
      },
    });
    expect(s.posts[0]?.corpo.conteudo).not.toHaveProperty('resposta_id');
  });

  it.each([
    { acao: 'desativa', id: 'resposta-1', versao: 7, situacao: 'inativa', ativa: false },
    { acao: 'reativa', id: 'resposta-2', versao: 3, situacao: 'ativa', ativa: true },
  ])(
    '$acao por id e versão, sem alterar texto ou título e sem aprovação automática',
    async ({ id, versao, situacao, ativa }) => {
      const fixture = montar();
      fixture.api.definir('/api/respostas-rapidas', {
        respostas: [
          {
            id: 'resposta-1',
            titulo: 'Saudação fictícia',
            texto: 'Olá!',
            canal: 'whatsapp',
            ativa: 1,
            versao: 7,
          },
          {
            id: 'resposta-2',
            titulo: 'Aviso antigo',
            texto: 'A equipe retorna logo.',
            canal: null,
            ativa: 0,
            versao: 3,
          },
        ],
      });
      const s = await abrir('/informar', 'dev-proprietaria', fixture);
      await escolher(tituloFormulario);
      const modelo = await screen.findByLabelText(/Modelo existente/);
      expect(
        within(modelo).getByRole('option', { name: 'Aviso antigo (desativada, v3)' }),
      ).toBeInTheDocument();
      await userEvent.selectOptions(modelo, `${id}@${versao}`);
      expect(screen.getByLabelText('Título do modelo (opcional)')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
      expect(screen.getByText('Informe ao menos uma alteração no modelo.')).toBeInTheDocument();
      expect(s.posts).toHaveLength(0);
      await userEvent.selectOptions(screen.getByLabelText(/Situação do modelo/), situacao);
      await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
      await screen.findByText(/Entrada recebida/);
      expect(s.posts.map((p) => [p.caminho, p.corpo.conteudo])).toEqual([
        [
          '/api/entradas',
          { tipo: 'resposta_rapida', resposta_id: id, versao_esperada: versao, ativa },
        ],
      ]);
    },
  );
});

describe('Informar: parâmetros de custo (Q7)', () => {
  it('envia só o que foi preenchido; o que fica em branco não vira zero', async () => {
    const s = await abrir('/informar', 'dev-proprietaria');
    await escolher('Parâmetros de custo e lucro');
    await userEvent.type(screen.getByLabelText(/Valor da sua hora de trabalho/), '18,00');
    await userEvent.type(screen.getByLabelText(/Alertar quando o custo de reposição subir/), '500');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    await screen.findByText(/Entrada recebida/);
    expect(s.posts[0]!.corpo.conteudo).toEqual({
      tipo: 'parametros',
      valor_hora_centavos: 1800,
      limite_alerta_pb: 500,
    });
  });
});

describe('Informar: envio de um compromisso', () => {
  const preencher = async () => {
    await escolher('Novo compromisso ou prazo');
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'tarefa');
    await userEvent.type(
      screen.getByLabelText('O que precisa ser feito'),
      '  Limpar a câmara fria  ',
    );
  };

  it('envia o conteúdo exato do servidor, com chave de repetição, e acompanha a entrada', async () => {
    const s = await abrir('/informar', 'dev-proprietaria');
    await preencher();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    expect(await screen.findByText(/Entrada recebida\. Ela vira uma proposta/)).toBeInTheDocument();
    expect(s.posts).toHaveLength(1);
    expect(s.posts[0]!.caminho).toBe('/api/entradas');
    expect(s.posts[0]!.corpo).toMatchObject({
      tipo: 'estruturada',
      conteudo: {
        tipo: 'compromisso',
        tipo_compromisso: 'tarefa',
        descricao: 'Limpar a câmara fria',
      },
    });
    expect(s.posts[0]!.corpo.conteudo).not.toHaveProperty('prazo'); // vazio nunca vira data inventada
    expect(String(s.posts[0]!.corpo.chave_idempotencia)).toMatch(/^web-.{8,}/);
    // Acompanhamento: a entrada aparece e foi consultada no servidor.
    expect(await screen.findByText(/Recebida, aguardando processamento/)).toBeInTheDocument();
    expect(s.entradaGets).toContain('/api/entradas/ent-0001');
  });

  it('campo obrigatório vazio: nenhuma requisição', async () => {
    const s = await abrir('/informar', 'dev-proprietaria');
    await escolher('Novo compromisso ou prazo');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    expect(await screen.findAllByText('Preencha este campo.')).toHaveLength(2);
    expect(s.posts).toHaveLength(0);
  });

  it('clique duplo envia UMA entrada só', async () => {
    const s = montar();
    let liberar!: () => void;
    s.retido.promessa = new Promise<void>((r) => (liberar = r));
    await abrir('/informar', 'dev-proprietaria', s);
    await preencher();
    const botao = screen.getByRole('button', { name: 'Enviar para a Central' });
    await userEvent.dblClick(botao);
    expect(s.posts).toHaveLength(1);
    liberar();
    await screen.findByText(/Entrada recebida/);
    expect(s.posts).toHaveLength(1);
  });

  it('falha de rede: avisa que pode ter sido registrado e o reenvio usa a MESMA chave', async () => {
    const s = montar();
    s.respostasPost.push('rede');
    await abrir('/informar', 'dev-proprietaria', s);
    await preencher();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    expect(await screen.findByText(/Não foi possível confirmar o envio/)).toBeInTheDocument();
    expect(screen.getByText(/não duplica/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    await screen.findByText(/Entrada recebida/);
    expect(s.posts).toHaveLength(2);
    expect(s.posts[1]!.corpo.chave_idempotencia).toBe(s.posts[0]!.corpo.chave_idempotencia);
  });

  it('mudar o conteúdo depois da falha gera um envio NOVO (outra chave)', async () => {
    const s = montar();
    s.respostasPost.push('rede');
    await abrir('/informar', 'dev-proprietaria', s);
    await preencher();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    await screen.findByText(/Não foi possível confirmar o envio/);
    await userEvent.type(screen.getByLabelText('O que precisa ser feito'), ' hoje');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    await screen.findByText(/Entrada recebida/);
    expect(s.posts[1]!.corpo.chave_idempotencia).not.toBe(s.posts[0]!.corpo.chave_idempotencia);
  });

  it('o servidor recusa o conteúdo: mostra QUAIS campos (por nome), nunca o texto do servidor', async () => {
    const s = montar();
    s.respostasPost.push(
      json(
        {
          erro: 'CONTEUDO_INVALIDO',
          problemas: [
            { path: ['descricao'], message: 'String must contain at least 3', code: 'x' },
          ],
        },
        400,
      ),
    );
    await abrir('/informar', 'dev-proprietaria', s);
    await preencher();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    expect(await screen.findByText(/O servidor não aceitou o conteúdo/)).toBeInTheDocument();
    expect(screen.getByText(/Confira: O que precisa ser feito/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('String must contain');
  });

  it('403 por tipo: mensagem própria; nada é guardado em localStorage', async () => {
    const s = montar();
    s.respostasPost.push(json({ erro: 'SEM_PERMISSAO_PARA_O_TIPO' }, 403));
    const antes = Object.keys(localStorage).length;
    await abrir('/informar', 'dev-producao', s);
    await preencher();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    expect(
      await screen.findByText(/Seu perfil não pode registrar este tipo de entrada/),
    ).toBeInTheDocument();
    expect(Object.keys(localStorage).length).toBe(antes);
    expect(Object.keys(sessionStorage).length).toBe(0);
  });

  it('Produção só vê os tipos de compromisso operacionais; a proprietária vê também obrigação e campanha', async () => {
    await abrir('/informar', 'dev-producao');
    await escolher('Novo compromisso ou prazo');
    const tipos = within(screen.getByLabelText('Tipo'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(tipos).toEqual(['Selecione…', 'Entrega', 'Pedido', 'Fornecedor', 'Tarefa']);
  });
});

describe('Informar: perda, descarte e ajuste de lote', () => {
  it('quantidade inválida não sai; válida vai como texto (o servidor interpreta), com lote real', async () => {
    const s = await abrir('/informar', 'dev-producao');
    await escolher('Perda, descarte ou ajuste de lote');
    await userEvent.selectOptions(screen.getByLabelText('O que aconteceu'), 'perda');
    const lote = await screen.findByLabelText('Lote');
    await waitFor(() => expect(within(lote).getAllByRole('option').length).toBeGreaterThan(1));
    await userEvent.selectOptions(lote, within(lote).getAllByRole('option')[1]!);
    await userEvent.type(screen.getByLabelText('Quantidade'), 'abc');
    await userEvent.selectOptions(screen.getByLabelText('Unidade'), 'kg');
    await userEvent.type(screen.getByLabelText('Evidência'), 'Contagem na câmara');
    await userEvent.type(screen.getByLabelText('Motivo'), 'Embalagem rompida');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    expect(await screen.findByText('Informe um número positivo (ex.: 2,5).')).toBeInTheDocument();
    expect(s.posts).toHaveLength(0);
    await userEvent.clear(screen.getByLabelText('Quantidade'));
    await userEvent.type(screen.getByLabelText('Quantidade'), '2,5');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para a Central' }));
    await screen.findByText(/Entrada recebida/);
    expect(s.posts[0]!.corpo.conteudo).toMatchObject({
      tipo: 'perda',
      quantidade: '2,5',
      unidade: 'kg',
      evidencia: 'Contagem na câmara',
      motivo: 'Embalagem rompida',
    });
    expect(String(s.posts[0]!.corpo.conteudo.lote_id).length).toBeGreaterThan(5);
  });
});

describe('Informar: acompanhamento', () => {
  it('processada com proposta: título, perguntas do sistema e atalho para a Central (quem pode ler)', async () => {
    const s = montar();
    s.entrada.corpo = {
      entrada: {
        id: 'ent-0001',
        tipo: 'estruturada',
        status: 'processada',
        erro: null,
        simulacao: 0,
        recebida_em: 1_800_000_000_000,
      },
      grupo: {
        id: 'g1',
        titulo: 'Compromisso: Limpar câmara fria',
        perguntas: ['Informe prazo (compromisso.registrar).'],
      },
    };
    await abrir('/informar', 'dev-proprietaria', s);
    await userEvent.type(
      await screen.findByLabelText('Acompanhar uma entrada pelo código'),
      'ent-0001',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Acompanhar' }));
    expect(await screen.findByText('Processada')).toBeInTheDocument();
    expect(screen.getByText('Compromisso: Limpar câmara fria')).toBeInTheDocument();
    expect(screen.getByText('Informe prazo (compromisso.registrar).')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Abrir a Central de aprovações/ })).toBeInTheDocument();
  });

  it('Produção não recebe atalho para a Central: aguarda a decisão da proprietária', async () => {
    const s = montar();
    s.entrada.corpo.entrada.status = 'processada';
    s.entrada.corpo.grupo = { id: 'g1', titulo: 'Fornecedor: X', perguntas: [] };
    await abrir('/informar', 'dev-producao', s);
    await userEvent.type(
      await screen.findByLabelText('Acompanhar uma entrada pelo código'),
      'ent-0001',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Acompanhar' }));
    expect(await screen.findByText(/aguardando a decisão da proprietária/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Central de aprovações/ })).toBeNull();
  });

  it('falhou: mostra só o CÓDIGO do erro, nunca o texto do servidor', async () => {
    const s = montar();
    s.entrada.corpo.entrada.status = 'falhou';
    s.entrada.corpo.entrada.erro =
      'INTERPRETACAO_INDISPONIVEL: IA desativada; texto livre do servidor';
    await abrir('/informar', 'dev-proprietaria', s);
    await userEvent.type(
      await screen.findByLabelText('Acompanhar uma entrada pelo código'),
      'ent-0001',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Acompanhar' }));
    expect(await screen.findByText(/Falhou \(INTERPRETACAO_INDISPONIVEL\)/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('texto livre do servidor');
  });

  it('entrada de outra pessoa ou inexistente: 404 vira mensagem própria; código inválido nem sai', async () => {
    const s = montar();
    s.entrada = { status: 404, corpo: { erro: 'NAO_ENCONTRADO' } };
    await abrir('/informar', 'dev-producao', s);
    const campo = await screen.findByLabelText('Acompanhar uma entrada pelo código');
    await userEvent.type(campo, 'x/../y');
    await userEvent.click(screen.getByRole('button', { name: 'Acompanhar' }));
    expect(await screen.findByText('Informe o código completo da entrada.')).toBeInTheDocument();
    expect(s.entradaGets).toHaveLength(0);
    await userEvent.clear(campo);
    await userEvent.type(campo, 'ent-9999');
    await userEvent.click(screen.getByRole('button', { name: 'Acompanhar' }));
    expect(
      await screen.findByText(/Não encontramos esta entrada \(ou ela não é sua\)/),
    ).toBeInTheDocument();
  });
});

describe('Informar: lista de compromissos e o portão N4/N6', () => {
  it('Produção fora de ambiente de dados fictícios: a lista de compromissos fica bloqueada e NÃO é consultada', async () => {
    portao.aberto = false;
    const s = await abrir('/informar', 'dev-producao');
    await escolher('Concluir compromisso');
    expect(await screen.findByText(/lista de compromissos fica bloqueada/)).toBeInTheDocument();
    expect(s.api.chamadas.filter((c) => c.caminho.startsWith('/api/compromissos'))).toHaveLength(0);
  });

  it('a proprietária sempre vê a lista (o texto livre é dela)', async () => {
    portao.aberto = false;
    const s = await abrir('/informar', 'dev-proprietaria');
    await escolher('Concluir compromisso');
    expect(await screen.findByLabelText('Compromisso')).toBeInTheDocument();
    expect(s.api.chamadas.some((c) => c.caminho.startsWith('/api/compromissos'))).toBe(true);
  });
});

describe('Correção de proposta (03D)', () => {
  const abrirProposta = async (s: Servidor, usuario = 'dev-proprietaria') => {
    await abrir(`/central/proposta/${PROPOSTA_ID}`, usuario, s);
    await screen.findByRole('heading', { name: 'Corrigir e recalcular' });
  };

  it('abre o formulário do tipo já preenchido com o que a proposta mostra e envia com as versões lidas', async () => {
    const s = montar();
    await abrirProposta(s);
    await userEvent.click(await screen.findByRole('button', { name: 'Corrigir e recalcular' }));
    expect(screen.getByLabelText('Tipo')).toHaveValue('tarefa');
    expect(screen.getByLabelText('O que precisa ser feito')).toHaveValue('Limpar câmara fria');
    expect(screen.getByLabelText(/Prazo/)).toHaveValue('2027-02-10');
    await userEvent.clear(screen.getByLabelText('O que precisa ser feito'));
    await userEvent.type(
      screen.getByLabelText('O que precisa ser feito'),
      'Limpar a câmara e o freezer',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Enviar correção' }));
    expect(await screen.findByText(/Correção enviada/)).toBeInTheDocument();
    expect(s.posts).toHaveLength(1);
    expect(s.posts[0]!.caminho).toBe(`/api/aprovacoes/grupos/${GRUPO_ID}/correcao`);
    expect(s.posts[0]!.corpo).toMatchObject({
      conteudo: {
        tipo: 'compromisso',
        tipo_compromisso: 'tarefa',
        descricao: 'Limpar a câmara e o freezer',
        prazo: '2027-02-10',
      },
      versoes: { [PROPOSTA_ID]: 3 },
    });
    expect(String(s.posts[0]!.corpo.chave_idempotencia)).toMatch(/^web-/);
    // Nada foi decidido nem executado pela correção: nenhuma chamada de decisão.
    expect(s.posts.some((p) => p.caminho.endsWith('/decisao'))).toBe(false);
  });

  it('proposta mudou no servidor (VERSAO_OBSOLETA): avisa, não registra e oferece atualizar', async () => {
    const s = montar();
    s.respostasPost.push(
      json({ erro: 'VERSAO_OBSOLETA', proposta: PROPOSTA_ID, versao_atual: 4 }, 409),
    );
    await abrirProposta(s);
    await userEvent.click(await screen.findByRole('button', { name: 'Corrigir e recalcular' }));
    await userEvent.type(screen.getByLabelText('O que precisa ser feito'), ' agora');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar correção' }));
    expect(await screen.findByText(/A proposta mudou ou já foi decidida/)).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: /Corrigir/ })).getByRole('button', {
        name: 'Atualizar',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Correção enviada/)).toBeNull();
  });

  it('tipo sem formulário (grupo com outra proposta aberta sem suporte): bloqueado, com a razão', async () => {
    const outra = proposta({
      id: 'prop-outra',
      action_type: 'preco.alterar',
      objeto_tipo: 'produto',
    });
    const s = montar([proposta(), outra]);
    await abrirProposta(s);
    expect(
      await screen.findByRole('button', { name: /Corrigir e recalcular \(indisponível\)/ }),
    ).toBeDisabled();
    expect(screen.getByText(/outras propostas abertas sem formulário/)).toBeInTheDocument();
  });

  it('proposta já decidida: não há o que corrigir', async () => {
    const s = montar([proposta({ estado_decisao: 'rejeitada' })]);
    await abrirProposta(s);
    expect(
      await screen.findByText(/não está mais aberta: não há o que corrigir/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Corrigir e recalcular' })).toBeNull();
  });
});
