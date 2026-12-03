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

export function instrucoesInventario(c: ContextoEstoque, efeito: EfeitoBanco): InstrucoesEfeito | null {
  const { db, proposta: p, agora } = c;
  const emp = p.empresa_id;
  const d = JSON.parse(efeito.dados) as D;
  const g = (rotulo: string, sql: string, ...params: unknown[]) => guardaCondicao(db, rotulo, sql, ...params);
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
    g('inventario_aberto', `SELECT 1 FROM inventarios WHERE empresa_id = ? AND id = ? AND estado = 'aberto'`, emp, id);

  switch (efeito.tipo) {
    case 'inventario.abrir':
      return {
        guardas: [
          g('sem_inventario_aberto', `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM inventarios WHERE empresa_id = ? AND estado = 'aberto')`, emp),
        ],
        escritas: [
          db
            .prepare(`INSERT INTO inventarios (id, empresa_id, estado, observacao, aberto_em, aberto_proposta_id) VALUES (?, ?, 'aberto', ?, ?, ?)`)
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
            g('lote_no_retrato', `SELECT 1 FROM inventario_base WHERE empresa_id = ? AND inventario_id = ? AND lote_id = ?`, emp, d.inventarioId, i.loteId),
          ),
        ],
        escritas: [
          ...itens.map((i) =>
            db
              .prepare(
                `INSERT INTO inventario_contagens (id, inventario_id, empresa_id, lote_id, numero, quantidade_milesimos, justificativa, evidencia, destino, proposta_id, criado_em)
                 VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(numero), 0) + 1 FROM inventario_contagens WHERE inventario_id = ?2 AND lote_id = ?4), ?5, ?6, ?7, ?8, ?9, ?10)`,
              )
              .bind(i.id, d.inventarioId, emp, i.loteId, i.milesimos, n(i.justificativa), n(i.evidencia), n(i.destino), p.id, agora),
          ),
          audit('inventario.contagem_registrada', d.inventarioId as string, { lotes: itens.length }),
        ],
      };
    }

    case 'inventario.encerrar': {
      const div = (d.divergencias as D[]) ?? [];
      return {
        guardas: [aberto(d.inventarioId)],
        escritas: [
          db
            .prepare(`UPDATE inventarios SET estado = 'encerrado', encerrado_em = ?, encerrado_proposta_id = ? WHERE empresa_id = ? AND id = ?`)
            .bind(agora, p.id, emp, d.inventarioId),
          ...div.map((x) =>
            db
              .prepare(
                `INSERT INTO inventario_divergencias (inventario_id, empresa_id, lote_id, esperado_milesimos, contado_milesimos, diferenca_milesimos, destino, movimento_id, justificativa)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(d.inventarioId, emp, x.loteId, x.esperado, x.contado, x.diferenca, x.destino, x.movimentoId, x.justificativa),
          ),
          audit('inventario.encerrado', d.inventarioId as string, { divergencias: div.length }),
        ],
      };
    }
    default:
      return null;
  }
}
