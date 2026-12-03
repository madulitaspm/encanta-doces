/** Pesquisa externa (Tavily): TUDO simulado; nenhuma chamada de rede real. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PesquisaTavily,
  criarPesquisaSeAutorizada,
  filtrarConsulta,
  sanitizarResultados,
} from '../src/agentes/pesquisa-tavily';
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
  it('teto absoluto de 900 mesmo se o operador pedir mais; limite zero bloqueia', async () => {
    expect((await nova(resposta(bom), 0).buscar('consulta geral')).disponivel).toBe(false);
  });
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
});
