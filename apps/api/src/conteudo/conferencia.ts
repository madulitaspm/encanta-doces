import type { D1Database } from '@cloudflare/workers-types';
import { CAMPANHA_DA_METRICA, CONVERSAO_COM_EVIDENCIA, METRICA_VIGENTE } from './metricas';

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
  meta_id: string | null;
  meta_nome: string | null;
  meta_status: string | null;
  meta_inicio: string | null;
  meta_fim: string | null;
  registros: number;
  conversoes: number | null;
  conversoes_informadas_em: number;
  conversoes_sem_evidencia: number;
}
export async function conferirCampanhas(
  db: D1Database,
  empresaId: string,
): Promise<ConferenciaCampanha[]> {
  const camps = await db
    .prepare(
      `WITH campanhas AS (
         SELECT id, empresa_id, titulo, data_prevista, meta_id
           FROM conteudos WHERE empresa_id = ? AND categoria = 'campanha'
          ORDER BY data_prevista IS NULL, data_prevista, titulo, id LIMIT 200
       ),
       resultados AS (
         SELECT ${CAMPANHA_DA_METRICA} AS campanha_id, COUNT(*) AS registros,
                SUM(${CONVERSAO_COM_EVIDENCIA}) AS conversoes,
                COUNT(${CONVERSAO_COM_EVIDENCIA}) AS conversoes_informadas_em,
                COUNT(m.conversoes) - COUNT(${CONVERSAO_COM_EVIDENCIA}) AS conversoes_sem_evidencia
           FROM metricas_conteudo m
           JOIN conteudos c ON c.empresa_id = m.empresa_id AND c.id = m.conteudo_id
           JOIN campanhas ca ON ca.empresa_id = m.empresa_id AND ca.id = (${CAMPANHA_DA_METRICA})
          WHERE ${METRICA_VIGENTE}
          GROUP BY ca.id
       )
       SELECT ca.id, ca.titulo, ca.data_prevista, ca.meta_id, me.nome AS meta_nome,
              me.status AS meta_status, me.inicio AS meta_inicio, me.fim AS meta_fim,
              COALESCE(r.registros, 0) AS registros, r.conversoes,
              COALESCE(r.conversoes_informadas_em, 0) AS conversoes_informadas_em,
              COALESCE(r.conversoes_sem_evidencia, 0) AS conversoes_sem_evidencia
         FROM campanhas ca
         LEFT JOIN metas me ON me.empresa_id = ca.empresa_id AND me.id = ca.meta_id
         LEFT JOIN resultados r ON r.campanha_id = ca.id
        ORDER BY ca.data_prevista IS NULL, ca.data_prevista, ca.titulo, ca.id`,
    )
    .bind(empresaId)
    .all<LinhaCampanha>();
  return camps.results.map((c) => {
    const meta =
      c.meta_id && c.meta_nome !== null
        ? {
            id: c.meta_id,
            nome: c.meta_nome,
            status: c.meta_status!,
            inicio: c.meta_inicio!,
            fim: c.meta_fim!,
          }
        : null;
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
    if (c.registros === 0) sinais.push('Nenhum resultado informado para esta campanha ainda.');
    if (c.conversoes_sem_evidencia > 0)
      sinais.push('Há conversões informadas sem evidência: não devem ser usadas.');
    if (c.conversoes_informadas_em === 0 && c.registros > 0)
      sinais.push('Conversões não informadas (não significa zero).');
    return {
      campanha_id: c.id,
      titulo: c.titulo,
      data_prevista: c.data_prevista,
      meta,
      metricas: {
        registros: c.registros,
        conversoes: c.conversoes,
        conversoes_informadas_em: c.conversoes_informadas_em,
      },
      sinais,
      atribuicao_de_vendas: 'nao_calculada' as const,
    };
  });
}
