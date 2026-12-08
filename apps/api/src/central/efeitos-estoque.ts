import { guardaCondicao } from '../db/lote';
import { auditoria, evento } from './auditar';
import type { EfeitoBanco, PropostaBanco } from './tipos';

/**
 * Efeitos da Fase 02B (compras, lotes, movimentos, reservas, produção e validade).
 * Cada efeito devolve GUARDAS PRÉVIAS (condições sobre o estado já existente) e ESCRITAS.
 * - No lote de execução: guardas + escritas, atômicos (Auditoria 008).
 * - Na revalidação de leitura: só as guardas, num lote que nada grava (RAISE(IGNORE) no
 *   sucesso, RAISE(ABORT) na falha) — a MESMA regra nos dois momentos.
 * Saldo nunca negativo (CHECK), reservado ≤ saldo (CHECK), deltas coerentes com o tipo
 * (trigger) e uso de lote só quando liberado no dia local da empresa (`hoje`).
 */
export interface ContextoEstoque {
  db: D1Database;
  proposta: PropostaBanco;
  correlacaoId: string;
  agora: number;
  /** Data local da empresa 'AAAA-MM-DD' (política de validade conservadora). */
  hoje: string;
}

export interface InstrucoesEfeito {
  guardas: D1PreparedStatement[];
  escritas: D1PreparedStatement[];
}

type D = Record<string, unknown>;
const n = (v: unknown) => (v === undefined ? null : (v as string | number | null));

/**
 * "Não aplicável" VIGENTE: embalagem classificada agora (Auditoria 009). Reclassificar o insumo
 * revoga a liberação de imediato, sem depender de Cron nem de correção dos lotes.
 */
export const SQL_NAO_APLICAVEL_VIGENTE = `EXISTS (SELECT 1 FROM insumos na WHERE na.empresa_id = lotes.empresa_id
  AND na.id = lotes.insumo_id AND na.tipo = 'embalagem' AND na.validade_aplicavel = 'nao_aplicavel')`;

/**
 * Lote liberado para uso alimentar (Auditoria 008/009). Usar sobre a tabela `lotes` SEM alias.
 * Conservação: adequada, ou não aplicável só para embalagem classificada. Validade: confirmada
 * e posterior a hoje, ou não aplicável só para embalagem classificada. Um único parâmetro (hoje).
 */
export const SQL_LOTE_LIBERADO = `lotes.estado = 'disponivel'
  AND (lotes.conservacao_status = 'adequada' OR (lotes.conservacao_status = 'nao_aplicavel' AND ${SQL_NAO_APLICAVEL_VIGENTE}))
  AND ((lotes.validade_status = 'confirmada' AND lotes.validade > ?)
       OR (lotes.validade_status = 'nao_aplicavel' AND ${SQL_NAO_APLICAVEL_VIGENTE}))`;

/** Dimensão do item do lote (insumo: a do insumo; produto acabado: unidade) igual à esperada. */
const SQL_DIMENSAO_LOTE = `((lotes.item_tipo = 'insumo' AND (SELECT di.dimensao FROM insumos di
  WHERE di.empresa_id = lotes.empresa_id AND di.id = lotes.insumo_id) = ?) OR (lotes.item_tipo = 'produto' AND ? = 'unidade'))`;

