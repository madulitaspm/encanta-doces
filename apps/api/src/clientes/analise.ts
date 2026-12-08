import type { D1Database } from '@cloudflare/workers-types';

/**
 * D05: análises de clientes, TODAS determinísticas e só de leitura. O vínculo pedido↔cliente é por
 * identificador único (`pedido_clientes`). Não há união automática: possíveis duplicidades são só
 * SINAIS (mesmo contato ou mesmo nome após normalizar caixa, acento e espaços) para a proprietária
 * decidir. Sem pedidos vinculados, nada é inferido (não há "recompra" sem histórico).
 */
const DIA = 86_400_000;
const diasEntre = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA);
const somarDias = (d: string, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * DIA).toISOString().slice(0, 10);

export interface Recompra {
  pedidos: number;
  primeiro_pedido: string | null;
  ultimo_pedido: string | null;
  /** Média simples de dias entre pedidos consecutivos; null com menos de 2 pedidos. */
  intervalo_medio_dias: number | null;
  dias_desde_ultimo: number | null;
  /** Último pedido + intervalo médio: só uma referência de calendário, não uma promessa. */
  recompra_esperada_em: string | null;
  recompra_em_atraso: boolean | null;
}

export function analisarRecompra(datasDosPedidos: readonly string[], hoje: string): Recompra {
  const datas = [...datasDosPedidos].sort();
  if (datas.length === 0)
    return {
      pedidos: 0,
      primeiro_pedido: null,
      ultimo_pedido: null,
      intervalo_medio_dias: null,
      dias_desde_ultimo: null,
      recompra_esperada_em: null,
      recompra_em_atraso: null,
    };
  const ultimo = datas[datas.length - 1]!;
  const media =
    datas.length < 2
      ? null
      : Math.round((diasEntre(datas[0]!, ultimo) / (datas.length - 1)) * 10) / 10;
  const esperada = media === null ? null : somarDias(ultimo, Math.round(media));
  return {
    pedidos: datas.length,
    primeiro_pedido: datas[0]!,
    ultimo_pedido: ultimo,
    intervalo_medio_dias: media,
    dias_desde_ultimo: diasEntre(ultimo, hoje),
    recompra_esperada_em: esperada,
    recompra_em_atraso: esperada === null ? null : hoje > esperada,
  };
}

export const normalizarNome = (n: string): string =>
  n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Telefone → só dígitos (mínimo 8); e-mail → minúsculas. Outro texto não gera chave. */
export function chaveDeContato(c: string | null): string | null {
  if (!c) return null;
  const t = c.trim().toLowerCase();
  if (t.includes('@')) return `email:${t}`;
  const d = t.replace(/\D/g, '');
  return d.length >= 8 ? `tel:${d.slice(-11)}` : null;
}

export interface ClienteBasico {
  id: string;
  cliente_nome: string;
  cliente_contato: string | null;
  ativo: number;
}
export interface GrupoDuplicidade {
  motivo: 'mesmo_contato' | 'mesmo_nome';
  clientes: { id: string; nome: string; ativo: boolean }[];
}

export function possiveisDuplicidades(clientes: readonly ClienteBasico[]): GrupoDuplicidade[] {
  const grupos: GrupoDuplicidade[] = [];
  const agrupar = (
    motivo: GrupoDuplicidade['motivo'],
    chave: (c: ClienteBasico) => string | null,
  ) => {
    const m = new Map<string, ClienteBasico[]>();
    for (const c of clientes) {
      const k = chave(c);
      if (k) m.set(k, [...(m.get(k) ?? []), c]);
    }
    for (const g of m.values())
      if (g.length > 1)
        grupos.push({
          motivo,
          clientes: g.map((c) => ({ id: c.id, nome: c.cliente_nome, ativo: c.ativo === 1 })),
        });
  };
  agrupar('mesmo_contato', (c) => chaveDeContato(c.cliente_contato));
  agrupar('mesmo_nome', (c) => normalizarNome(c.cliente_nome) || null);
  return grupos;
}

const ESTADOS_VALIDOS = `('confirmado', 'em_producao', 'pronto', 'entregue', 'encerrado')`;

/** Datas dos pedidos vigentes (não cancelados/devolvidos/rascunho) vinculados por cliente. */
export async function datasDePedidosPorCliente(
  db: D1Database,
  empresaId: string,
  clienteId?: string,
): Promise<Map<string, string[]>> {
  const r = await db
    .prepare(
      `SELECT v.cliente_id AS cliente_id, p.data_pedido AS data
         FROM pedido_clientes v JOIN pedidos p ON p.empresa_id = v.empresa_id AND p.id = v.pedido_id
        WHERE v.empresa_id = ? AND p.estado IN ${ESTADOS_VALIDOS} AND (? IS NULL OR v.cliente_id = ?)`,
    )
    .bind(empresaId, clienteId ?? null, clienteId ?? null)
    .all<{ cliente_id: string; data: string }>();
  const m = new Map<string, string[]>();
  for (const x of r.results) m.set(x.cliente_id, [...(m.get(x.cliente_id) ?? []), x.data]);
  return m;
}

