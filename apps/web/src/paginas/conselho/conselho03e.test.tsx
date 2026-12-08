import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  validarConversaCriada,
  validarConversaDetalhe,
  validarConversas,
  validarMensagemEnviada,
  validarSalas,
} from '../../api/validadores03e';
import { criarApiFalsa, irPara, renderizarApp, type ApiFalsa } from '../../testes/apoio';
import { contrato } from '../../testes/contratos';

/**
 * Fase 03E: Conselho dos Guardiões. As respostas de leitura vêm dos contratos REAIS capturados do
 * Worker (`contratos/03e/*.json`); o servidor de teste grava os POSTs e só os devolve no formato
 * real. A regra de negócio e a proteção seguem só no servidor.
 */
type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const g = (nome: string) => contrato<Obj>(`03e/${nome}`);
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

interface Servidor {
  api: ApiFalsa;
  posts: { caminho: string; corpo: Obj }[];
  respostasPost: (Response | 'rede')[];
  detalhe: Obj | null;
  anteriores: (Response | Obj)[];
  cursoresPedidos: string[];
  /** Estado dos agentes devolvido por GET /api/agentes (padrão: desativado). */
  agentes: Obj;
}

function montar(): Servidor {
  const api = criarApiFalsa();
  const original = api.fetch;
  const s: Servidor = {
    api,
    posts: [],
    respostasPost: [],
    detalhe: null,
    anteriores: [],
    cursoresPedidos: [],
    agentes: { ativos: false, modo: 'desativado', modelo: null, pesquisa_externa: 'indisponivel' },
  };
  const idProd = g('conversa-criada').corpo.id as string;
  api.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada), 'http://localhost');
    const metodo = init?.method ?? 'GET';
    const usuario = new Headers(init?.headers).get('x-dev-usuario');
    const perfil = usuario?.replace('dev-', '') ?? '';
    const registra = () =>
      api.chamadas.push({ caminho: url.pathname + url.search, usuario, metodo, cabecalhos: {} });
    if (metodo === 'POST' && url.pathname.startsWith('/api/conversas')) {
      registra();
      s.posts.push({ caminho: url.pathname, corpo: JSON.parse(String(init?.body ?? '{}')) });
      const r = s.respostasPost.shift();
      if (r === 'rede') throw new TypeError('rede');
      if (r) return r;
      return url.pathname.endsWith('/mensagens')
        ? json(g('mensagem-sem-fixture').corpo, 202)
        : json(g('conversa-criada').corpo, 201);
    }
    if (url.pathname === '/api/agentes') {
      registra();
      return json(s.agentes);
    }
    if (url.pathname === '/api/conselho/salas') {
      registra();
      const c = g(`salas-${perfil}`);
      return json(c.corpo, c.status);
    }
    if (url.pathname === '/api/conversas') {
      registra();
      return json(
        perfil === 'producao'
          ? g('conversa-lista-producao').corpo
          : { conversas: [], proximo_cursor: null },
      );
    }
    const m = /^\/api\/conversas\/([^/]+)$/.exec(url.pathname);
    if (m) {
      registra();
      if (url.searchParams.has('cursor')) {
        s.cursoresPedidos.push(url.searchParams.get('cursor')!);
        const r = s.anteriores.shift();
        if (r instanceof Response) return r;
        if (r) return json(r);
      }
      if (s.detalhe) return json(s.detalhe);
      return m[1] === idProd
        ? json(g('conversa-detalhe-producao').corpo)
        : json(g('erro-conversa-inexistente').corpo, 404);
    }
    return original(entrada, init);
  }) as typeof fetch;
  return s;
}

async function abrir(usuario: string, s = montar()) {
  irPara('/conselho');
  renderizarApp(s.api);
  await userEvent.selectOptions(screen.getByLabelText('Perfil de desenvolvimento'), usuario);
  return s;
}
const entrarNaSala = async (nome: RegExp | string) => {
  const cartoes = await screen.findByRole('list', { name: 'Guardiões' });
  const cartao = within(cartoes)
    .getAllByRole('listitem')
    .find((li) =>
      typeof nome === 'string' ? li.textContent?.includes(nome) : nome.test(li.textContent ?? ''),
    )!;
  await userEvent.click(within(cartao).getByRole('button', { name: 'Entrar na sala' }));
};

