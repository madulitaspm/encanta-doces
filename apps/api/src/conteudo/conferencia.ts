import type { D1Database } from '@cloudflare/workers-types';
import { registrosDeMetricas, somar } from './metricas';

/**
 * D09 — conferência de campanhas × metas × resultados informados. Cálculo do servidor, sem IA.
 * Nunca atribui vendas à campanha: conversões são só as informadas à mão com evidência própria;
 * campo não informado não vira zero. Cada campanha recebe "sinais" (o que conferir), não notas.
 */
export interface ConferenciaCampanha {
  campanha_id: string;
  titulo: string;
  data_prevista: string | null;
  meta: { id: string; nome: string; status: string; inicio: string; fim: string } | null;
  metricas: { registros: number; conversoes: number | null; conversoes_informadas_em: number };
  sinais: string[];
  atribuicao_de_vendas: 'nao_calculada';
}

interface LinhaCampanha {
  id: string;
  titulo: string;
  data_prevista: string | null;
  status: string;
  meta_id: string | null;
}
interface LinhaMeta {
  id: string;
  nome: string;
  status: string;
  inicio: string;
  fim: string;
}

export async function conferirCampanhas(
  db: D1Database,
  empresaId: string,
): Promise<ConferenciaCampanha[]> {
  const camps = (
    await db
      .prepare(
        `SELECT id, titulo, data_prevista, status, meta_id FROM conteudos
          WHERE empresa_id = ? AND categoria = 'campanha' ORDER BY data_prevista IS NULL, data_prevista, titulo LIMIT 200`,
      )
      .bind(empresaId)
      .all<LinhaCampanha>()
  ).results;
  const metas = new Map(
    (
      await db
        .prepare(`SELECT id, nome, status, inicio, fim FROM metas WHERE empresa_id = ? LIMIT 500`)
        .bind(empresaId)
        .all<LinhaMeta>()
    ).results.map((m) => [m.id, m]),
  );
  const todos = await registrosDeMetricas(db, empresaId, {});
  return camps.map((c) => {
    const regs = todos.filter((r) => r.campanha_id === c.id);
    const t = somar(regs);
    const meta = c.meta_id ? (metas.get(c.meta_id) ?? null) : null;
    const sinais: string[] = [];
    if (!c.meta_id) sinais.push('Sem meta ligada: não dá para conferir o objetivo da campanha.');
    else if (!meta) sinais.push('A meta ligada não foi encontrada.');
    else {
      if (meta.status !== 'ativa')
        sinais.push(
          `A meta ligada está ${meta.status === 'encerrada' ? 'encerrada' : 'cancelada'}.`,
        );
      if (c.data_prevista && (c.data_prevista < meta.inicio || c.data_prevista > meta.fim))
        sinais.push('A data da campanha está fora do período da meta.');
    }
    if (regs.length === 0) sinais.push('Nenhum resultado informado para esta campanha ainda.');
    if (regs.some((r) => r.conversoes !== null && !r.evidencia_conversoes))
      sinais.push('Há conversões informadas sem evidência: não devem ser usadas.');
    if (t.informado_em.conversoes === 0 && regs.length > 0)
      sinais.push('Conversões não informadas (não significa zero).');
    return {
      campanha_id: c.id,
      titulo: c.titulo,
      data_prevista: c.data_prevista,
      meta,
      metricas: {
        registros: regs.length,
        conversoes: t.total.conversoes,
        conversoes_informadas_em: t.informado_em.conversoes,
      },
      sinais,
      atribuicao_de_vendas: 'nao_calculada' as const,
    };
  });
}
