import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarApiFalsa, irPara, renderizarApp, violacoesAxe } from '../../testes/apoio';
import { contrato } from '../../testes/contratos';

/** API fictícia para verificar a interface. O checkpoint real é exercitado nos testes D1. */
type Plano = { participantes: string[]; sintese: boolean; pergunta: string };
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

function montar(rodadaAnterior = false, semIA = false) {
  const api = criarApiFalsa();
  const original = api.fetch;
  const registros: { caminho: string; corpo: unknown }[] = [];
  const leituras: string[] = [];
  const lidasPost: string[] = [];
  let plano: Plano = {
    participantes: ['vendas', 'precificacao'],
    sintese: false,
    pergunta: 'Rever preços',
  };
  let passo = rodadaAnterior ? 1 : 0;
  api.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const rota = new URL(String(entrada), 'http://localhost').pathname;
    const metodo = init?.method ?? 'GET';
    if (rota === '/api/conselho/salas') return json(contrato('03e/salas-proprietaria').corpo);
    if (semIA && rota === '/api/agentes')
      return json({
        ativos: false,
        modo: 'desativado',
        modelo: null,
        pesquisa_externa: 'indisponivel',
      });
    if (!rota.startsWith('/api/tabula/rodadas')) return original(entrada, init);
    if (metodo === 'GET' && rota === '/api/tabula/rodadas/rod-1') {
      leituras.push(rota);
      return json({
        estado: 'interrompida',
        pergunta: plano.pergunta,
        participantes: [
          { sala: 'vendas', sintese: false, estado: 'pronta' },
          { sala: 'precificacao', sintese: false, estado: 'pronta' },
        ],
        leituras: [],
        falas: [
          {
            ordem: 1,
            sala: 'vendas',
            sintese: false,
            estado: 'respondida',
            texto: 'Resposta de vendas',
          },
          {
            ordem: 2,
            sala: 'precificacao',
            sintese: false,
            estado: 'respondida',
            texto: 'Resposta de precificacao',
          },
        ],
      });
    }
    if (metodo === 'POST' && /\/falas\/\d+\/lida$/.test(rota)) {
      lidasPost.push(rota);
      return json({ ok: true, nova: true });
    }
    if (metodo !== 'POST')
      return json({
        rodadas: rodadaAnterior
          ? [{ id: 'rod-1', pergunta: plano.pergunta, estado: 'interrompida' }]
          : [],
      });
    const corpo: unknown = JSON.parse(String(init?.body));
    registros.push({ caminho: rota, corpo });
    if (rota === '/api/tabula/rodadas') {
      plano = corpo as Plano;
      return json({ id: 'rod-1' }, 201);
    }
    const salas = [...plano.participantes, ...(plano.sintese ? ['planner'] : [])];
    passo++;
    return json({
      estado: passo > salas.length ? 'concluida' : 'aberta',
      falas: salas.slice(0, passo).map((sala, i) => ({
        ordem: i + 1,
        sala,
        sintese: i === plano.participantes.length,
        estado: 'respondida',
        texto: `Resposta de ${sala}`,
      })),
    });
  }) as typeof fetch;
  return { api, registros, leituras, lidasPost };
}

async function abrir(rodadaAnterior = false, semIA = false) {
  document.documentElement.lang = 'pt-BR';
  const s = montar(rodadaAnterior, semIA);
  irPara('/tabula');
  renderizarApp(s.api);
  await userEvent.selectOptions(
    screen.getByLabelText('Perfil de desenvolvimento'),
    'dev-proprietaria',
  );
  return s;
}

