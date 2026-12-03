import { guardaCondicao } from '../db/lote';
import { auditoria } from './auditar';
import type { ContextoEstoque, InstrucoesEfeito } from './efeitos-estoque';
import type { EfeitoBanco } from './tipos';

/**
 * D11: efeitos do inventário físico. Abrir tira um retrato imutável do estoque; contar grava
 * contagens imutáveis; encerrar fecha o inventário e registra as divergências. Nenhum deles altera
 * saldo de lote: o ajuste é um movimento próprio, aprovado em separado na Central.
 */
type D = Record<string, unknown>;
const n = (v: unknown) => (v === undefined ? null : (v as string | number | null));

export function instrucoesInventario(
  c: ContextoEstoque,
  efeito: EfeitoBanco,
): InstrucoesEfeito | null {
  const { db, proposta: p, agora } = c;
  const emp = p.empresa_id;
  const d = JSON.parse(efeito.dados) as D;
  const g = (rotulo: string, sql: string, ...params: unknown[]) =>
    guardaCondicao(db, rotulo, sql, ...params);
  const audit = (acao: string, id: string, depois: unknown) =>
    auditoria(db, {
      empresaId: emp,
      agora,
      atorTipo: 'sistema',
      atorId: 'central',
      acao,
      entidade: 'inventarios',
      entidadeId: id,
      depois,
      fonte: `proposta:${p.id}`,
    });
  const aberto = (id: unknown) =>
    g(
      'inventario_aberto',
      `SELECT 1 FROM inventarios WHERE empresa_id = ? AND id = ? AND estado = 'aberto'`,
      emp,
      id,
    );

  switch (efeito.tipo) {
    case 'inventario.abrir':
      return {
        guardas: [
          g(
            'sem_inventario_aberto',
            `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM inventarios WHERE empresa_id = ? AND estado = 'aberto')`,
            emp,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO inventarios (id, empresa_id, estado, observacao, aberto_em, aberto_proposta_id) VALUES (?, ?, 'aberto', ?, ?, ?)`,
            )
            .bind(d.id, emp, n(d.observacao), agora, p.id),
          db
            .prepare(
              `INSERT INTO inventario_base (inventario_id, empresa_id, lote_id, item_tipo, insumo_id, produto_id, validade, validade_status, saldo_milesimos, reservado_milesimos)
               SELECT ?1, empresa_id, id, item_tipo, insumo_id, produto_id, validade, validade_status, saldo_milesimos, reservado_milesimos
                 FROM lotes WHERE empresa_id = ?2 AND estado <> 'descartado' AND saldo_milesimos > 0`,
            )
            .bind(d.id, emp),
          audit('inventario.aberto', d.id as string, { observacao: d.observacao ?? null }),
        ],
      };

    case 'inventario.contar': {
      const itens = (d.itens as D[]) ?? [];
      return {
        guardas: [
          aberto(d.inventarioId),
          ...itens.map((i) =>
            g(
              'lote_no_retrato',
              `SELECT 1 FROM inventario_base WHERE empresa_id = ? AND inventario_id = ? AND lote_id = ?`,
              emp,
              d.inventarioId,
              i.loteId,
            ),
          ),
          ...itens
            .filter((i) => i.versaoLoteReferencia != null)
            .map((i) =>
              g(
                'referencia_contagem_vigente',
                `SELECT 1 FROM lotes WHERE empresa_id = ? AND id = ? AND versao = ? AND saldo_milesimos = ?`,
                emp,
                i.loteId,
                i.versaoLoteReferencia,
                i.saldoReferencia,
              ),
            ),
        ],
        escritas: [
          ...itens.map((i) =>
            db
              .prepare(
                `INSERT INTO inventario_contagens (id, inventario_id, empresa_id, lote_id, numero, quantidade_milesimos, justificativa, evidencia, destino, proposta_id, criado_em, saldo_referencia_milesimos, versao_lote_referencia)
                 VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(numero), 0) + 1 FROM inventario_contagens WHERE inventario_id = ?2 AND lote_id = ?4), ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`,
              )
              .bind(
                i.id,
                d.inventarioId,
                emp,
                i.loteId,
                i.milesimos,
                n(i.justificativa),
                n(i.evidencia),
                n(i.destino),
                p.id,
                agora,
                n(i.saldoReferencia),
                n(i.versaoLoteReferencia),
              ),
          ),
          audit('inventario.contagem_registrada', d.inventarioId as string, {
            lotes: itens.length,
          }),
        ],
      };
    }

    case 'inventario.encerrar': {
      const div = (d.divergencias as D[]) ?? [];
      return {
        guardas: [
          aberto(d.inventarioId),
          // Somente a apuração da versão vigente das contagens pode encerrar o inventário.
          ...(Array.isArray(d.contagensConferidas)
            ? [
                g(
                  'contagens_do_encerramento_vigentes',
                  `WITH vistas AS (SELECT value AS id FROM json_each(?)),
                 ultimas AS (
                   SELECT id, ROW_NUMBER() OVER (PARTITION BY lote_id ORDER BY numero DESC) AS ordem
                   FROM inventario_contagens WHERE empresa_id = ? AND inventario_id = ?
                 )
                 SELECT 1 WHERE
                   (SELECT COUNT(*) FROM vistas) = (SELECT COUNT(*) FROM ultimas WHERE ordem = 1)
                   AND NOT EXISTS (
                     SELECT 1 FROM ultimas WHERE ordem = 1 AND id NOT IN (SELECT id FROM vistas)
                   )`,
                  JSON.stringify(d.contagensConferidas),
                  emp,
                  d.inventarioId,
                ),
              ]
            : []),
          // Ajustes da mesma apuração podem ser aprovados antes OU depois do encerramento.
          ...(Array.isArray(d.referenciasConferidas)
            ? [
                g(
                  'lotes_do_encerramento_vigentes',
                  `WITH refs AS (
                   SELECT json_extract(value, '$.loteId') AS lote,
                          json_extract(value, '$.versao') AS versao,
                          json_extract(value, '$.movimentoId') AS movimento
                   FROM json_each(?)
                 )
                 SELECT 1 WHERE NOT EXISTS (
                   SELECT 1 FROM refs r
                   LEFT JOIN lotes l ON l.empresa_id = ? AND l.id = r.lote
                   LEFT JOIN movimentos_estoque m ON m.empresa_id = l.empresa_id
                     AND m.id = r.movimento AND m.lote_id = r.lote
                   WHERE (l.id IS NULL OR l.versao <> r.versao) AND m.id IS NULL
                 )`,
                  JSON.stringify(d.referenciasConferidas),
                  emp,
                ),
              ]
            : []),
        ],
        escritas: [
          db
            .prepare(
              `UPDATE inventarios SET estado = 'encerrado', encerrado_em = ?, encerrado_proposta_id = ? WHERE empresa_id = ? AND id = ?`,
            )
            .bind(agora, p.id, emp, d.inventarioId),
          ...div.map((x) =>
            db
              .prepare(
                `INSERT INTO inventario_divergencias (inventario_id, empresa_id, lote_id, esperado_milesimos, contado_milesimos, diferenca_milesimos, destino, movimento_id, justificativa)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(
                d.inventarioId,
                emp,
                x.loteId,
                x.esperado,
                x.contado,
                x.diferenca,
                x.destino,
                x.movimentoId,
                x.justificativa,
              ),
          ),
          audit('inventario.encerrado', d.inventarioId as string, { divergencias: div.length }),
        ],
      };
    }
    default:
      return null;
  }
}