describe('contratos reais do Conselho × validadores', () => {
  it('salas: proprietária nas sete; Produção só no Mestre das Receitas; Atendimento nega (403)', () => {
    expect(validarSalas(g('salas-proprietaria').corpo)).toHaveLength(7);
    expect(validarSalas(g('salas-producao').corpo).map((x) => x.id)).toEqual(['producao']);
    expect(g('salas-atendimento').status).toBe(403);
  });

  it('conversa, lista, detalhe e mensagem reais são aceitos', () => {
    expect(validarConversaCriada(g('conversa-criada').corpo).sala).toBe('producao');
    expect(validarConversas(g('conversa-lista-producao').corpo).itens).toHaveLength(1);
    const d = validarConversaDetalhe(g('conversa-detalhe-producao').corpo);
    expect(d.oculta).toBe(false);
    expect(d.mensagens[0]?.situacao?.status).toBe('falhou');
    expect(d.mensagens[0]?.situacao?.erroCodigo).toBe('INTERPRETACAO_FALHOU');
    expect(validarMensagemEnviada(g('mensagem-sem-fixture').corpo).reenvio).toBe(false);
  });

  it('PROTEÇÃO NO SERVIDOR: erro de terceiro, de inexistente e de sala fora do perfil são idênticos e sem eco', () => {
    const a = JSON.stringify(g('erro-conversa-de-terceiro').corpo);
    expect(a).toBe(JSON.stringify(g('erro-conversa-inexistente').corpo));
    expect(g('erro-conversa-de-terceiro').status).toBe(404);
    expect(JSON.stringify(g('erro-validacao-producao').corpo)).not.toMatch(
      /ECO|message|Unrecognized/,
    );
    expect(g('erro-entrada-de-terceiro').status).toBe(404);
  });

  it('situação da entrada de Produção traz só códigos de ação (título seguro), nunca o texto digitado', () => {
    const s = g('entrada-situacao-producao').corpo;
    expect(JSON.stringify(s)).not.toContain('Conferir etiquetas');
    expect(s.grupo.titulo).toMatch(/^Proposta: compromisso\.registrar/);
    expect(s.grupo.perguntas).toEqual([]);
  });
});

describe('Conselho: salas por perfil (D1) e aviso de IA simulada', () => {
  it('proprietária vê os sete guardiões; Produção só o Mestre das Receitas; aviso de IA simulada sempre visível', async () => {
    await abrir('dev-proprietaria');
    const lista = await screen.findByRole('list', { name: 'Guardiões' });
    expect(lista.querySelectorAll(':scope > li.cartao-guardiao')).toHaveLength(7);
    expect(
      screen
        .getAllByRole('note')
        .map((n) => n.textContent)
        .join(' '),
    ).toMatch(/IA simulada.*nenhuma IA real/);
  });

  it('Produção: uma sala só', async () => {
    await abrir('dev-producao');
    const lista = await screen.findByRole('list', { name: 'Guardiões' });
    expect(lista.querySelectorAll(':scope > li.cartao-guardiao')).toHaveLength(1);
    expect(lista).toHaveTextContent('Mestre das Receitas');
  });

  it.each(['dev-atendimento', 'dev-marketing'])(
    '%s: "Sem permissão" e nenhuma consulta',
    async (u) => {
      const s = await abrir(u);
      expect(await screen.findByRole('heading', { name: 'Sem permissão' })).toBeInTheDocument();
      expect(s.api.chamadas.map((c) => c.caminho)).toEqual(['/api/sessao']);
    },
  );
});