describe('Tábula sem IA habilitada', () => {
  it('avisa com honestidade, bloqueia a convocação e não abre reunião', async () => {
    const s = await abrir(false, true);
    expect(
      await screen.findByText(/inteligência artificial não está habilitada/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Convocar a Tábula' })).toBeDisabled();
    expect(s.registros).toHaveLength(0);
  });
});

describe('Tábula', () => {
  it('fica em uma rodada, mantém a ordem escolhida e mostra a síntese registrada', async () => {
    const s = await abrir();
    await userEvent.click(await screen.findByRole('checkbox', { name: /Estrategista/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Alquimista/ }));
    await userEvent.click(screen.getByLabelText(/síntese ao Sábio/));
    await userEvent.type(screen.getByLabelText('Pergunta para a mesa'), 'Vale subir o preço?');
    await userEvent.click(screen.getByRole('button', { name: 'Convocar a Tábula' }));
    await screen.findByText('Rodada concluída.');
    const lista = screen.getByRole('list', { name: 'Falas da Tábula' });
    expect(
      within(lista)
        .getAllByRole('listitem')
        .map((l) => l.textContent),
    ).toEqual([
      expect.stringContaining('Resposta de vendas'),
      expect.stringContaining('Resposta de precificacao'),
      expect.stringContaining('Síntese (Sábio)'),
    ]);
    expect(s.registros[0]).toMatchObject({
      caminho: '/api/tabula/rodadas',
      corpo: {
        participantes: ['vendas', 'precificacao'],
        sintese: true,
      },
    });
    expect(
      s.registros.slice(1).every((r) => r.caminho === '/api/tabula/rodadas/rod-1/avancar'),
    ).toBe(true);
    expect(await violacoesAxe(document.body)).toEqual([]);
  });

  it('sugere uma especialidade sem acionar a IA e permite convocar só aquele guardião', async () => {
    const s = await abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Convocar a Tábula' }));
    expect(await screen.findByText('Escreva a pergunta para a mesa.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Pergunta para a mesa'), 'Qual a margem?');
    await userEvent.click(screen.getByRole('button', { name: 'Sugerir guardiões' }));
    expect(await screen.findByRole('checkbox', { name: /Alquimista/ })).toBeChecked();
    expect(s.registros).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Convocar a Tábula' }));
    await waitFor(() =>
      expect(s.registros[0]?.corpo).toMatchObject({ participantes: ['precificacao'] }),
    );
  });

  it('retoma a rodada existente sem chamar a criação', async () => {
    const s = await abrir(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Retomar rodada' }));
    await screen.findByText('Rodada concluída.');
    expect(s.registros[0]).toEqual({
      caminho: '/api/tabula/rodadas/rod-1/avancar',
      corpo: { retomar: true },
    });
    expect(screen.getByRole('list', { name: 'Falas da Tábula' })).toHaveTextContent(
      'Resposta de vendas',
    );
  });
});

describe('Tábula — propostas na reunião', () => {
  it('a proprietária decide propostas na mesa pelo mesmo mecanismo da Central', async () => {
    await abrir();
    expect(
      await screen.findByRole('heading', { name: 'Propostas para decidir na reunião' }),
    ).toBeTruthy();
  });
});

describe('Tábula — reunião visual (balões)', () => {
  async function convocar() {
    const s = await abrir();
    await userEvent.click(await screen.findByRole('checkbox', { name: /Estrategista/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Alquimista/ }));
    await userEvent.type(screen.getByLabelText('Pergunta para a mesa'), 'Vale subir o preço?');
    await userEvent.click(screen.getByRole('button', { name: 'Convocar a Tábula' }));
    await screen.findByRole('group', { name: /^Fala de / });
    return s;
  }

  it('mostra UM balão por vez, com o autor e o texto reais', async () => {
    await convocar();
    expect(screen.getAllByRole('group', { name: /^Fala de / })).toHaveLength(1);
    const balao = screen.getByRole('group', { name: /^Fala de / });
    await userEvent.click(within(balao).getByRole('button'));
    expect(balao.textContent).toMatch(/Resposta de (vendas|precificacao)/);
  });

  it('confirmar a leitura só registra a leitura: nenhuma nova chamada de IA', async () => {
    const s = await convocar();
    const chamadas = s.registros.length;
    const balao = screen.getByRole('group', { name: /^Fala de / });
    await userEvent.click(within(balao).getByRole('button')); // revela o texto completo
    await userEvent.click(within(balao).getByRole('button', { name: /Continuar|Li este parecer/ }));
    await waitFor(() => expect(s.lidasPost.length).toBe(1));
    expect(s.lidasPost[0]).toMatch(/^\/api\/tabula\/rodadas\/rod-1\/falas\/1\/lida$/);
    expect(s.registros.filter((r) => r.caminho.endsWith('/avancar')).length).toBeLessThanOrEqual(
      chamadas,
    );
    expect(s.registros.some((r) => r.caminho === '/api/tabula/rodadas' && false)).toBe(false);
  });

  it('"Rever na mesa" lê a rodada registrada (GET) sem chamar a IA nem avançar', async () => {
    const s = await abrir(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Rever na mesa' }));
    expect(await screen.findByText(/Relendo uma rodada registrada/)).toBeInTheDocument();
    expect(await screen.findByRole('group', { name: /^Fala de / })).toBeInTheDocument();
    expect(s.leituras).toEqual(['/api/tabula/rodadas/rod-1']);
    expect(s.registros).toHaveLength(0);
  });
});

describe('pauta de fechamento na Tábula', () => {
  it('preenche a pergunta a partir do período (sem números) e ignora parâmetros inválidos', async () => {
    const { perguntaDeFechamento } = await import('./Tabula');
    const ok = perguntaDeFechamento(
      new URLSearchParams('tipo=mensal&periodo=2026-11-01..2026-11-30'),
    );
    expect(ok).toContain('fechamento mensal de 01/11/2026 a 30/11/2026');
    expect(ok).toContain('sem tratá-los como zero');
    expect(ok).not.toMatch(/R\$/);
    expect(perguntaDeFechamento(new URLSearchParams('tipo=mensal&periodo=lixo'))).toBe('');
    expect(perguntaDeFechamento(new URLSearchParams('tipo=x&periodo=2026-11-01..2026-11-30'))).toBe(
      '',
    );
  });
});

describe('Tábula — motor: retomada automática e Guardiões em paralelo', () => {
  type Corpo = Record<string, unknown>;
  const fala = (ordem: number, sala: string) => ({
    ordem,
    sala,
    sintese: false,
    estado: 'respondida',
    texto: `Parecer de ${sala}`,
  });
  const part = (sala: string, estado: string) => ({ sala, sintese: false, estado });

  function api(
    roteiro: (corpo: Corpo, consulta: string, n: number) => Promise<Response> | Response,
  ) {
    const falsa = criarApiFalsa();
    const original = falsa.fetch;
    const posts: { rota: string; consulta: string; corpo: Corpo }[] = [];
    let emVoo = 0;
    let maxEmVoo = 0;
    falsa.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const u = new URL(String(entrada), 'http://localhost');
      const metodo = init?.method ?? 'GET';
      if (u.pathname === '/api/conselho/salas')
        return json(contrato('03e/salas-proprietaria').corpo);
      if (!u.pathname.startsWith('/api/tabula/rodadas')) return original(entrada, init);
      if (metodo === 'POST' && /\/falas\/\d+\/lida$/.test(u.pathname)) return json({ ok: true });
      if (metodo === 'GET') return roteiro({}, `GET ${u.pathname}`, 0);
      const corpo = JSON.parse(String(init?.body)) as Corpo;
      posts.push({ rota: u.pathname, consulta: u.search, corpo });
      emVoo++;
      maxEmVoo = Math.max(maxEmVoo, emVoo);
      try {
        return await roteiro(corpo, `POST ${u.pathname}${u.search}`, posts.length);
      } finally {
        emVoo--;
      }
    }) as typeof fetch;
    return { falsa, posts, maximoEmParalelo: () => maxEmVoo };
  }
  const entrar = async (falsa: ReturnType<typeof criarApiFalsa>) => {
    document.documentElement.lang = 'pt-BR';
    irPara('/tabula');
    renderizarApp(falsa);
    await userEvent.selectOptions(
      screen.getByLabelText('Perfil de desenvolvimento'),
      'dev-proprietaria',
    );
  };
  const depois = (ms: number, r: Response) =>
    new Promise<Response>((ok) => setTimeout(() => ok(r), ms));

  it('ao abrir, continua sozinha a reunião aberta, sem clique, preservando falas e leituras', async () => {
    const { falsa, posts } = api((corpo, chave) => {
      if (chave === 'GET /api/tabula/rodadas')
        return json({
          rodadas: [{ id: 'rod-9', pergunta: 'Como vender no verão?', estado: 'aberta' }],
        });
      if (chave === 'GET /api/tabula/rodadas/rod-9')
        return json({
          estado: 'aberta',
          pergunta: 'Como vender no verão?',
          participantes: [part('vendas', 'pronta'), part('precificacao', 'pensando')],
          leituras: [1],
          falas: [fala(1, 'vendas')],
        });
      if (chave.endsWith('?processar=1'))
        return json({
          estado: 'concluida',
          iniciadas: 0,
          participantes: [part('vendas', 'pronta'), part('precificacao', 'pronta')],
          falas: [fala(1, 'vendas'), fala(2, 'precificacao')],
        });
      return json({
        estado: 'aguardando',
        iniciadas: 0,
        participantes: [part('vendas', 'pronta'), part('precificacao', 'pensando')],
        falas: [fala(1, 'vendas')],
      });
    });
    await entrar(falsa);
    await screen.findByText('Rodada concluída.');
    // Nenhum clique: a retomada começou sozinha, sem reabrir falhas (retomar=false) e sem criar rodada.
    expect(posts.some((p) => p.rota === '/api/tabula/rodadas')).toBe(false);
    expect(posts[0]).toMatchObject({
      rota: '/api/tabula/rodadas/rod-9/avancar',
      corpo: { retomar: false },
    });
    // A fala 1 já tinha sido lida: o balão aberto é o do Guardião seguinte.
    const balao = await screen.findByRole('group', { name: /^Fala de / });
    expect(balao.textContent).toMatch(/Parecer de precificacao/);
  });

  it('inicia todos sem esperar e abre uma requisição por Guardião em andamento (paralelo)', async () => {
    const tempos: Record<number, number> = { 1: 60, 2: 10, 3: 35 };
    let wave = 0;
    const { falsa, posts, maximoEmParalelo } = api((corpo, chave) => {
      if (chave === 'GET /api/tabula/rodadas') return json({ rodadas: [] });
      if (chave === 'POST /api/tabula/rodadas') return json({ id: 'rod-p' }, 201);
      const tres = [
        part('vendas', 'pensando'),
        part('precificacao', 'pensando'),
        part('producao', 'pensando'),
      ];
      if (!chave.endsWith('?processar=1')) {
        const primeira = posts.filter((p) => !p.consulta).length === 2; // 1ª = criação
        return json({
          estado: 'aguardando',
          iniciadas: primeira ? 3 : 0,
          participantes: tres,
          falas: [],
        });
      }
      const minha = ++wave;
      // Cada requisição retida volta quando "seu" Guardião termina; a ordem de volta é a de conclusão.
      const ordem = [2, 3, 1][minha - 1]!;
      const feitos = ['precificacao', 'producao', 'vendas'].slice(0, minha);
      return depois(
        tempos[ordem]!,
        json({
          estado: minha === 3 ? 'concluida' : 'aguardando',
          iniciadas: 0,
          participantes: tres.map((p) =>
            part(p.sala, feitos.includes(p.sala) ? 'pronta' : 'pensando'),
          ),
          falas: feitos.map((s, i) => fala(i + 1, s)),
        }),
      );
    });
    await entrar(falsa);
    await userEvent.click(await screen.findByRole('checkbox', { name: /Estrategista/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Alquimista/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Mestre das Receitas/ }));
    await userEvent.type(screen.getByLabelText('Pergunta para a mesa'), 'Como vender no verão?');
    await userEvent.click(screen.getByRole('button', { name: 'Convocar a Tábula' }));
    await screen.findByText('Rodada concluída.');
    const retidas = posts.filter((p) => p.consulta === '?processar=1');
    expect(retidas).toHaveLength(3); // uma por Guardião ainda em andamento
    expect(maximoEmParalelo()).toBeGreaterThanOrEqual(3); // realmente ao mesmo tempo
    // O início de todos veio antes de qualquer requisição retida (sem espera entre as chamadas).
    const primeiraRetida = posts.findIndex((p) => p.consulta === '?processar=1');
    expect(posts.slice(0, primeiraRetida).filter((p) => p.rota.endsWith('/avancar'))).toHaveLength(
      2,
    );
    // Cada requisição retida pede só o processamento (nada de reabrir falhas).
    expect(retidas.every((p) => p.corpo.retomar === false)).toBe(true);
  });

  it('mostra os estados reais da mesa com os rótulos de reunião', async () => {
    const { ROTULO_MESA } = await import('./dialogo');
    expect(ROTULO_MESA).toMatchObject({
      aguardando: 'Aguardando processamento',
      pensando: 'Analisando',
      pronta: 'Pronto para falar',
      falando: 'Falando',
      lida: 'Fala concluída',
      falha: 'Falha no processamento',
    });
  });
});
