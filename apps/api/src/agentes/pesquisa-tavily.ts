import type { PesquisaExterna, RespostaPesquisa, ResultadoPesquisa } from './pesquisa';

/**
 * Pesquisa externa pelo Tavily (plano GRATUITO), DESLIGADA por padrão. Só é montada quando o operador
 * liga `PESQUISA_EXTERNA=ligada`, confirma `PESQUISA_CONFIRMA_PLANO_GRATUITO=1` e define o segredo
 * `TAVILY_API_KEY`. Proteções (todas no servidor, determinísticas):
 *  1. a consulta passa por um filtro que RECUSA dados privados (e-mail, telefone, valores em R$,
 *     CPF/CNPJ, identificadores internos, nomes de pessoas marcados como cliente);
 *  2. contador mensal atômico no D1: nunca passa do limite (padrão 800 de 1.000 créditos) e só usa
 *     busca BÁSICA (1 crédito); ao esgotar, a pesquisa fica indisponível (nunca cobrança extra);
 *  3. uma tentativa, tempo limite curto; qualquer falha vira "indisponível";
 *  4. resultados são conteúdo NÃO CONFIÁVEL: texto puro, truncado, só links https, sem corpo bruto.
 */
export const LIMITE_PADRAO_CREDITOS_MES = 800;
export const TETO_ABSOLUTO_CREDITOS_MES = 900;
const LIMITE_NOMES_PRIVADOS = 5000;
const ENDERECO = 'https://api.tavily.com/search';

