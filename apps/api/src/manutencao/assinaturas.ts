import { assinaturaItens } from '@encanta/domain';

/**
 * Ressalva pré-0005 (Auditoria 007/008): preenche, de forma DETERMINÍSTICA e uma única vez,
 * a assinatura das versões de receita gravadas antes da 0005. A 0006 permite somente
 * NULL → assinatura; depois disso a assinatura é imutável. Idempotente (WHERE assinatura IS NULL).
 */
export async function preencherAssinaturas(db: D1Database, agora: number, limite = 100) {
  const versoes = await db
    .prepare(
      `SELECT id, empresa_id, rendimento_unidades FROM receita_versoes WHERE assinatura IS NULL ORDER BY empresa_id, id LIMIT ?`,
    )
    .bind(limite)
    .all<{ id: string; empresa_id: string; rendimento_unidades: number | null }>();
  let preenchidas = 0;
  for (const v of versoes.results) {
    const itens = await db
      .prepare(
        `SELECT insumo_id, quantidade_milesimos FROM receita_itens WHERE empresa_id = ? AND receita_versao_id = ? ORDER BY ordem`,
      )
      .bind(v.empresa_id, v.id)
      .all<{ insumo_id: string; quantidade_milesimos: number }>();
    const assinatura = assinaturaItens(
      itens.results.map((i) => ({
        insumoId: i.insumo_id,
        quantidadeMilesimos: BigInt(i.quantidade_milesimos),
      })),
      v.rendimento_unidades,
    );
    const r = await db.batch([
      db
        .prepare(
          `UPDATE receita_versoes SET assinatura = ? WHERE empresa_id = ? AND id = ? AND assinatura IS NULL`,
        )
        .bind(assinatura, v.empresa_id, v.id),
      // Auditoria só quando o preenchimento foi efetivo (changes() do UPDATE anterior no lote).
      db
        .prepare(
          `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, antes, depois, fonte, empresa_id)
           SELECT ?, ?, 'sistema', 'motor', 'receita_versao.assinatura_preenchida', 'receita_versoes', ?, '{"assinatura":null}', ?, 'backfill-0006', ?
            WHERE changes() = 1`,
        )
        .bind(crypto.randomUUID(), agora, v.id, JSON.stringify({ assinatura }), v.empresa_id),
    ]);
    if ((r[0]?.meta.changes ?? 0) > 0) preenchidas++;
  }
  return { preenchidas, restantes: versoes.results.length === limite };
}