export function movimento(
  c: ContextoEstoque,
  m: {
    id: string;
    loteId: string;
    tipo: string;
    q: number;
    fisico: number;
    reservado: number;
    refTipo: string;
    refId: string;
    evidencia?: unknown;
    motivo?: unknown;
    estornoDe?: unknown;
  },
) {
  return c.db
    .prepare(
      `INSERT INTO movimentos_estoque (id, empresa_id, lote_id, tipo, quantidade_milesimos, delta_fisico, delta_reservado,
         referencia_tipo, referencia_id, evidencia, motivo, autor_id, estorno_de, proposta_id, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      m.id,
      c.proposta.empresa_id,
      m.loteId,
      m.tipo,
      m.q,
      m.fisico * m.q,
      m.reservado * m.q,
      m.refTipo,
      m.refId,
      n(m.evidencia),
      n(m.motivo),
      'central',
      n(m.estornoDe),
      c.proposta.id,
      c.agora,
    );
}

/** Atualiza saldo/reservado do lote (versão +1) e o estado esgotado/disponível/descartado. */
export function atualizarLote(
  c: ContextoEstoque,
  loteId: string,
  dFisico: number,
  dReservado: number,
  descartar = false,
) {
  return c.db
    .prepare(
      `UPDATE lotes SET saldo_milesimos = saldo_milesimos + ?1, reservado_milesimos = reservado_milesimos + ?2, versao = versao + 1,
         estado = CASE
           WHEN estado = 'descartado' THEN 'descartado'
           WHEN ?3 = 1 AND saldo_milesimos + ?1 = 0 THEN 'descartado'
           WHEN saldo_milesimos + ?1 = 0 THEN 'esgotado'
           WHEN estado = 'esgotado' AND validade_status IN ('confirmada', 'nao_aplicavel')
                AND conservacao_status IN ('adequada', 'nao_aplicavel') THEN 'disponivel'
           WHEN estado = 'esgotado' THEN 'bloqueado'
           ELSE estado END
       WHERE empresa_id = ?4 AND id = ?5`,
    )
    .bind(dFisico, dReservado, descartar ? 1 : 0, c.proposta.empresa_id, loteId);
}

export function instrucoesEstoque(
  c: ContextoEstoque,
  efeito: EfeitoBanco,
): InstrucoesEfeito | null {
  const { db, proposta: p, agora } = c;
  const emp = p.empresa_id;
  const d = JSON.parse(efeito.dados) as D;
  const audit = (acao: string, entidade: string, id: string, depois: unknown, antes?: unknown) =>
    auditoria(db, {
      empresaId: emp,
      agora,
      atorTipo: 'sistema',
      atorId: 'central',
      acao,
      entidade,
      entidadeId: id,
      depois,
      antes,
      fonte: `proposta:${p.id}`,
    });
  const ev = (tipo: string, objetoTipo: string, objetoId: string, payload: unknown) =>
    evento(db, {
      empresaId: emp,
      agora,
      tipo,
      objetoTipo,
      objetoId,
      objetoVersao: 1,
      correlacaoId: c.correlacaoId,
      causaId: p.id,
      payload,
    });

  switch (efeito.tipo as string) {
    case 'fornecedor.criar':
      return {
        guardas: [
          guardaCondicao(
            db,
            'fornecedor_inedito',
            `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM fornecedores WHERE empresa_id = ? AND (id = ? OR nome_normalizado = ?))`,
            emp,
            d.id,
            d.nomeNormalizado,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO fornecedores (id, empresa_id, nome, nome_normalizado, contato_oficial, condicoes, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(d.id, emp, d.nome, d.nomeNormalizado, n(d.contato), n(d.condicoes), p.id, agora),
          audit('fornecedor.criado', 'fornecedores', d.id as string, { nome: d.nome }),
        ],
      };

    case 'compra.registrar': {
      const itens = d.itens as {
        id: string;
        insumoId: string;
        ordem: number;
        q: number;
        dimensao: string;
        preco: number;
        loteFornecedor: string | null;
      }[];
      return {
        // Identidade (Auditoria 008): forte e fraca, excluindo só as compras conhecidas e confirmadas.
        guardas: [
          guardaCondicao(
            db,
            'compra_sem_novos_candidatos',
            `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM compras c WHERE c.empresa_id = ? AND c.id NOT IN (SELECT value FROM json_each(?)) AND (
               (? IS NOT NULL AND c.chave_nfe = ?)
               OR (c.fornecedor_id = ? AND ? IS NOT NULL AND c.numero_normalizado = ?
                   AND (? IS NULL OR c.serie_normalizada IS NULL OR c.serie_normalizada = ?))
               OR (NOT (? IS NOT NULL AND c.chave_nfe IS NOT NULL) AND c.fornecedor_id = ? AND c.data_compra = ?
                   AND ? IS NOT NULL AND c.total_centavos = ?)
               OR (? IS NOT NULL AND c.hash_documento = ?)))`,
            emp,
            JSON.stringify(d.conhecidas ?? []),
            n(d.chaveNfe),
            n(d.chaveNfe),
            d.fornecedorId,
            n(d.numero),
            n(d.numero),
            n(d.serie),
            n(d.serie),
            n(d.chaveNfe),
            d.fornecedorId,
            d.dataCompra,
            n(d.totalCentavos),
            n(d.totalCentavos),
            n(d.hash),
            n(d.hash),
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO compras (id, empresa_id, fornecedor_id, chave_nfe, numero_normalizado, serie_normalizada, data_compra, total_centavos,
                 pagamento_informado, status_pagamento, hash_documento, entrada_id, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'nao_confirmado', ?, ?, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.fornecedorId,
              n(d.chaveNfe),
              n(d.numero),
              n(d.serie),
              d.dataCompra,
              n(d.totalCentavos),
              d.pagamento ? JSON.stringify(d.pagamento) : null,
              n(d.hash),
              n(d.entradaId),
              p.id,
              agora,
            ),
          ...itens.map((i) =>
            db
              .prepare(
                `INSERT INTO compra_itens (id, empresa_id, compra_id, insumo_id, ordem, quantidade_milesimos, dimensao, preco_total_centavos, lote_fornecedor)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(
                i.id,
                emp,
                d.id,
                i.insumoId,
                i.ordem,
                i.q,
                i.dimensao,
                i.preco,
                i.loteFornecedor,
              ),
          ),
          audit('compra.registrada', 'compras', d.id as string, {
            itens: itens.length,
            status_pagamento: 'nao_confirmado',
          }),
          ev('compra.confirmada', 'compra', d.id as string, { compraId: d.id }),
        ],
      };
    }

    case 'lote.criar': {
      const m = d.movimento as {
        id: string;
        tipo: string;
        evidencia?: string;
        refTipo: string;
        refId: string;
      };
      return {
        // Classificação "não aplicável" revalidada na decisão e no lote atômico (Auditoria 009).
        guardas:
          d.validadeStatus === 'nao_aplicavel' || d.conservacaoStatus === 'nao_aplicavel'
            ? [
                guardaCondicao(
                  db,
                  'lote_nao_aplicavel_classificado',
                  `SELECT 1 FROM insumos WHERE empresa_id = ? AND id = ? AND tipo = 'embalagem' AND validade_aplicavel = 'nao_aplicavel'`,
                  emp,
                  n(d.insumoId),
                ),
              ]
            : [],
        escritas: [
          db
            .prepare(
              `INSERT INTO lotes (id, empresa_id, item_tipo, insumo_id, produto_id, origem_tipo, compra_item_id, producao_id, fabricado_em,
                 validade, validade_status, conservacao, conservacao_status, alergenicos, estado, saldo_milesimos, reservado_milesimos,
                 versao, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.itemTipo,
              n(d.insumoId),
              n(d.produtoId),
              d.origem,
              n(d.compraItemId),
              n(d.producaoId),
              n(d.fabricadoEm),
              n(d.validade),
              d.validadeStatus,
              n(d.conservacao),
              d.conservacaoStatus,
              d.alergenicos ? JSON.stringify(d.alergenicos) : null,
              d.estado,
              d.q,
              p.id,
              agora,
            ),
          movimento(c, {
            id: m.id,
            loteId: d.id as string,
            tipo: m.tipo,
            q: d.q as number,
            fisico: 1,
            reservado: 0,
            refTipo: m.refTipo,
            refId: m.refId,
            evidencia: m.evidencia,
          }),
          audit('lote.criado', 'lotes', d.id as string, {
            estado: d.estado,
            validade_status: d.validadeStatus,
            conservacao_status: d.conservacaoStatus,
          }),
        ],
      };
    }

    case 'movimento.registrar': {
      const saida = ['perda', 'descarte', 'ajuste_negativo', 'estorno_saida'].includes(
        d.tipo as string,
      );
      const sinal = saida ? -1 : 1;
      const inventario = d.referenciaInventario as
        | { inventarioId: string; contagemId: string }
        | undefined;
      return {
        guardas: [
          guardaCondicao(
            db,
            'movimento_lote_possivel',
            // Versão esperada (Auditoria 009): a mesma guarda roda na decisão e no lote atômico.
            `SELECT 1 FROM lotes WHERE empresa_id = ? AND id = ? AND versao = ? AND estado <> 'descartado'
               AND (? = 0 OR saldo_milesimos - reservado_milesimos >= ?) AND ${SQL_DIMENSAO_LOTE}`,
            emp,
            d.loteId,
            n(d.versaoEsperada),
            saida ? 1 : 0,
            d.q,
            n(d.dimensao),
            n(d.dimensao),
          ),
          ...(inventario
            ? [
                guardaCondicao(
                  db,
                  'contagem_do_ajuste_vigente',
                  `SELECT CASE WHEN id = ? THEN 1 END FROM inventario_contagens
                  WHERE empresa_id = ? AND inventario_id = ? AND lote_id = ?
                  ORDER BY numero DESC LIMIT 1`,
                  inventario.contagemId,
                  emp,
                  inventario.inventarioId,
                  d.loteId,
                ),
              ]
            : []),
          ...(d.estornoDe
            ? [
                guardaCondicao(
                  db,
                  'estorno_unico',
                  `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM movimentos_estoque WHERE empresa_id = ? AND estorno_de = ?)`,
                  emp,
                  d.estornoDe,
                ),
              ]
            : []),
        ],
        escritas: [
          movimento(c, {
            id: d.id as string,
            loteId: d.loteId as string,
            tipo: d.tipo as string,
            q: d.q as number,
            fisico: sinal,
            reservado: 0,
            refTipo: d.estornoDe ? 'estorno' : 'ajuste',
            refId: (d.estornoDe as string) ?? (d.id as string),
            evidencia: d.evidencia,
            motivo: d.motivo,
            estornoDe: d.estornoDe,
          }),
          atualizarLote(c, d.loteId as string, sinal * (d.q as number), 0, d.tipo === 'descarte'),
          audit(`estoque.${d.tipo as string}`, 'movimentos_estoque', d.id as string, {
            lote: d.loteId,
            quantidade: d.q,
            motivo: d.motivo,
          }),
        ],
      };
    }

    case 'reserva.criar':
      return {
        guardas: [
          guardaCondicao(
            db,
            'reserva_lote_liberado',
            `SELECT 1 FROM lotes WHERE empresa_id = ? AND id = ? AND versao = ? AND ${SQL_LOTE_LIBERADO} AND saldo_milesimos - reservado_milesimos >= ?`,
            emp,
            d.loteId,
            n(d.versaoEsperada),
            c.hoje,
            d.q,
          ),
          guardaCondicao(
            db,
            'reserva_producao_planejada',
            `SELECT 1 FROM producoes WHERE empresa_id = ? AND id = ? AND estado = 'planejada'`,
            emp,
            d.producaoId,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO reservas (id, empresa_id, lote_id, producao_id, quantidade_milesimos, restante_milesimos, estado, versao, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, 'ativa', 1, ?, ?)`,
            )
            .bind(d.id, emp, d.loteId, d.producaoId, d.q, d.q, p.id, agora),
          movimento(c, {
            id: d.movimentoId as string,
            loteId: d.loteId as string,
            tipo: 'reserva',
            q: d.q as number,
            fisico: 0,
            reservado: 1,
            refTipo: 'reserva',
            refId: d.id as string,
          }),
          atualizarLote(c, d.loteId as string, 0, d.q as number),
          audit('reserva.criada', 'reservas', d.id as string, {
            lote: d.loteId,
            producao: d.producaoId,
            quantidade: d.q,
          }),
        ],
      };

    case 'reserva.liberar':
      return {
        guardas: [
          guardaCondicao(
            db,
            'reserva_ativa',
            `SELECT 1 FROM reservas WHERE empresa_id = ? AND id = ? AND estado = 'ativa' AND restante_milesimos = ? AND versao = ?`,
            emp,
            d.reservaId,
            d.restante,
            d.versaoEsperada,
          ),
        ],
        escritas: [
          movimento(c, {
            id: d.movimentoId as string,
            loteId: d.loteId as string,
            tipo: 'liberacao_reserva',
            q: d.restante as number,
            fisico: 0,
            reservado: -1,
            refTipo: 'reserva',
            refId: d.reservaId as string,
            motivo: d.motivo,
          }),
          atualizarLote(c, d.loteId as string, 0, -(d.restante as number)),
          db
            .prepare(
              `UPDATE reservas SET restante_milesimos = 0, estado = 'liberada', versao = versao + 1 WHERE empresa_id = ? AND id = ?`,
            )
            .bind(emp, d.reservaId),
          audit('reserva.liberada', 'reservas', d.reservaId as string, {
            quantidade: d.restante,
            motivo: d.motivo,
          }),
        ],
      };

    case 'producao.planejar':
      return {
        guardas: [
          guardaCondicao(
            db,
            'producao_versao_vigente',
            `SELECT 1 FROM receita_versoes WHERE empresa_id = ? AND id = ? AND status = 'vigente'`,
            emp,
            d.receitaVersaoId,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO producoes (id, empresa_id, receita_versao_id, produto_id, unidades_planejadas, data_planejada, estado, versao, proposta_planejamento_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, 'planejada', 1, ?, ?)`,
            )
            .bind(d.id, emp, d.receitaVersaoId, n(d.produtoId), d.unidades, d.data, p.id, agora),
          audit('producao.planejada', 'producoes', d.id as string, {
            unidades: d.unidades,
            data: d.data,
            movimenta_estoque: false,
          }),
        ],
      };

    case 'producao.realizar': {
      const consumos = d.consumos as {
        loteVersao?: number;
        movimentoId: string;
        consumoId: string;
        loteId: string;
        insumoId: string;
        q: number;
        reservaId: string | null;
      }[];
      const reservas = d.reservas as {
        reservaId: string;
        loteId: string;
        restante: number;
        versao: number;
        consumido: number;
        liberacaoMovId: string;
      }[];
      const lote = d.loteProduto as D & { id: string; movimentoId: string; q: number };
      const guardas: D1PreparedStatement[] = [];
      if (d.planejada)
        guardas.push(
          guardaCondicao(
            db,
            'producao_planejada',
            `SELECT 1 FROM producoes WHERE empresa_id = ? AND id = ? AND estado = 'planejada' AND versao = ?`,
            emp,
            d.producaoId,
            d.versaoEsperada,
          ),
        );
      for (const r of reservas)
        guardas.push(
          guardaCondicao(
            db,
            'reserva_propria_ativa',
            `SELECT 1 FROM reservas WHERE empresa_id = ? AND id = ? AND producao_id = ? AND estado = 'ativa' AND restante_milesimos = ? AND versao = ?`,
            emp,
            r.reservaId,
            d.producaoId,
            r.restante,
            r.versao,
          ),
        );
      // Lotes efetivamente usados: liberados HOJE e com quantidade disponível (fora de reservas alheias).
      const porLote = new Map<string, { livre: number }>();
      for (const k of consumos)
        if (!k.reservaId)
          porLote.set(k.loteId, { livre: (porLote.get(k.loteId)?.livre ?? 0) + k.q });
      for (const k of new Set(consumos.map((x) => x.loteId)))
        guardas.push(
          guardaCondicao(
            db,
            'consumo_lote_liberado',
            // Versão do lote no momento da proposta: qualquer mudança invalida (Auditoria 009).
            `SELECT 1 FROM lotes WHERE empresa_id = ? AND id = ? AND versao = ? AND ${SQL_LOTE_LIBERADO} AND saldo_milesimos - reservado_milesimos >= ?`,
            emp,
            k,
            n(consumos.find((x) => x.loteId === k)?.loteVersao),
            c.hoje,
            porLote.get(k)?.livre ?? 0,
          ),
        );
      const escritas: D1PreparedStatement[] = [
        d.planejada
          ? db
              .prepare(
                `UPDATE producoes SET estado = 'realizada', unidades_produzidas = ?, perdas_unidades = ?, evidencia = ?, lote_produto_id = ?, versao = versao + 1, proposta_realizacao_id = ?, realizada_em = ? WHERE empresa_id = ? AND id = ?`,
              )
              .bind(d.unidades, n(d.perdas), d.evidencia, lote.id, p.id, agora, emp, d.producaoId)
          : db
              .prepare(
                `INSERT INTO producoes (id, empresa_id, receita_versao_id, produto_id, estado, unidades_produzidas, perdas_unidades, evidencia, lote_produto_id, versao, proposta_realizacao_id, criado_em, realizada_em) VALUES (?, ?, ?, ?, 'realizada', ?, ?, ?, ?, 1, ?, ?, ?)`,
              )
              .bind(
                d.producaoId,
                emp,
                d.receitaVersaoId,
                d.produtoId,
                d.unidades,
                n(d.perdas),
                d.evidencia,
                lote.id,
                p.id,
                agora,
                agora,
              ),
      ];
      for (const k of consumos) {
        const reservado = k.reservaId !== null;
        escritas.push(
          movimento(c, {
            id: k.movimentoId,
            loteId: k.loteId,
            tipo: reservado ? 'consumo_producao_reservado' : 'consumo_producao',
            q: k.q,
            fisico: -1,
            reservado: reservado ? -1 : 0,
            refTipo: 'producao',
            refId: d.producaoId as string,
          }),
          atualizarLote(c, k.loteId, -k.q, reservado ? -k.q : 0),
          db
            .prepare(
              `INSERT INTO producao_consumos (id, empresa_id, producao_id, insumo_id, lote_id, quantidade_milesimos, movimento_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(k.consumoId, emp, d.producaoId, k.insumoId, k.loteId, k.q, k.movimentoId),
        );
      }
      // Reservas próprias: o que não foi consumido é liberado no MESMO lote atômico.
      for (const r of reservas) {
        const sobra = r.restante - r.consumido;
        if (sobra > 0)
          escritas.push(
            movimento(c, {
              id: r.liberacaoMovId,
              loteId: r.loteId,
              tipo: 'liberacao_reserva',
              q: sobra,
              fisico: 0,
              reservado: -1,
              refTipo: 'producao',
              refId: d.producaoId as string,
            }),
            atualizarLote(c, r.loteId, 0, -sobra),
          );
        escritas.push(
          db
            .prepare(
              `UPDATE reservas SET restante_milesimos = 0, estado = ?, versao = versao + 1 WHERE empresa_id = ? AND id = ?`,
            )
            .bind(r.consumido > 0 ? 'consumida' : 'liberada', emp, r.reservaId),
        );
      }
      if (lote.q > 0)
        escritas.push(
          db
            .prepare(
              `INSERT INTO lotes (id, empresa_id, item_tipo, produto_id, origem_tipo, producao_id, fabricado_em, validade, validade_status, conservacao,
                 conservacao_status, alergenicos, estado, saldo_milesimos, reservado_milesimos, versao, proposta_id, criado_em)
               VALUES (?, ?, 'produto', ?, 'producao', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
            )
            .bind(
              lote.id,
              emp,
              d.produtoId,
              d.producaoId,
              d.dataFabricacao,
              n(lote.validade),
              lote.validadeStatus,
              n(lote.conservacao),
              lote.conservacaoStatus,
              JSON.stringify(lote.alergenicos),
              lote.estado,
              lote.q,
              p.id,
              agora,
            ),
          movimento(c, {
            id: lote.movimentoId,
            loteId: lote.id,
            tipo: 'entrada_producao',
            q: lote.q,
            fisico: 1,
            reservado: 0,
            refTipo: 'producao',
            refId: d.producaoId as string,
          }),
        );
      escritas.push(
        audit('producao.realizada', 'producoes', d.producaoId as string, {
          unidades: d.unidades,
          perdas: d.perdas,
          lotes_consumidos: consumos.map((k) => k.loteId),
          lote_produto: lote.id,
        }),
        ev('producao.realizada', 'producao', d.producaoId as string, {
          producaoId: d.producaoId,
          receitaVersaoId: d.receitaVersaoId,
        }),
      );
      return { guardas, escritas };
    }

    case 'lote.confirmar':
      return {
        guardas: [
          guardaCondicao(
            db,
            'lote_versao',
            `SELECT 1 FROM lotes WHERE empresa_id = ? AND id = ? AND versao = ? AND estado <> 'descartado'`,
            emp,
            d.loteId,
            d.versaoEsperada,
          ),
          ...(d.validadeStatus === 'nao_aplicavel'
            ? [
                guardaCondicao(
                  db,
                  'validade_nao_aplicavel_classificada',
                  `SELECT 1 FROM lotes WHERE lotes.empresa_id = ? AND lotes.id = ? AND ${SQL_NAO_APLICAVEL_VIGENTE}`,
                  emp,
                  d.loteId,
                ),
              ]
            : []),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO lote_confirmacoes (id, empresa_id, lote_id, versao_lote, validade_anterior, validade_nova, validade_status_novo, conservacao_nova,
                 conservacao_status_novo, evidencia, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, (SELECT validade FROM lotes WHERE empresa_id = ? AND id = ?), ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              d.confirmacaoId,
              emp,
              d.loteId,
              (d.versaoEsperada as number) + 1,
              emp,
              d.loteId,
              n(d.validade),
              d.validadeStatus,
              n(d.conservacao),
              d.conservacaoStatus,
              d.evidencia,
              p.id,
              agora,
            ),
          db
            .prepare(
              `UPDATE lotes SET validade = ?, validade_status = ?, conservacao = COALESCE(?, conservacao), conservacao_status = ?, versao = versao + 1,
                 estado = CASE WHEN estado IN ('disponivel', 'bloqueado')
                   THEN (CASE WHEN ? IN ('confirmada', 'nao_aplicavel') AND ? IN ('adequada', 'nao_aplicavel') THEN 'disponivel' ELSE 'bloqueado' END)
                   ELSE estado END
               WHERE empresa_id = ? AND id = ?`,
            )
            .bind(
              n(d.validade),
              d.validadeStatus,
              n(d.conservacao),
              d.conservacaoStatus,
              d.validadeStatus,
              d.conservacaoStatus,
              emp,
              d.loteId,
            ),
          audit('lote.confirmado', 'lotes', d.loteId as string, {
            validade: d.validade,
            validade_status: d.validadeStatus,
            conservacao_status: d.conservacaoStatus,
            evidencia: d.evidencia,
          }),
        ],
      };

    case 'insumo.parametros':
      return {
        guardas: [
          guardaCondicao(
            db,
            'insumo_versao',
            // "Não aplicável" só para embalagem (Auditoria 009): nunca para alimento.
            `SELECT 1 FROM insumos WHERE empresa_id = ? AND id = ? AND versao = ? AND (? IS NOT 'nao_aplicavel' OR tipo = 'embalagem')`,
            emp,
            d.insumoId,
            d.versaoEsperada,
            n(d.validadeAplicavel),
          ),
        ],
        escritas: [
          db
            .prepare(
              `UPDATE insumos SET validade_aplicavel = COALESCE(?, validade_aplicavel), estoque_minimo_milesimos = COALESCE(?, estoque_minimo_milesimos),
                 alergenicos = COALESCE(?, alergenicos), alergenicos_qualidade = CASE WHEN ? IS NOT NULL THEN 'confirmado' ELSE alergenicos_qualidade END,
                 versao = versao + 1
               WHERE empresa_id = ? AND id = ?`,
            )
            .bind(
              n(d.validadeAplicavel),
              n(d.estoqueMinimo),
              d.alergenicos ? JSON.stringify(d.alergenicos) : null,
              d.alergenicos ? 1 : null,
              emp,
              d.insumoId,
            ),
          audit(
            'insumo.parametros',
            'insumos',
            d.insumoId as string,
            {
              validade_aplicavel: d.validadeAplicavel,
              estoque_minimo: d.estoqueMinimo,
              alergenicos: d.alergenicos,
            },
            d.antes,
          ),
        ],
      };

    default:
      return null;
  }
}
