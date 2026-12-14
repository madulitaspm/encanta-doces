import { avaliarLote } from '@encanta/domain';
import type { Context, Hono, MiddlewareHandler } from 'hono';
import type { Configuracao, Env } from '../config';
import { pode, type Permissao, type PrincipalUsuario } from '../auth/rbac';
import { hojeDaEmpresa } from '../central/consultas';
import { ErroCentral } from '../central/tipos';
import { loteDominio } from '../guardioes/estoque';
import { COLUNAS_LOTE, type LoteMemoria } from '../memoria/memoria';

/**
 * Rotas de LEITURA da Fase 02B (sem escrita: tudo passa pela Central). Empresa do contexto
 * autenticado; IDs de outra empresa → 404. O estado de uso de cada lote é calculado AGORA
 * pelo domínio (dia local da empresa), sem depender do Cron. Dados de pagamento só com
 * `financeiro:ler` (o perfil de produção não os vê).
 */
type Ambiente = { Bindings: Env; Variables: { config: Configuracao; usuario: PrincipalUsuario } };
type C = Context<Ambiente>;

const parse = (s: unknown) => (typeof s === 'string' ? JSON.parse(s) : s);

function comUso(l: LoteMemoria, hoje: string) {
  const livre = l.saldo_milesimos - l.reservado_milesimos;
  const a = avaliarLote(loteDominio(l, livre), hoje);
  return {
    ...l,
    alergenicos: parse(l.alergenicos),
    disponivel_milesimos: livre,
    uso: { hoje, pode_usar: a.podeOfertar, pode_reservar: a.podeReservar, motivos: a.motivos },
  };
}

