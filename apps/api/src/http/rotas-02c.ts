import type { Context, Hono, MiddlewareHandler } from 'hono';
import { situacaoEntrega, situacaoPagamento } from '@encanta/domain';
import type { Configuracao, Env } from '../config';
import { pode, type Permissao, type PrincipalUsuario } from '../auth/rbac';
import { ErroCentral } from '../central/tipos';
import { MemoriaEmpresa } from '../memoria/memoria';
import { fatiar, lerPagina } from './paginacao';

/**
 * Rotas de LEITURA da Fase 02C (escrita só por /api/entradas → Central). Empresa do contexto
 * autenticado; IDs de outra empresa → 404. Valores (preços, totais, faturamento) só com
 * `pedidos:valores`; dados financeiros (títulos, parcelas) só com `financeiro:ler`.
 */
type Ambiente = { Bindings: Env; Variables: { config: Configuracao; usuario: PrincipalUsuario } };
type C = Context<Ambiente>;

const CAMPOS_VALOR = [
  'preco_unitario_centavos',
  'total_centavos',
  'valor_centavos',
  'valor_relatado_centavos',
  'produto_versao',
  'preco_acordado_id',
];
const ESTADOS_PEDIDO = [
  'rascunho',
  'confirmado',
  'em_producao',
  'pronto',
  'entregue',
  'encerrado',
  'cancelado',
  'devolvido',
];
const parse = (s: unknown) => (typeof s === 'string' ? JSON.parse(s) : s);

/** Remove valores para perfis sem permissão (inclusive dentro de JSON aninhado). */
export function redigirValores<T>(v: T): T {
  if (Array.isArray(v)) return v.map(redigirValores) as T;
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([k]) => !CAMPOS_VALOR.includes(k) && !/preco|valor|centavos/i.test(k))
        .map(([k, x]) => [k, redigirValores(x)]),
    ) as T;
  return v;
}