// ---------- D05: RFM, ticket médio e segmentação (determinístico, sem IA) ----------
export interface EntradaRfm {
  id: string;
  pedidos: number;
  dias_desde_ultimo: number | null;
  /** Soma dos itens dos pedidos vigentes (valor COMBINADO; não é faturamento). null = sem permissão de valores. */
  valor_centavos: number | null;
}
export type SegmentoCliente =
  | 'melhores'
  | 'novos'
  | 'em_risco'
  | 'dormentes'
  | 'regulares'
  | 'sem_pedidos';
export interface ResultadoRfm {
  id: string;
  recencia_dias: number | null;
  frequencia: number;
  valor_centavos: number | null;
  ticket_medio_centavos: number | null;
  nota_r: number | null;
  nota_f: number | null;
  nota_m: number | null;
  segmento: SegmentoCliente;
}

/** Nota 1–3 pelo tercil da PRÓPRIA base (sem limites inventados). `menorMelhor` inverte (recência). */
function notaPorTercil(valor: number, todos: readonly number[], menorMelhor: boolean): number {
  const ordenados = [...todos].sort((a, b) => a - b);
  const abaixo = ordenados.filter((x) => x < valor).length;
  const igual = ordenados.filter((x) => x === valor).length;
  const posicao = (abaixo + (igual - 1) / 2) / Math.max(1, ordenados.length - 1 || 1);
  const nota = posicao < 1 / 3 ? 1 : posicao < 2 / 3 ? 2 : 3;
  return menorMelhor ? 4 - nota : nota;
}

export function calcularRfm(clientes: readonly EntradaRfm[]): ResultadoRfm[] {
  const comPedido = clientes.filter((c) => c.pedidos > 0);
  const base = comPedido.length >= 3; // com menos de 3 clientes não há tercil que faça sentido
  const rs = comPedido.map((c) => c.dias_desde_ultimo ?? 0);
  const fs = comPedido.map((c) => c.pedidos);
  const ms = comPedido.map((c) => c.valor_centavos).filter((v): v is number => v !== null);
  return clientes.map((c) => {
    if (c.pedidos === 0)
      return {
        id: c.id,
        recencia_dias: null,
        frequencia: 0,
        valor_centavos: null,
        ticket_medio_centavos: null,
        nota_r: null,
        nota_f: null,
        nota_m: null,
        segmento: 'sem_pedidos',
      };
    const r = base ? notaPorTercil(c.dias_desde_ultimo ?? 0, rs, true) : null;
    const f = base ? notaPorTercil(c.pedidos, fs, false) : null;
    const m =
      base && c.valor_centavos !== null && ms.length >= 3
        ? notaPorTercil(c.valor_centavos, ms, false)
        : null;
    const segmento: SegmentoCliente =
      r === null || f === null
        ? 'regulares'
        : r === 3 && f === 3
          ? 'melhores'
          : r === 3 && c.pedidos === 1
            ? 'novos'
            : r === 1 && f >= 2
              ? 'em_risco'
              : r === 1 && c.pedidos === 1
                ? 'dormentes'
                : 'regulares';
    return {
      id: c.id,
      recencia_dias: c.dias_desde_ultimo,
      frequencia: c.pedidos,
      valor_centavos: c.valor_centavos,
      ticket_medio_centavos:
        c.valor_centavos === null ? null : Math.round(c.valor_centavos / c.pedidos),
      nota_r: r,
      nota_f: f,
      nota_m: m,
      segmento,
    };
  });
}

/** Valor combinado (soma dos itens) dos pedidos vigentes por cliente. */
export async function valoresDePedidosPorCliente(
  db: D1Database,
  empresaId: string,
): Promise<Map<string, number>> {
  const r = await db
    .prepare(
      `SELECT v.cliente_id AS cliente_id, COALESCE(SUM(i.total_centavos), 0) AS total
         FROM pedido_clientes v
         JOIN pedidos p ON p.empresa_id = v.empresa_id AND p.id = v.pedido_id
         JOIN pedido_itens i ON i.empresa_id = p.empresa_id AND i.pedido_id = p.id
        WHERE v.empresa_id = ? AND p.estado IN ${ESTADOS_VALIDOS}
        GROUP BY v.cliente_id`,
    )
    .bind(empresaId)
    .all<{ cliente_id: string; total: number }>();
  return new Map(r.results.map((x) => [x.cliente_id, x.total]));
}