export function registrarRotas02B(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
  relogio: () => number,
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;
  const hoje = (c: C) => hojeDaEmpresa(db(c), u(c).empresaId, relogio());

  // ---------- estoque ----------
  app.get('/api/estoque', autenticado, permissao('estoque:ler'), async (c) => {
    const h = await hoje(c);
    const lotes = await db(c)
      .prepare(
        `SELECT ${COLUNAS_LOTE} FROM lotes WHERE empresa_id = ? AND saldo_milesimos > 0 ORDER BY item_tipo, id`,
      )
      .bind(u(c).empresaId)
      .all<LoteMemoria>();
    const resumo = new Map<string, Record<string, number | string>>();
    for (const l of lotes.results.map((x) => comUso(x, h))) {
      const k = `${l.item_tipo}:${l.insumo_id ?? l.produto_id}`;
      const r = resumo.get(k) ?? {
        item_tipo: l.item_tipo,
        item_id: (l.insumo_id ?? l.produto_id)!,
        fisico_milesimos: 0,
        reservado_milesimos: 0,
        liberado_milesimos: 0,
        bloqueado_milesimos: 0,
      };
      (r.fisico_milesimos as number) += l.saldo_milesimos;
      (r.reservado_milesimos as number) += l.reservado_milesimos;
      if (l.uso.pode_usar) (r.liberado_milesimos as number) += l.disponivel_milesimos;
      else (r.bloqueado_milesimos as number) += l.disponivel_milesimos;
      resumo.set(k, r);
    }
    // Grimorium G3: ingredientes já confirmados em produções EM EXECUÇÃO (derivado, sem escrita).
    // Não é reserva de lote nem baixa: a baixa definitiva continua só pela proposta aprovada.
    const emExec = await db(c)
      .prepare(
        `SELECT i.insumo_id AS insumo_id,
                SUM(COALESCE(i.quantidade_usada_milesimos, i.quantidade_prevista_milesimos)) AS total
           FROM producao_execucao_itens i
           JOIN producao_execucoes e ON e.id = i.execucao_id AND e.empresa_id = i.empresa_id
          WHERE i.empresa_id = ? AND i.tipo = 'ingrediente' AND i.confirmado = 1
            AND e.estado IN ('em_andamento', 'pausada')
          GROUP BY i.insumo_id`,
      )
      .bind(u(c).empresaId)
      .all<{ insumo_id: string; total: number }>();
    const mapaExec = new Map(emExec.results.map((x) => [x.insumo_id, x.total]));
    const itens = [...resumo.values()].map((r) => ({
      ...r,
      em_execucao_milesimos: r.item_tipo === 'insumo' ? (mapaExec.get(String(r.item_id)) ?? 0) : 0,
    }));
    return c.json({ hoje: h, itens });
  });

  app.get('/api/estoque/lotes', autenticado, permissao('estoque:ler'), async (c) => {
    const h = await hoje(c);
    const r = await db(c)
      .prepare(
        `SELECT ${COLUNAS_LOTE} FROM lotes WHERE empresa_id = ? AND (?2 IS NULL OR insumo_id = ?2) AND (?3 IS NULL OR produto_id = ?3)
          ORDER BY item_tipo, validade IS NULL, validade, id LIMIT 500`,
      )
      .bind(u(c).empresaId, c.req.query('insumo_id') ?? null, c.req.query('produto_id') ?? null)
      .all<LoteMemoria>();
    return c.json({ hoje: h, lotes: r.results.map((l) => comUso(l, h)) });
  });

  app.get('/api/estoque/lotes/:id', autenticado, permissao('estoque:ler'), async (c) => {
    const e = u(c).empresaId;
    const l = await db(c)
      .prepare(`SELECT ${COLUNAS_LOTE} FROM lotes WHERE empresa_id = ? AND id = ?`)
      .bind(e, c.req.param('id'))
      .first<LoteMemoria>();
    if (!l) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const [movs, conf, origem, destinos] = await Promise.all([
      db(c)
        .prepare(
          `SELECT * FROM movimentos_estoque WHERE empresa_id = ? AND lote_id = ? ORDER BY criado_em, id`,
        )
        .bind(e, l.id)
        .all(),
      db(c)
        .prepare(
          `SELECT * FROM lote_confirmacoes WHERE empresa_id = ? AND lote_id = ? ORDER BY versao_lote`,
        )
        .bind(e, l.id)
        .all(),
      // Rastreabilidade: lote acabado → lotes consumidos na produção que o gerou.
      db(c)
        .prepare(
          `SELECT pc.* FROM producao_consumos pc JOIN producoes p ON p.id = pc.producao_id AND p.empresa_id = pc.empresa_id
            WHERE pc.empresa_id = ? AND p.lote_produto_id = ? ORDER BY pc.id`,
        )
        .bind(e, l.id)
        .all(),
      // E o inverso: produções que consumiram este lote.
      db(c)
        .prepare(`SELECT * FROM producao_consumos WHERE empresa_id = ? AND lote_id = ? ORDER BY id`)
        .bind(e, l.id)
        .all(),
    ]);
    return c.json({
      lote: comUso(l, await hoje(c)),
      movimentos: movs.results,
      confirmacoes: conf.results,
      consumos_de_origem: origem.results,
      consumido_em: destinos.results,
    });
  });

  app.get('/api/estoque/movimentos', autenticado, permissao('estoque:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT * FROM movimentos_estoque WHERE empresa_id = ? AND (?2 IS NULL OR lote_id = ?2) ORDER BY criado_em DESC, id LIMIT 500`,
      )
      .bind(u(c).empresaId, c.req.query('lote_id') ?? null)
      .all();
    return c.json({ movimentos: r.results });
  });

  // ---------- compras e fornecedores ----------
  const colunasCompra = (c: C) =>
    `id, fornecedor_id, chave_nfe, numero_normalizado, serie_normalizada, data_compra, total_centavos, entrada_id, proposta_id, criado_em` +
    (pode(u(c), 'financeiro:ler') ? ', pagamento_informado, status_pagamento' : '');

  app.get('/api/compras', autenticado, permissao('compras:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT ${colunasCompra(c)} FROM compras WHERE empresa_id = ? ORDER BY data_compra DESC, id LIMIT 200`,
      )
      .bind(u(c).empresaId)
      .all();
    return c.json({
      compras: r.results.map((x) =>
        'pagamento_informado' in x
          ? { ...x, pagamento_informado: parse(x.pagamento_informado) }
          : x,
      ),
    });
  });

  app.get('/api/compras/:id', autenticado, permissao('compras:ler'), async (c) => {
    const e = u(c).empresaId;
    const compra = await db(c)
      .prepare(`SELECT ${colunasCompra(c)} FROM compras WHERE empresa_id = ? AND id = ?`)
      .bind(e, c.req.param('id'))
      .first();
    if (!compra) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const itens = await db(c)
      .prepare(
        `SELECT ci.*, (SELECT id FROM lotes l WHERE l.empresa_id = ci.empresa_id AND l.compra_item_id = ci.id) AS lote_id,
                (SELECT id FROM precos_insumo p WHERE p.empresa_id = ci.empresa_id AND p.compra_item_id = ci.id) AS preco_insumo_id
           FROM compra_itens ci WHERE ci.empresa_id = ? AND ci.compra_id = ? ORDER BY ci.ordem`,
      )
      .bind(e, compra.id)
      .all();
    return c.json({
      compra:
        'pagamento_informado' in compra
          ? { ...compra, pagamento_informado: parse(compra.pagamento_informado) }
          : compra,
      itens: itens.results,
    });
  });

  app.get('/api/fornecedores', autenticado, permissao('compras:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT id, nome, contato_oficial, condicoes, criado_em FROM fornecedores WHERE empresa_id = ? ORDER BY nome_normalizado LIMIT 500`,
      )
      .bind(u(c).empresaId)
      .all();
    return c.json({ fornecedores: r.results });
  });

  // ---------- produção ----------
  app.get('/api/producoes', autenticado, permissao('producao:ler'), async (c) => {
    const r = await db(c)
      .prepare(`SELECT * FROM producoes WHERE empresa_id = ? ORDER BY criado_em DESC, id LIMIT 200`)
      .bind(u(c).empresaId)
      .all();
    return c.json({ producoes: r.results });
  });

  app.get('/api/producoes/:id', autenticado, permissao('producao:ler'), async (c) => {
    const e = u(c).empresaId;
    const p = await db(c)
      .prepare(`SELECT * FROM producoes WHERE empresa_id = ? AND id = ?`)
      .bind(e, c.req.param('id'))
      .first();
    if (!p) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const [consumos, reservas] = await Promise.all([
      db(c)
        .prepare(
          `SELECT * FROM producao_consumos WHERE empresa_id = ? AND producao_id = ? ORDER BY id`,
        )
        .bind(e, p.id)
        .all(),
      db(c)
        .prepare(`SELECT * FROM reservas WHERE empresa_id = ? AND producao_id = ? ORDER BY id`)
        .bind(e, p.id)
        .all(),
    ]);
    return c.json({ producao: p, consumos: consumos.results, reservas: reservas.results });
  });

  // ---------- alertas ----------
  app.get('/api/alertas', autenticado, permissao('alertas:ler'), async (c) => {
    const estado = c.req.query('estado') === 'resolvido' ? 'resolvido' : 'aberto';
    const r = await db(c)
      .prepare(
        `SELECT * FROM alertas WHERE empresa_id = ? AND estado = ? ORDER BY dominio, criado_em, id LIMIT 500`,
      )
      .bind(u(c).empresaId, estado)
      .all<{ detalhes: string }>();
    return c.json({ alertas: r.results.map((a) => ({ ...a, detalhes: parse(a.detalhes) })) });
  });
}