export function registrarRotas02C(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;
  const valores = <T>(c: C, v: T): T => (pode(u(c), 'pedidos:valores') ? v : redigirValores(v));

  app.get('/api/pedidos', autenticado, permissao('pedidos:ler'), async (c) => {
    // Filtro por estado NO SERVIDOR: o total e a paginação respeitam o filtro (sem "nenhum pedido"
    // enganoso por filtrar só a primeira página).
    const estado = c.req.query('estado') ?? null;
    if (estado !== null && !ESTADOS_PEDIDO.includes(estado))
      throw new ErroCentral(400, 'ESTADO_INVALIDO');
    const pg = lerPagina(c, { padrao: 500, maximo: 500, partesDoCursor: 3 });
    const [cData, cCriado, cId] = pg.cursor ?? [null, null, null];
    const e = u(c).empresaId;
    const [r, total] = await Promise.all([
      db(c)
        .prepare(
          `SELECT * FROM pedidos WHERE empresa_id = ?1 AND (?2 IS NULL OR estado = ?2)
              AND (?3 IS NULL OR data_entrega_prevista > ?3
                   OR (data_entrega_prevista = ?3 AND (criado_em > CAST(?4 AS INTEGER) OR (criado_em = CAST(?4 AS INTEGER) AND id > ?5))))
            ORDER BY data_entrega_prevista, criado_em, id LIMIT ?6`,
        )
        .bind(e, estado, cData, cCriado, cId, pg.limite + 1)
        .all<Record<string, unknown>>(),
      db(c)
        .prepare(
          `SELECT COUNT(*) AS n FROM pedidos WHERE empresa_id = ?1 AND (?2 IS NULL OR estado = ?2)`,
        )
        .bind(e, estado)
        .first<{ n: number }>(),
    ]);
    const { itens, proximo_cursor } = fatiar(r.results, pg.limite, (p) => [
      String(p['data_entrega_prevista']),
      String(p['criado_em']),
      String(p['id']),
    ]);
    return c.json({ pedidos: itens, total: total?.n ?? 0, limite: pg.limite, proximo_cursor });
  });

  app.get('/api/pedidos/:id', autenticado, permissao('pedidos:ler'), async (c) => {
    const e = u(c).empresaId;
    const memoria = new MemoriaEmpresa(db(c), e);
    const pedido = await memoria.pedido(c.req.param('id'));
    if (!pedido) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const [itens, reservas, entregas, entregaItens, devolucoes, ocorrencias, compromissos] =
      await Promise.all([
        memoria.itensDoPedido(pedido.id),
        db(c)
          .prepare(
            `SELECT * FROM reservas_pedido WHERE empresa_id = ? AND pedido_id = ? ORDER BY criado_em, id`,
          )
          .bind(e, pedido.id)
          .all(),
        db(c)
          .prepare(
            `SELECT * FROM entregas WHERE empresa_id = ? AND pedido_id = ? ORDER BY data_efetiva, criado_em, id`,
          )
          .bind(e, pedido.id)
          .all(),
        db(c)
          .prepare(
            `SELECT ei.* FROM entrega_itens ei JOIN entregas en ON en.id = ei.entrega_id AND en.empresa_id = ei.empresa_id WHERE ei.empresa_id = ? AND en.pedido_id = ? ORDER BY ei.id`,
          )
          .bind(e, pedido.id)
          .all(),
        db(c)
          .prepare(
            `SELECT * FROM devolucoes WHERE empresa_id = ? AND pedido_id = ? ORDER BY criado_em, id`,
          )
          .bind(e, pedido.id)
          .all(),
        db(c)
          .prepare(
            `SELECT * FROM ocorrencias_entrega WHERE empresa_id = ? AND pedido_id = ? ORDER BY criado_em, id`,
          )
          .bind(e, pedido.id)
          .all<{ itens: string }>(),
        db(c)
          .prepare(
            `SELECT * FROM compromissos WHERE empresa_id = ? AND origem_tipo = 'pedido' AND origem_id = ? ORDER BY criado_em, id`,
          )
          .bind(e, pedido.id)
          .all(),
      ]);
    const faturamento = await db(c)
      .prepare(
        `SELECT COALESCE(SUM(sinal * valor_centavos), 0) AS v FROM faturamento_fatos WHERE empresa_id = ? AND pedido_id = ?`,
      )
      .bind(e, pedido.id)
      .first<{ v: number }>();
    // Situação de pagamento DERIVADA (p.21): nunca inferida da entrega; só para quem vê valores.
    const pg = await db(c)
      .prepare(
        `SELECT (SELECT COALESCE(SUM(pa.valor_centavos), 0) FROM parcelas pa WHERE pa.empresa_id = t.empresa_id AND pa.titulo_id = t.id)
                + (SELECT COALESCE(SUM(aj.valor_centavos), 0) FROM parcela_ajustes aj JOIN parcelas p2 ON p2.id = aj.parcela_id AND p2.empresa_id = aj.empresa_id WHERE aj.empresa_id = t.empresa_id AND p2.titulo_id = t.id) AS devido,
                (SELECT COALESCE(SUM(al.valor_centavos), 0) FROM alocacoes al JOIN parcelas p3 ON p3.id = al.parcela_id AND p3.empresa_id = al.empresa_id WHERE al.empresa_id = t.empresa_id AND p3.titulo_id = t.id) AS alocado,
                EXISTS (SELECT 1 FROM alocacoes ae JOIN parcelas p4 ON p4.id = ae.parcela_id AND p4.empresa_id = ae.empresa_id WHERE ae.empresa_id = t.empresa_id AND p4.titulo_id = t.id AND ae.valor_centavos < 0) AS estorno
           FROM titulos t WHERE t.empresa_id = ? AND t.origem_tipo = 'pedido' AND t.origem_id = ? AND t.natureza = 'receber'`,
      )
      .bind(e, pedido.id)
      .first<{ devido: number; alocado: number; estorno: number }>();
    const pagamento = pg
      ? situacaoPagamento({
          devidoCentavos: pg.devido,
          alocadoLiquidoCentavos: pg.alocado,
          houveEstorno: pg.estorno === 1,
        })
      : null;
    return c.json(
      valores(c, {
        ...(pode(u(c), 'pedidos:valores') && pagamento
          ? {
              situacao_pagamento: pagamento.situacao,
              excedente_centavos: pagamento.excedenteCentavos,
            }
          : {}),
        pedido,
        situacao_entrega: situacaoEntrega(itens),
        itens,
        reservas: reservas.results,
        entregas: entregas.results,
        entrega_itens: entregaItens.results,
        devolucoes: devolucoes.results,
        ocorrencias: ocorrencias.results.map((o) => ({ ...o, itens: parse(o.itens) })),
        compromissos: compromissos.results,
        faturamento_liquido_centavos: faturamento?.v ?? 0,
      }),
    );
  });

  app.get('/api/entregas/:id', autenticado, permissao('pedidos:ler'), async (c) => {
    const e = u(c).empresaId;
    const entrega = await db(c)
      .prepare(`SELECT * FROM entregas WHERE empresa_id = ? AND id = ?`)
      .bind(e, c.req.param('id'))
      .first();
    if (!entrega) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const [itens, fatos] = await Promise.all([
      db(c)
        .prepare(`SELECT * FROM entrega_itens WHERE empresa_id = ? AND entrega_id = ? ORDER BY id`)
        .bind(e, entrega.id)
        .all(),
      db(c)
        .prepare(
          `SELECT f.* FROM faturamento_fatos f JOIN entrega_itens ei ON ei.id = f.entrega_item_id AND ei.empresa_id = f.empresa_id WHERE f.empresa_id = ? AND ei.entrega_id = ? ORDER BY f.id`,
        )
        .bind(e, entrega.id)
        .all(),
    ]);
    // Sem `pedidos:valores`, nem a existência dos fatos de faturamento é exibida.
    return c.json(
      pode(u(c), 'pedidos:valores')
        ? { entrega, itens: itens.results, faturamento: fatos.results }
        : redigirValores({ entrega, itens: itens.results }),
    );
  });

  app.get('/api/ocorrencias-entrega', autenticado, permissao('pedidos:ler'), async (c) => {
    const estado = c.req.query('estado') === 'regularizada' ? 'regularizada' : 'pendente';
    const r = await db(c)
      .prepare(
        `SELECT * FROM ocorrencias_entrega WHERE empresa_id = ? AND estado = ? ORDER BY data_efetiva, criado_em, id LIMIT 500`,
      )
      .bind(u(c).empresaId, estado)
      .all<{ itens: string }>();
    return c.json(
      valores(c, { ocorrencias: r.results.map((o) => ({ ...o, itens: parse(o.itens) })) }),
    );
  });
}
