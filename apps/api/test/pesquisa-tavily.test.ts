/** Pesquisa externa (Tavily): TUDO simulado; nenhuma chamada de rede real. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PesquisaTavily,
  criarPesquisaSeAutorizada,
  filtrarConsulta,
  sanitizarResultados,
} from '../src/agentes/pesquisa-tavily';
import {
  GUARDIOES_COM_PESQUISA,
  argumentosParaRegistro,
  executarFerramenta,
  ferramentasDisponiveis,
  type ContextoFerramenta,
} from '../src/agentes/ferramentas';
import { GUARDIOES } from '@encanta/guardians';
import type { IdGuardiao } from '@encanta/guardians';
import { criarMundo, type Mundo } from './apoio-02a';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const resposta = (corpo: unknown, ok = true) =>
  (async () => ({ ok, json: async () => corpo }) as Response) as unknown as typeof fetch;
const bom = {
  results: [
    { title: 'Ponto de brigadeiro', url: 'https://exemplo.com/a', content: '<b>Dica</b> fictícia' },
  ],
};

describe('filtro de consulta', () => {
  it.each([
    'preço para joana@exemplo.com',
    'ligar para (11) 91234-5678',
    'cliente 123.456.789-09',
    'quanto custa R$ 45,90 de ovo',
    'pedido 3f2b8c1e-1111-4222-8333-444455556666',
    'abrir https://site.com/x',
  ])('recusa dado privado: %s', (q) => expect(filtrarConsulta(q).ok).toBe(false));
  it('aceita pergunta geral e normaliza espaços', () => {
    expect(filtrarConsulta('  tendência   de doces   para Páscoa ')).toEqual({
      ok: true,
      consulta: 'tendência de doces para Páscoa',
    });
  });
});

describe('sanitização dos resultados', () => {
  it('remove HTML, descarta http e links malformados, limita a 5', () => {
    const r = sanitizarResultados({
      results: [
        ...Array.from({ length: 8 }, (_, i) => ({
          title: `T${i}`,
          url: `https://x.com/${i}`,
          content: 'ok',
        })),
        { title: 'x', url: 'http://inseguro.com', content: 'y' },
        { title: 'x', url: 'javascript:alert(1)', content: 'y' },
      ],
    });
    expect(r).toHaveLength(5);
    expect(sanitizarResultados(bom)[0]!.trecho).toBe('Dica fictícia');
    expect(sanitizarResultados(null)).toEqual([]);
  });
  it.each([
    'https://usuario:senha@exemplo.com',
    'https://[inválido',
    'https:///exemplo.com',
    'http://exemplo.com',
  ])('descarta URL não HTTPS válida sem credenciais: %s', (url) => {
    const item = { title: 'Fonte', content: 'Trecho' };
    const r = sanitizarResultados({
      results: [
        { ...item, url },
        { ...item, url: 'https://exemplo.com' },
      ],
    });
    expect(r.map((x) => x.url)).toEqual(['https://exemplo.com']);
  });
});

describe('PesquisaTavily', () => {
  const nova = (f: typeof fetch, limite = 800) =>
    new PesquisaTavily({
      chave: 'chave-ficticia',
      db: m.db,
      agora: () => Date.UTC(2027, 0, 15),
      limiteCreditosMes: limite,
      fetchImpl: f,
    });

  it('envia só a consulta filtrada, busca básica, sem corpo bruto; resultado é puro', async () => {
    let corpo: Record<string, unknown> = {};
    let auth = '';
    const f = (async (_u: string, init: RequestInit) => {
      corpo = JSON.parse(String(init.body));
      auth = String((init.headers as Record<string, string>).authorization);
      return { ok: true, json: async () => bom } as Response;
    }) as unknown as typeof fetch;
    const r = await nova(f).buscar('tendência de doces');
    expect(r).toEqual({
      disponivel: true,
      resultados: [
        { titulo: 'Ponto de brigadeiro', url: 'https://exemplo.com/a', trecho: 'Dica fictícia' },
      ],
    });
    expect(corpo).toMatchObject({
      search_depth: 'basic',
      include_raw_content: false,
      include_answer: false,
    });
    expect(auth).toBe('Bearer chave-ficticia');
  });
  it('consulta privada nem chega à rede nem consome crédito', async () => {
    let chamadas = 0;
    const f = (async () => {
      chamadas++;
      return { ok: true, json: async () => bom } as Response;
    }) as unknown as typeof fetch;
    const r = await nova(f).buscar('ligar para joana@exemplo.com');
    expect(r.disponivel).toBe(false);
    expect(chamadas).toBe(0);
    expect(await m.contar('pesquisa_consumo')).toBe(0);
  });
  it('o limite mensal bloqueia (nunca passa) e o contador é atômico', async () => {
    const p = nova(resposta(bom), 2);
    const rs = await Promise.all([1, 2, 3, 4].map((i) => p.buscar(`consulta geral ${i}`)));
    expect(rs.filter((r) => r.disponivel)).toHaveLength(2);
    const linha = await m.db
      .prepare('SELECT creditos FROM pesquisa_consumo')
      .first<{ creditos: number }>();
    expect(linha!.creditos).toBe(2);
  });
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1.5])(
    'limite inválido ou zero (%s) não reserva crédito nem chama o provedor',
    async (limite) => {
      const f = vi.fn(resposta(bom));
      expect((await nova(f, limite).buscar('consulta geral')).disponivel).toBe(false);
      expect(f).not.toHaveBeenCalled();
      expect(await m.contar('pesquisa_consumo')).toBe(0);
    },
  );
  it('falha de rede, erro HTTP e resposta inválida viram "indisponível"', async () => {
    const quebra = (async () => {
      throw new Error('rede');
    }) as unknown as typeof fetch;
    expect((await nova(quebra).buscar('consulta geral')).disponivel).toBe(false);
    expect((await nova(resposta({}, false)).buscar('consulta geral')).disponivel).toBe(false);
    const vazia = await nova(resposta('lixo')).buscar('consulta geral');
    expect(vazia).toEqual({ disponivel: true, resultados: [] });
  });
});

describe('ativação', () => {
  it('desligada por padrão: faltando qualquer condição, não monta', () => {
    const base = { DB: m.db };
    expect(criarPesquisaSeAutorizada(base)).toBeNull();
    expect(
      criarPesquisaSeAutorizada({ ...base, PESQUISA_EXTERNA: 'ligada', TAVILY_API_KEY: 'k' }),
    ).toBeNull();
    expect(
      criarPesquisaSeAutorizada({
        ...base,
        PESQUISA_CONFIRMA_PLANO_GRATUITO: '1',
        TAVILY_API_KEY: 'k',
      }),
    ).toBeNull();
    expect(
      criarPesquisaSeAutorizada({
        ...base,
        PESQUISA_EXTERNA: 'ligada',
        PESQUISA_CONFIRMA_PLANO_GRATUITO: '1',
      }),
    ).toBeNull();
    expect(
      criarPesquisaSeAutorizada({
        ...base,
        PESQUISA_EXTERNA: 'ligada',
        PESQUISA_CONFIRMA_PLANO_GRATUITO: '1',
        TAVILY_API_KEY: 'k',
      })?.id,
    ).toBe('tavily');
  });
  it.each(['0', '', 'inválido', 'Infinity', '1.5'])(
    'limite explícito %j não é substituído pela cota padrão',
    async (PESQUISA_LIMITE_CREDITOS_MES) => {
      const f = vi.fn(resposta(bom));
      try {
        vi.stubGlobal('fetch', f);
        const p = criarPesquisaSeAutorizada({
          DB: m.db,
          PESQUISA_EXTERNA: 'ligada',
          PESQUISA_CONFIRMA_PLANO_GRATUITO: '1',
          TAVILY_API_KEY: 'k',
          PESQUISA_LIMITE_CREDITOS_MES,
        });
        expect(await p?.buscar('consulta geral')).toMatchObject({ disponivel: false });
        expect(f).not.toHaveBeenCalled();
        expect(await m.contar('pesquisa_consumo')).toBe(0);
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
});

describe('B05 — filtro ampliado: dado do negócio e credenciais nunca saem', () => {
  it.each([
    'qual a margem do nosso faturamento em dezembro',
    'como melhorar meu estoque de ovos',
    'minha cliente reclamou do bolo',
    'qual a senha do wifi para doces',
    'chave pix da confeitaria',
    'depósito 12345678901234',
  ])('recusa: %s', (q) => expect(filtrarConsulta(q).ok).toBe(false));
  it.each([
    'tendência de doces para Páscoa',
    'como armazenar brigadeiro',
    'preço médio de cacau no Brasil',
  ])('aceita pergunta geral: %s', (q) => expect(filtrarConsulta(q).ok).toBe(true));
});

describe('B05 — nomes cadastrados de clientes e fornecedores não chegam ao provedor', () => {
  const agora = Date.UTC(2027, 0, 15);
  const inserirCliente = (nome: string, ativo = 1) =>
    m.db
      .prepare(
        `INSERT INTO clientes (id, empresa_id, cliente_nome, ativo, versao, criado_em, atualizado_em) VALUES (?, 'emp-teste', ?, ?, 1, ?, ?)`,
      )
      .bind(crypto.randomUUID(), nome, ativo, agora, agora)
      .run();
  it('nome inteiro, só o primeiro nome ou o sobrenome (4+ letras, com ou sem acento) bloqueiam e não gastam crédito', async () => {
    await inserirCliente('Joana Albuquerque');
    let chamadas = 0;
    const f = (async () => {
      chamadas++;
      return { ok: true, json: async () => bom } as Response;
    }) as unknown as typeof fetch;
    const p = new PesquisaTavily({ chave: 'k', db: m.db, agora: () => agora, fetchImpl: f });
    for (const q of [
      'bolo de aniversário da Joana Albuquerque',
      'receita favorita da joana',
      'quem é ALBUQUÉRQUE no bairro',
    ]) {
      const r = await p.buscar(q);
      expect(r.disponivel, q).toBe(false);
    }
    expect(chamadas).toBe(0);
    expect(await m.contar('pesquisa_consumo')).toBe(0);
    expect((await p.buscar('tendência de doces para Páscoa')).disponivel).toBe(true);
    expect(chamadas).toBe(1);
  });
  it('não envia nomes de pessoas cadastradas como clientes inativos', async () => {
    await inserirCliente('Helena Andorinha', 0);
    const f = vi.fn(resposta(bom));
    const p = new PesquisaTavily({ chave: 'k', db: m.db, agora: () => agora, fetchImpl: f });
    expect(await p.buscar('mesa de doces para Andorinha')).toMatchObject({ disponivel: false });
    expect(f).not.toHaveBeenCalled();
    expect(await m.contar('pesquisa_consumo')).toBe(0);
  });

  it('não envia nem reserva crédito se a lista de nomes não couber na leitura', async () => {
    await m.db
      .prepare(
        `WITH RECURSIVE series(n) AS (
           SELECT 1 UNION ALL SELECT n+1 FROM series WHERE n < 5001
         )
         INSERT INTO clientes (id, empresa_id, cliente_nome, ativo, versao, criado_em, atualizado_em)
         SELECT 'ficticio-' || n, 'emp-teste', 'Nome Fictício ' || n, 1, 1, ?, ? FROM series`,
      )
      .bind(agora, agora)
      .run();
    const f = vi.fn(resposta(bom));
    const p = new PesquisaTavily({ chave: 'k', db: m.db, agora: () => agora, fetchImpl: f });
    expect(await p.buscar('tendência de doces')).toEqual({
      disponivel: false,
      motivo: 'Não foi possível conferir a privacidade da consulta.',
    });
    expect(f).not.toHaveBeenCalled();
    expect(await m.contar('pesquisa_consumo')).toBe(0);
  });
  it('se não for possível conferir a privacidade (banco falha), NÃO envia', async () => {
    let chamadas = 0;
    const f = (async () => {
      chamadas++;
      return { ok: true, json: async () => bom } as Response;
    }) as unknown as typeof fetch;
    const dbQuebrado = {
      prepare: () => {
        throw new Error('falha');
      },
    } as unknown as D1Database;
    const p = new PesquisaTavily({ chave: 'k', db: dbQuebrado, agora: () => agora, fetchImpl: f });
    expect((await p.buscar('tendência de doces')).disponivel).toBe(false);
    expect(chamadas).toBe(0);
  });
});

describe('B05 — limites, tempo e teto absoluto', () => {
  const agora = Date.UTC(2027, 0, 15);
  it('o teto absoluto (900) vale mesmo com limite configurado maior', async () => {
    await m.db
      .prepare(
        `INSERT INTO pesquisa_consumo (mes, creditos, chamadas, atualizado_em) VALUES ('2027-01', 900, 900, ?)`,
      )
      .bind(agora)
      .run();
    const p = new PesquisaTavily({
      chave: 'k',
      db: m.db,
      agora: () => agora,
      limiteCreditosMes: 5000,
      fetchImpl: resposta(bom),
    });
    expect((await p.buscar('tendência de doces')).disponivel).toBe(false);
  });
  it('o contador recomeça no mês seguinte (UTC)', async () => {
    const f = resposta(bom);
    const jan = new PesquisaTavily({
      chave: 'k',
      db: m.db,
      agora: () => agora,
      limiteCreditosMes: 1,
      fetchImpl: f,
    });
    const fev = new PesquisaTavily({
      chave: 'k',
      db: m.db,
      agora: () => Date.UTC(2027, 1, 1),
      limiteCreditosMes: 1,
      fetchImpl: f,
    });
    expect((await jan.buscar('tendência de doces')).disponivel).toBe(true);
    expect((await jan.buscar('tendência de bolos')).disponivel).toBe(false);
    expect((await fev.buscar('tendência de doces')).disponivel).toBe(true);
  });
  it('provedor que não responde estoura o tempo e vira "indisponível" (sem pendurar)', async () => {
    const trava = ((_u: string, init: RequestInit) =>
      new Promise((_ok, rej) => {
        init.signal?.addEventListener('abort', () => rej(new Error('abortado')));
      })) as unknown as typeof fetch;
    const p = new PesquisaTavily({
      chave: 'k',
      db: m.db,
      agora: () => agora,
      timeoutMs: 30,
      fetchImpl: trava,
    });
    const r = await p.buscar('tendência de doces');
    expect(r.disponivel).toBe(false);
  });
});

describe('B05 — acesso por Guardião: sem decisão aprovada, ninguém pesquisa', () => {
  const ids = Object.keys(GUARDIOES) as IdGuardiao[];
  it('a lista de Guardiões autorizados é vazia e a ferramenta não existe para nenhum dos sete', () => {
    expect(GUARDIOES_COM_PESQUISA).toEqual([]);
    expect(ids).toHaveLength(7);
    for (const g of ids)
      expect(ferramentasDisponiveis(g, 'proprietaria').map((f) => f.nome)).not.toContain(
        'pesquisar_web',
      );
  });
  it('mesmo com o provedor ligado, a chamada é negada e o provedor nunca é consultado', async () => {
    let buscas = 0;
    const ctx = {
      usuario: { id: 'u', perfil: 'proprietaria' },
      guardiao: 'estrategista',
      pesquisa: {
        id: 'espiao',
        buscar: async () => {
          buscas++;
          return { disponivel: true, resultados: [] };
        },
      },
    } as unknown as ContextoFerramenta;
    for (const g of ids) {
      const r = await executarFerramenta({ ...ctx, guardiao: g }, 'pesquisar_web', {
        consulta: 'tendência de doces',
      });
      expect(r.estado).toBe('negada');
    }
    expect(buscas).toBe(0);
  });
  it('só um Guardião explicitamente listado (decisão futura) passa — e só ele', async () => {
    const escolhido = ids[0]!;
    const ctx = {
      usuario: { id: 'u', perfil: 'proprietaria' },
      guardiao: escolhido,
      guardioesComPesquisa: [escolhido],
      pesquisa: { id: 'x', buscar: async () => ({ disponivel: true, resultados: [] }) },
    } as unknown as ContextoFerramenta;
    const consulta = { consulta: 'tendência de doces' };
    expect((await executarFerramenta(ctx, 'pesquisar_web', consulta)).estado).toBe('ok');
    for (const outro of ids.filter((g) => g !== escolhido))
      expect(
        (await executarFerramenta({ ...ctx, guardiao: outro }, 'pesquisar_web', consulta)).estado,
      ).toBe('negada');
  });
});

describe('B05 — auditoria guarda só referência, nunca a consulta', () => {
  it('argumentosParaRegistro troca a consulta por hash e tamanho (até com tipo inválido)', async () => {
    const q = 'ligar para joana@exemplo.com sobre o pedido';
    const r = (await argumentosParaRegistro('pesquisar_web', { consulta: q })) as Record<
      string,
      unknown
    >;
    expect(JSON.stringify(r)).not.toContain('joana');
    expect(r).toMatchObject({ tamanho: q.length });
    expect(await argumentosParaRegistro('pesquisar_web', { consulta: 5 })).toEqual({
      consulta_ref: null,
    });
    expect(await argumentosParaRegistro('pesquisar_web', null)).toEqual({ consulta_ref: null });
    // Demais ferramentas: nenhum argumento vai para a auditoria (podem ter PII ou notas excluíveis).
    expect(await argumentosParaRegistro('ver_produtos', { busca: 'x' })).toBeUndefined();
  });
});

describe('D12 — cache, normalização e registro de fontes', () => {
  it('mesma pergunta (outra grafia) é atendida do cache: sem rede e sem crédito; fontes ficam registradas e imutáveis', async () => {
    let chamadas = 0;
    const f = (async () => {
      chamadas++;
      return { ok: true, json: async () => bom } as Response;
    }) as unknown as typeof fetch;
    let agora = 1_800_000_000_000;
    const p = new PesquisaTavily({ chave: 'k', db: m.db, agora: () => agora, fetchImpl: f });
    const a = await p.buscar('Tendência de doces para Páscoa');
    const b = await p.buscar('  tendencia  de DOCES para pascoa! ');
    expect(a.disponivel && b.disponivel).toBe(true);
    expect(chamadas).toBe(1);
    expect(await m.contar('pesquisa_consumo', 'creditos = 1')).toBe(1);
    const normalizada = 'tendencia de doces para pascoa';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizada));
    const hash = Buffer.from(digest).toString('hex');
    const cache = await m.db.prepare('SELECT chave, consulta, acertos FROM pesquisa_cache').first();
    expect(cache).toEqual({ chave: hash, consulta: hash, acertos: 1 });
    const fontes = await m.db
      .prepare('SELECT consulta, url, dominio, titulo FROM pesquisa_fontes')
      .all();
    expect(fontes.results).toEqual([
      {
        consulta: hash,
        url: 'https://exemplo.com/a',
        dominio: 'exemplo.com',
        titulo: 'Ponto de brigadeiro',
      },
    ]);
    await expect(m.db.prepare('DELETE FROM pesquisa_fontes').run()).rejects.toThrow();
    await expect(m.db.prepare("UPDATE pesquisa_fontes SET titulo = 'x'").run()).rejects.toThrow();
    // Vencida a validade (7 dias), busca de novo.
    agora += 8 * 24 * 3600 * 1000;
    await p.buscar('tendência de doces para páscoa');
    expect(chamadas).toBe(2);
  });
  it('consulta privada continua barrada antes do cache; pergunta sem resultado não entra no cache', async () => {
    const f = (async () =>
      ({ ok: true, json: async () => ({ results: [] }) }) as Response) as unknown as typeof fetch;
    const p = new PesquisaTavily({
      chave: 'k',
      db: m.db,
      agora: () => 1_800_000_000_000,
      fetchImpl: f,
    });
    expect((await p.buscar('meu faturamento do mês')).disponivel).toBe(false);
    await p.buscar('tendência de embalagens');
    expect(await m.contar('pesquisa_cache')).toBe(0);
  });
});