const PADROES_PRIVADOS: readonly { re: RegExp; motivo: string }[] = [
  { re: /[\w.+-]+@[\w-]+\.[\w.-]+/i, motivo: 'e-mail' },
  { re: /(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/, motivo: 'telefone' },
  { re: /\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/, motivo: 'CPF/CNPJ' },
  { re: /R\$\s?\d|\b\d+[.,]\d{2}\s?(reais|brl)\b/i, motivo: 'valor em reais' },
  {
    re: /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    motivo: 'identificador interno',
  },
  {
    re: /\b(cliente|pedido|lote|fornecedor)\s*#?\s*[:-]?\s*[A-Z0-9]{6,}\b/i,
    motivo: 'identificador interno',
  },
  { re: /https?:\/\//i, motivo: 'endereço de internet' },
  { re: /\b(senha|token|chave\s*pix|pix|api[-\s]?key|segredo)\b/i, motivo: 'credencial' },
  {
    // Possessivo da empresa + tema do negócio: "nosso faturamento", "meu fornecedor", "minha margem"…
    re: /\b(nosso|nossa|nossos|nossas|meu|minha|meus|minhas)\s+(?:\p{L}+\s+){0,2}(cliente|clientes|fornecedor|fornecedores|pedido|pedidos|faturamento|lucro|margem|receita|receitas|custo|custos|estoque|venda|vendas|funcion\p{L}+|prejuízo|caixa|d[ií]vida|empresa|negócio)\b/iu,
    motivo: 'dado do negócio',
  },
  { re: /\b\d{9,}\b/, motivo: 'número longo' },
];

export function filtrarConsulta(
  bruta: string,
): { ok: true; consulta: string } | { ok: false; motivo: string } {
  const consulta = bruta.replace(/\s+/g, ' ').trim();
  if (consulta.length < 3 || consulta.length > 200)
    return { ok: false, motivo: 'A consulta deve ter de 3 a 200 caracteres.' };
  for (const p of PADROES_PRIVADOS)
    if (p.re.test(consulta))
      return {
        ok: false,
        motivo: `A consulta parece conter dado privado (${p.motivo}); não foi enviada.`,
      };
  return { ok: true, consulta };
}

const semAcento = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const palavras = (t: string): string[] =>
  semAcento(t)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * Nomes cadastrados de clientes e fornecedores (nome inteiro ou qualquer nome/sobrenome de 4+ letras)
 * nunca saem para a internet. Leitura do D1; se não for possível checar, a consulta NÃO é enviada.
 */
export async function contemNomeCadastrado(db: D1Database, consulta: string): Promise<boolean> {
  const alvo = new Set(palavras(consulta));
  if (alvo.size === 0) return false;
  const linhas = await db
    .prepare(
      `SELECT cliente_nome AS nome FROM clientes
       UNION SELECT nome FROM fornecedores LIMIT ?`,
    )
    .bind(LIMITE_NOMES_PRIVADOS + 1)
    .all<{ nome: string }>();
  // A linha adicional distingue uma leitura completa de uma truncada.
  if (
    !linhas.success ||
    !Array.isArray(linhas.results) ||
    linhas.results.length > LIMITE_NOMES_PRIVADOS
  )
    throw new Error('Não foi possível conferir todos os nomes cadastrados.');
  for (const l of linhas.results) {
    const partes = palavras(l.nome);
    if (partes.length > 1 && partes.every((p) => alvo.has(p))) return true;
    if (partes.some((p) => p.length >= 4 && alvo.has(p))) return true;
  }
  return false;
}

const textoPuro = (t: unknown, max: number): string =>
  (typeof t === 'string' ? t : '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

function urlPublicavel(url: string): boolean {
  if (!/^https:\/\/[^\s/\\?#][^\s\\]{0,299}$/.test(url)) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname !== '' && u.username === '' && u.password === '';
  } catch {
    return false;
  }
}

export function sanitizarResultados(bruto: unknown): ResultadoPesquisa[] {
  const lista = (bruto as { results?: unknown } | null)?.results;
  if (!Array.isArray(lista)) return [];
  const saida: ResultadoPesquisa[] = [];
  for (const r of lista.slice(0, 5)) {
    const o = r as Record<string, unknown>;
    const url = typeof o?.url === 'string' ? o.url : '';
    if (!urlPublicavel(url)) continue;
    const titulo = textoPuro(o.title, 160);
    const trecho = textoPuro(o.content, 500);
    if (titulo === '' || trecho === '') continue;
    saida.push({ titulo, url, trecho });
  }
  return saida;
}

export interface OpcoesTavily {
  chave: string;
  db: D1Database;
  agora: () => number;
  limiteCreditosMes?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Normaliza a pergunta (minúsculas, sem acento, sem pontuação) para o cache: perguntas iguais, mesma chave. */
export const normalizarConsulta = (c: string): string => palavras(c).join(' ');

export const VALIDADE_CACHE_MS = 7 * 24 * 3600 * 1000;

async function chaveDoCache(normalizada: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizada));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const mesUtc = (ms: number): string => new Date(ms).toISOString().slice(0, 7);

export class PesquisaTavily implements PesquisaExterna {
  readonly id = 'tavily';
  private readonly limite: number;
  constructor(private readonly o: OpcoesTavily) {
    const pedido = o.limiteCreditosMes ?? LIMITE_PADRAO_CREDITOS_MES;
    this.limite = Number.isInteger(pedido)
      ? Math.max(0, Math.min(pedido, TETO_ABSOLUTO_CREDITOS_MES))
      : 0;
  }

  /** Reserva 1 crédito de forma atômica; `false` se o limite do mês já foi atingido. */
  private async reservar(): Promise<boolean> {
    if (this.limite < 1) return false;
    const r = await this.o.db
      .prepare(
        `INSERT INTO pesquisa_consumo (mes, creditos, chamadas, atualizado_em) VALUES (?, 1, 1, ?)
         ON CONFLICT(mes) DO UPDATE SET creditos = creditos + 1, chamadas = chamadas + 1, atualizado_em = excluded.atualizado_em
         WHERE creditos + 1 <= ?`,
      )
      .bind(mesUtc(this.o.agora()), this.o.agora(), this.limite)
      .run();
    return (r.meta.changes ?? 0) > 0;
  }

  /** Guarda as fontes por referência hash, sem persistir o texto da consulta. */
  private async guardar(chave: string, resultados: ResultadoPesquisa[]): Promise<void> {
    if (resultados.length === 0) return;
    const agora = this.o.agora();
    try {
      const lista = resultados.map((r) => ({ title: r.titulo, url: r.url, content: r.trecho }));
      await this.o.db.batch([
        this.o.db
          .prepare(
            `INSERT OR REPLACE INTO pesquisa_cache (chave, consulta, resultados, criado_em, validade_ate, acertos)
             VALUES (?, ?, ?, ?, ?, 0)`,
          )
          .bind(chave, chave, JSON.stringify(lista), agora, agora + VALIDADE_CACHE_MS),
        ...resultados.map((r) =>
          this.o.db
            .prepare(
              'INSERT INTO pesquisa_fontes (consulta, url, dominio, titulo, obtida_em) VALUES (?, ?, ?, ?, ?)',
            )
            .bind(chave, r.url, new URL(r.url).hostname, r.titulo, agora),
        ),
      ]);
    } catch {
      /* cache e registro são complementares */
    }
  }

  async buscar(consulta: string): Promise<RespostaPesquisa> {
    const f = filtrarConsulta(consulta);
    if (!f.ok) return { disponivel: false, motivo: f.motivo };
    try {
      if (await contemNomeCadastrado(this.o.db, f.consulta))
        return {
          disponivel: false,
          motivo:
            'A consulta parece conter nome de cliente ou fornecedor cadastrado; não foi enviada.',
        };
    } catch {
      return { disponivel: false, motivo: 'Não foi possível conferir a privacidade da consulta.' };
    }
    // Cache: a mesma pergunta dentro da validade não gasta crédito nem sai para a internet.
    const normalizada = normalizarConsulta(f.consulta);
    const chave = await chaveDoCache(normalizada);
    try {
      const c = await this.o.db
        .prepare('SELECT resultados FROM pesquisa_cache WHERE chave = ? AND validade_ate > ?')
        .bind(chave, this.o.agora())
        .first<{ resultados: string }>();
      if (c) {
        await this.o.db
          .prepare('UPDATE pesquisa_cache SET acertos = acertos + 1 WHERE chave = ?')
          .bind(chave)
          .run();
        return {
          disponivel: true,
          resultados: sanitizarResultados({ results: JSON.parse(c.resultados) }),
        };
      }
    } catch {
      /* cache indisponível: segue para a busca normal */
    }
    if (!(await this.reservar()))
      return {
        disponivel: false,
        motivo:
          'O limite mensal gratuito de pesquisas foi atingido; a pesquisa externa está indisponível até o mês que vem.',
      };
    const exec = this.o.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    const sinal = AbortSignal.timeout(this.o.timeoutMs ?? 8000);
    try {
      const resp = await exec(ENDERECO, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.o.chave}` },
        body: JSON.stringify({
          query: f.consulta,
          search_depth: 'basic',
          max_results: 5,
          include_answer: false,
          include_raw_content: false,
          include_images: false,
        }),
        signal: sinal,
      });
      if (!resp.ok) return { disponivel: false, motivo: 'A pesquisa externa falhou agora.' };
      const resultados = sanitizarResultados(await resp.json().catch(() => null));
      await this.guardar(chave, resultados);
      return { disponivel: true, resultados };
    } catch {
      return { disponivel: false, motivo: 'A pesquisa externa não respondeu a tempo.' };
    }
  }
}

/** Monta a pesquisa só com TODAS as condições; caso contrário devolve `null` (fica indisponível). */
export function criarPesquisaSeAutorizada(
  env: {
    DB: D1Database;
    PESQUISA_EXTERNA?: string | undefined;
    PESQUISA_CONFIRMA_PLANO_GRATUITO?: string | undefined;
    TAVILY_API_KEY?: string | undefined;
    PESQUISA_LIMITE_CREDITOS_MES?: string | undefined;
  },
  agora: () => number = Date.now,
): PesquisaExterna | null {
  if (env.PESQUISA_EXTERNA !== 'ligada') return null;
  if (env.PESQUISA_CONFIRMA_PLANO_GRATUITO !== '1') return null;
  const chave = env.TAVILY_API_KEY?.trim();
  if (!chave) return null;
  return new PesquisaTavily({
    chave,
    db: env.DB,
    agora,
    ...(env.PESQUISA_LIMITE_CREDITOS_MES === undefined
      ? {}
      : { limiteCreditosMes: Number(env.PESQUISA_LIMITE_CREDITOS_MES) }),
  });
}