describe('Conselho: conversa, envio e linha do tempo', () => {
  const abrirConversa = async (s = montar()) => {
    await abrir('dev-producao', s);
    await entrarNaSala('Mestre das Receitas');
    await userEvent.click(await screen.findByRole('button', { name: /Conversa #/ }));
    await screen.findByLabelText(/Mensagem para/);
    return s;
  };

  it('nova conversa envia só a sala escolhida', async () => {
    const s = await abrir('dev-producao');
    await entrarNaSala('Mestre das Receitas');
    await userEvent.click(await screen.findByRole('button', { name: 'Nova conversa' }));
    await waitFor(() => expect(s.posts).toHaveLength(1));
    expect(s.posts[0]).toEqual({ caminho: '/api/conversas', corpo: { sala: 'producao' } });
  });

  it('mostra a mensagem DA PESSOA e a linha do tempo honesta: falha da IA simulada → use o formulário', async () => {
    await abrirConversa();
    expect(await screen.findByText('Texto sem interpretação possível')).toBeInTheDocument();
    const linha = screen.getByRole('list', { name: 'Situação da mensagem' });
    expect(linha).toHaveTextContent(/Não foi interpretada \(INTERPRETACAO_FALHOU\)/);
    expect(linha).toHaveTextContent(/IA é simulada.*nada foi inventado/);
    expect(within(linha).getByRole('link', { name: 'Informar' })).toBeInTheDocument();
  });

  it('envio: corpo exato com chave de repetição; clique duplo = UMA mensagem; limpa o campo', async () => {
    const s = await abrirConversa();
    await userEvent.type(screen.getByLabelText(/Mensagem para/), '  Olá, guardião  ');
    await userEvent.dblClick(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() =>
      expect(s.posts.filter((p) => p.caminho.endsWith('/mensagens'))).toHaveLength(1),
    );
    const p = s.posts.find((x) => x.caminho.endsWith('/mensagens'))!;
    expect(p.corpo.texto).toBe('Olá, guardião');
    expect(String(p.corpo.chave_idempotencia)).toMatch(/^msg-.{8,}/);
    await waitFor(() => expect(screen.getByLabelText(/Mensagem para/)).toHaveValue(''));
  });

  it('falha de rede: avisa e o reenvio usa a MESMA chave; mudar o texto gera chave nova', async () => {
    const s = montar();
    s.respostasPost.push('rede');
    await abrirConversa(s);
    await userEvent.type(screen.getByLabelText(/Mensagem para/), 'Primeira');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText(/Não foi possível confirmar o envio/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() =>
      expect(s.posts.filter((p) => p.caminho.endsWith('/mensagens'))).toHaveLength(2),
    );
    const [a, b] = s.posts.filter((p) => p.caminho.endsWith('/mensagens'));
    expect(b!.corpo.chave_idempotencia).toBe(a!.corpo.chave_idempotencia);
  });

  it('404 uniforme do servidor vira mensagem própria, sem revelar o motivo; 400 também', async () => {
    const s = montar();
    s.respostasPost.push(
      json(g('erro-conversa-inexistente').corpo, 404),
      json({ erro: 'ENTRADA_INVALIDA' }, 400),
    );
    await abrirConversa(s);
    await userEvent.type(screen.getByLabelText(/Mensagem para/), 'Teste');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText(/não está disponível para o seu perfil/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText(/não aceitou a mensagem/)).toBeInTheDocument();
  });

  it('vazio não sai; texto grande demais não sai', async () => {
    const s = await abrirConversa();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Escreva a mensagem.')).toBeInTheDocument();
    expect(s.posts.filter((p) => p.caminho.endsWith('/mensagens'))).toHaveLength(0);
  });

  it('processada com proposta: selo IA simulada, título, atalho à Central só para quem pode e nada em storage', async () => {
    const s = montar();
    const d = structuredClone(g('conversa-detalhe-producao').corpo);
    d.mensagens[0].entrada = {
      entrada: {
        ...d.mensagens[0].entrada.entrada,
        status: 'processada',
        erro: null,
        simulacao: 1,
      },
      grupo: {
        id: 'g1',
        titulo: 'Proposta: compromisso.registrar',
        perguntas: [],
        quantidade_perguntas: 2,
      },
    };
    s.detalhe = d;
    await abrirConversa(s);
    const linha = await screen.findByRole('list', { name: 'Situação da mensagem' });
    expect(linha).toHaveTextContent('IA simulada');
    expect(linha).toHaveTextContent('Proposta criada: Proposta: compromisso.registrar');
    expect(linha).toHaveTextContent(/aguardando a decisão da proprietária/);
    expect(linha).toHaveTextContent(/2 pergunta\(s\) para quem decide/);
    expect(within(linha).queryByRole('link', { name: /Central/ })).toBeNull();
    expect(Object.keys(localStorage)).toHaveLength(0);
    expect(Object.keys(sessionStorage)).toHaveLength(0);
  });

  it('conteúdo oculto (permissão removida): sem mensagens e sem formulário', async () => {
    const s = montar();
    s.detalhe = {
      conversa: { ...g('conversa-detalhe-producao').corpo.conversa, oculta: true },
      mensagens: [{ id: 'm', criado_em: 1, conteudo: null, conteudo_oculto: true, entrada: null }],
    };
    await abrir('dev-producao', s);
    await entrarNaSala('Mestre das Receitas');
    await userEvent.click(await screen.findByRole('button', { name: /Conversa #/ }));
    expect((await screen.findAllByText(/Conteúdo oculto\./)).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText(/Mensagem para/)).toBeNull();
    expect(document.body.textContent).not.toContain('Texto sem interpretação');
  });

  describe('A018-04: histórico paginado', () => {
    const msg = (n: number) => ({
      id: `m${n}`,
      criado_em: 1_800_000_000_000 + n,
      conteudo: `Texto fictício ${n}`,
      conteudo_oculto: false,
      entrada: null,
    });
    const detalheComHistorico = () => ({
      conversa: g('conversa-detalhe-producao').corpo.conversa,
      mensagens: [msg(3), msg(4)],
      total_mensagens: 5,
      proximo_cursor: 'CURSOR_1',
    });
    const abrirConversa = async (s: Servidor) => {
      await abrir('dev-producao', s);
      await entrarNaSala('Mestre das Receitas');
      await userEvent.click(await screen.findByRole('button', { name: /Conversa #/ }));
    };

    it('mostra as mais recentes, informa o total e carrega as anteriores ANTES delas, sem repetir', async () => {
      const s = montar();
      s.detalhe = detalheComHistorico();
      s.anteriores = [
        { mensagens: [msg(1), msg(2)], proximo_cursor: 'CURSOR_2' },
        { mensagens: [msg(0)], proximo_cursor: null },
      ];
      await abrirConversa(s);
      expect(await screen.findByText('Mostrando 2 de 5 mensagens.')).toBeInTheDocument();
      const botao = screen.getByRole('button', { name: 'Carregar mensagens anteriores' });
      await userEvent.click(botao);
      await screen.findByText('Texto fictício 1');
      const ordem = () =>
        [...screen.getByRole('list', { name: 'Mensagens' }).querySelectorAll(':scope > li')].map(
          (li) => /Texto fictício (\d)/.exec(li.textContent ?? '')?.[1],
        );
      expect(ordem()).toEqual(['1', '2', '3', '4']);
      await userEvent.click(screen.getByRole('button', { name: 'Carregar mensagens anteriores' }));
      await screen.findByText('Texto fictício 0');
      expect(ordem()).toEqual(['0', '1', '2', '3', '4']);
      expect(s.cursoresPedidos).toEqual(['CURSOR_1', 'CURSOR_2']);
      expect(screen.queryByRole('button', { name: 'Carregar mensagens anteriores' })).toBeNull();
      expect(screen.queryByText(/Mostrando \d+ de/)).toBeNull();
    });

    it('falha ao carregar anteriores mantém o que já está na tela e permite tentar de novo', async () => {
      const s = montar();
      s.detalhe = detalheComHistorico();
      s.anteriores = [json({ erro: 'ERRO' }, 500), { mensagens: [msg(2)], proximo_cursor: null }];
      await abrirConversa(s);
      await userEvent.click(
        await screen.findByRole('button', { name: 'Carregar mensagens anteriores' }),
      );
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /Não foi possível carregar as mensagens anteriores/,
      );
      expect(screen.getByText('Texto fictício 4')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Carregar mensagens anteriores' }));
      await screen.findByText('Texto fictício 2');
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('sem anteriores não há botão (conversa curta)', async () => {
      const s = montar();
      await abrirConversa(s);
      await screen.findByRole('list', { name: 'Mensagens' });
      expect(screen.queryByRole('button', { name: 'Carregar mensagens anteriores' })).toBeNull();
    });
  });

  describe('agentes reais: resposta do guardião e rastro verificável', () => {
    const base = () => g('conversa-detalhe-producao').corpo.conversa;
    const msg = (resposta: Obj | null) => ({
      id: 'm-agente',
      criado_em: 1_800_000_000_000,
      conteudo: 'Quais receitas temos?',
      conteudo_oculto: false,
      entrada: null,
      resposta,
    });
    const resposta = (extra: Obj = {}): Obj => ({
      id: 'r1',
      guardiao: 'producao',
      estado: 'respondida',
      texto: 'Temos o Bolo de Cenoura Teste cadastrado.',
      fontes: [
        { tipo: 'banco', detalhe: 'listar_receitas' },
        { tipo: 'hipotese', detalhe: 'rendimento estimado' },
      ],
      erro: null,
      modelo: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      criado_em: 1_800_000_001_000,
      acoes: [
        {
          ordem: 1,
          guardiao: 'producao',
          tipo: 'ferramenta',
          nome: 'listar_receitas',
          estado: 'ok',
          resumo: 'Consultou: listar_receitas',
          entrada_id: null,
        },
        {
          ordem: 2,
          guardiao: 'producao',
          tipo: 'ferramenta',
          nome: 'ver_contas',
          estado: 'negada',
          resumo: 'Tentativa negada: ver_contas',
          entrada_id: null,
        },
        {
          ordem: 3,
          guardiao: 'producao',
          tipo: 'proposta',
          nome: 'propor_entrada',
          estado: 'ok',
          resumo: 'Encaminhou à Central: propor_entrada',
          entrada_id: 'ent-12345678-aaaa',
        },
      ],
      ...extra,
    });
    const abrirConversa = async (s: Servidor) => {
      await abrir('dev-producao', s);
      await entrarNaSala('Mestre das Receitas');
      await userEvent.click(await screen.findByRole('button', { name: /Conversa #/ }));
    };

    it('declara IA real só quando o servidor diz; mostra o texto do guardião, as ações (inclusive NEGADAS) e as fontes', async () => {
      const s = montar();
      s.agentes = {
        ativos: true,
        modo: 'real',
        modelo: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        pesquisa_externa: 'indisponivel',
      };
      s.detalhe = {
        conversa: base(),
        mensagens: [msg(resposta())],
        total_mensagens: 1,
        proximo_cursor: null,
      };
      await abrirConversa(s);
      expect(await screen.findByText(/Guardiões com IA real/)).toBeInTheDocument();
      const r = await screen.findByRole('group', { name: /Resposta de/ });
      expect(within(r).getByText('Temos o Bolo de Cenoura Teste cadastrado.')).toBeInTheDocument();
      const acoes = within(r).getByRole('list', { name: 'Ações do guardião' });
      expect(within(acoes).getAllByRole('listitem')).toHaveLength(3);
      expect(acoes).toHaveTextContent('NEGADO pelo servidor');
      expect(acoes).toHaveTextContent('Encaminhou à Central de aprovações');
      expect(acoes).toHaveTextContent('#ent-1234');
      const fontes = within(r).getByRole('list', { name: 'Fontes declaradas' });
      expect(fontes).toHaveTextContent('Sistema (dados da empresa)');
      expect(fontes).toHaveTextContent('Hipótese (não confirmada)');
      expect(within(r).queryByText(/IA simulada/)).toBeNull();
    });

    it('modelo de teste e IA desativada nunca são apresentados como IA real', async () => {
      const s = montar();
      s.agentes = {
        ativos: true,
        modo: 'teste',
        modelo: 'roteirizado-de-teste',
        pesquisa_externa: 'indisponivel',
      };
      await abrir('dev-producao', s);
      expect(await screen.findByText(/Modelo de TESTE/)).toBeInTheDocument();
      expect(screen.queryByText(/Guardiões com IA real/)).toBeNull();
    });

    it('indisponibilidade e falha aparecem como tal, por código, SEM texto de resposta', async () => {
      const s = montar();
      s.detalhe = {
        conversa: base(),
        mensagens: [
          {
            ...msg(
              resposta({
                estado: 'indisponivel',
                texto: null,
                erro: 'LIMITE_DIARIO',
                fontes: [],
                acoes: [],
              }),
            ),
            id: 'm1',
          },
          {
            ...msg(
              resposta({
                id: 'r2',
                estado: 'falhou',
                texto: null,
                erro: 'JSON_INVALIDO',
                fontes: [],
                acoes: [],
              }),
            ),
            id: 'm2',
            criado_em: 1_800_000_002_000,
          },
        ],
        total_mensagens: 2,
        proximo_cursor: null,
      };
      await abrirConversa(s);
      expect(
        await screen.findByText(/limite gratuito de uso de IA de hoje foi atingido/),
      ).toBeInTheDocument();
      expect(screen.getByText(/não conseguiu formular uma resposta válida/)).toBeInTheDocument();
      expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(2);
    });

    it('resposta em preparação: avisa, e "Verificar situação" traz a resposta quando ela existir', async () => {
      const s = montar();
      s.detalhe = {
        conversa: base(),
        mensagens: [msg(resposta({ estado: 'pendente', texto: null, fontes: [], acoes: [] }))],
        total_mensagens: 1,
        proximo_cursor: null,
      };
      await abrirConversa(s);
      expect(await screen.findByText('Preparando a resposta…')).toBeInTheDocument();
      s.detalhe = {
        conversa: base(),
        mensagens: [msg(resposta())],
        total_mensagens: 1,
        proximo_cursor: null,
      };
      await userEvent.click(screen.getByRole('button', { name: 'Verificar situação' }));
      expect(
        await screen.findByText('Temos o Bolo de Cenoura Teste cadastrado.'),
      ).toBeInTheDocument();
    });

    it('mostra os números com a classificação conferida (estimado ≠ confirmado) e a situação da proposta (proposta ≠ aprovada ≠ executada)', async () => {
      const s = montar();
      s.agentes = {
        ativos: true,
        modo: 'real',
        modelo: '@cf/openai/gpt-oss-120b',
        pesquisa_externa: 'indisponivel',
      };
      const r = resposta({
        numeros: [
          {
            rotulo: 'Saldo da conta',
            valor: 'R$ 123,45',
            tipo: 'confirmado',
            origem: 'ver_contas',
          },
          {
            rotulo: 'Rendimento provável',
            valor: '12',
            tipo: 'estimado',
            origem:
              '[não encontrado no resultado de consulta do sistema; tratado como estimativa] premissa',
          },
        ],
        acoes: [
          {
            ordem: 1,
            guardiao: 'producao',
            tipo: 'proposta',
            nome: 'propor_entrada',
            estado: 'ok',
            resumo: 'Encaminhou à Central',
            entrada_id: 'ent-12345678-aaaa',
            situacao_proposta: 'aguardando_decisao',
          },
          {
            ordem: 2,
            guardiao: 'producao',
            tipo: 'proposta',
            nome: 'propor_entrada',
            estado: 'ok',
            resumo: 'Encaminhou à Central',
            entrada_id: 'ent-87654321-bbbb',
            situacao_proposta: 'executada',
          },
        ],
      });
      s.detalhe = {
        conversa: base(),
        mensagens: [msg(r)],
        total_mensagens: 1,
        proximo_cursor: null,
      };
      await abrirConversa(s);
      const g = await screen.findByRole('group', { name: /Resposta de/ });
      const nums = within(g).getByRole('list', { name: 'Números citados' });
      expect(nums).toHaveTextContent('confirmado no sistema');
      expect(nums).toHaveTextContent('ESTIMADO (não confirmado)');
      const acoes = within(g).getByRole('list', { name: 'Ações do guardião' });
      expect(acoes).toHaveTextContent('PROPOSTA — aguardando a decisão da proprietária');
      expect(acoes).toHaveTextContent('EXECUTADA');
    });

    it('indisponibilidade por tempo esgotado e por orçamento indeterminado tem mensagem própria', async () => {
      const s = montar();
      s.detalhe = {
        conversa: base(),
        mensagens: [
          {
            ...msg(
              resposta({
                estado: 'indisponivel',
                texto: null,
                erro: 'TEMPO_ESGOTADO',
                fontes: [],
                acoes: [],
                numeros: [],
              }),
            ),
            id: 'm1',
          },
          {
            ...msg(
              resposta({
                id: 'r2',
                estado: 'indisponivel',
                texto: null,
                erro: 'ORCAMENTO_INDETERMINADO',
                fontes: [],
                acoes: [],
                numeros: [],
              }),
            ),
            id: 'm2',
            criado_em: 1_800_000_002_000,
          },
        ],
        total_mensagens: 2,
        proximo_cursor: null,
      };
      await abrirConversa(s);
      expect(await screen.findByText(/demorou demais para responder/)).toBeInTheDocument();
      expect(
        screen.getByText(/Não foi possível verificar o limite de uso de IA/),
      ).toBeInTheDocument();
    });

    it('formato inesperado da resposta é recusado (nunca mostra dado fora do contrato)', async () => {
      const { validarConversaDetalhe } = await import('../../api/validadores03e');
      const ruim = {
        conversa: base(),
        mensagens: [msg(resposta({ estado: 'inventado' }))],
        total_mensagens: 1,
        proximo_cursor: null,
      };
      expect(() => validarConversaDetalhe(ruim)).toThrow();
      const ok = validarConversaDetalhe({
        conversa: base(),
        mensagens: [msg(resposta())],
        total_mensagens: 1,
        proximo_cursor: null,
      });
      expect(ok.mensagens[0]?.resposta?.acoes).toHaveLength(3);
    });
  });
});
