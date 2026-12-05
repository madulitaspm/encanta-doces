import type { D1Database } from '@cloudflare/workers-types';

/**
 * D04: leitura/soma das métricas MANUAIS de conteúdo. Calculado aqui, sem IA. Regras:
 * - registros substituídos por correção ficam de fora (o original permanece guardado);
 * - valor não informado NÃO vira zero: cada campo soma só os registros que o informaram e mostra
 *   quantos registros o informaram (`informado_em`); sem nenhum, o total é null;
 * - não há taxa, projeção nem atribuição de vendas: conversões são só as informadas com evidência.
 * Período: só entram registros cujo período está inteiramente dentro de [de, ate].
 */
export const CAMPOS_METRICA = [
  'alcance',
  'visualizacoes',
  'curtidas',
  'comentarios',
  'compartilhamentos',
  'conversoes',
] as const;
export type CampoMetrica = (typeof CAMPOS_METRICA)[number];
export type Agrupamento = 'conteudo' | 'campanha' | 'plataforma' | 'periodo';

export interface RegistroMetrica {
  id: string;
  conteudo_id: string;
  titulo: string;
  campanha_id: string | null;
  plataforma: string;
  periodo_inicio: string;
  periodo_fim: string;
  evidencia: string;
  evidencia_conversoes: string | null;
  criado_em: number;
  alcance: number | null;
  visualizacoes: number | null;
  curtidas: number | null;
  comentarios: number | null;
  compartilhamentos: number | null;
  conversoes: number | null;
}

export interface Filtro {
  conteudoId?: string | null;
  campanhaId?: string | null;
  plataforma?: string | null;
  de?: string | null;
  ate?: string | null;
}

export const CAMPANHA_DA_METRICA = `CASE WHEN c.categoria = 'campanha' THEN c.id ELSE c.campanha_id END`;
export const METRICA_VIGENTE = `NOT EXISTS (
  SELECT 1 FROM metricas_conteudo s WHERE s.empresa_id = m.empresa_id AND s.substitui_id = m.id
)`;
export const CONVERSAO_COM_EVIDENCIA = `CASE WHEN length(trim(m.evidencia_conversoes)) > 0 THEN m.conversoes END`;

export interface Totais {
  quantidade: number;
  total: Record<CampoMetrica, number | null>;
  informado_em: Record<CampoMetrica, number>;
}

const AGRUPAR: Record<Agrupamento, { chave: string; rotulo: string }> = {
  conteudo: { chave: 'conteudo_id', rotulo: 'titulo' },
  campanha: { chave: "COALESCE(campanha_id, 'sem_campanha')", rotulo: 'chave' },
  plataforma: { chave: 'lower(plataforma)', rotulo: 'chave' },
  periodo: { chave: "periodo_inicio || '/' || periodo_fim", rotulo: 'chave' },
};
const LINHAS_POR_CONSULTA = 1000;
type LinhaTotal = { quantidade: number } & Partial<Record<CampoMetrica, number | null>> &
  Partial<Record<`n_${CampoMetrica}`, number>>;
function totais(r?: LinhaTotal): Totais {
  return {
    quantidade: r?.quantidade ?? 0,
    total: Object.fromEntries(CAMPOS_METRICA.map((c) => [c, r?.[c] ?? null])) as Totais['total'],
    informado_em: Object.fromEntries(
      CAMPOS_METRICA.map((c) => [c, r?.[`n_${c}`] ?? 0]),
    ) as Totais['informado_em'],
  };
}

/** O detalhamento tem limite. Os totais correspondem a todos os registros vigentes no filtro. */
export async function consultarMetricas(
  db: D1Database,
  empresaId: string,
  f: Filtro,
  por: Agrupamento | null,
) {
  const cte = `WITH filtradas AS (
    SELECT m.id, m.conteudo_id, c.titulo, ${CAMPANHA_DA_METRICA} AS campanha_id,
      m.plataforma, m.periodo_inicio, m.periodo_fim, m.evidencia, m.evidencia_conversoes, m.criado_em,
      m.alcance, m.visualizacoes, m.curtidas, m.comentarios, m.compartilhamentos,
      ${CONVERSAO_COM_EVIDENCIA} AS conversoes
     FROM metricas_conteudo m
     JOIN conteudos c ON c.empresa_id = m.empresa_id AND c.id = m.conteudo_id
    WHERE m.empresa_id = ?1 AND ${METRICA_VIGENTE}
      AND (?2 IS NULL OR m.conteudo_id = ?2)
      AND (?3 IS NULL OR (${CAMPANHA_DA_METRICA}) = ?3)
      AND (?4 IS NULL OR lower(m.plataforma) = lower(?4))
      AND (?5 IS NULL OR m.periodo_inicio >= ?5) AND (?6 IS NULL OR m.periodo_fim <= ?6)
  )`;
  const soma = `COUNT(*) AS quantidade, ${CAMPOS_METRICA.map((c) => `SUM(${c}) AS ${c}, COUNT(${c}) AS n_${c}`).join(', ')}`;
  const params = [
    empresaId,
    f.conteudoId ?? null,
    f.campanhaId ?? null,
    f.plataforma ?? null,
    f.de ?? null,
    f.ate ?? null,
  ];
  const agrupar = por ? AGRUPAR[por] : null;
  const consultas = [
    db
      .prepare(
        `${cte} SELECT * FROM filtradas ORDER BY periodo_inicio DESC, criado_em DESC, id LIMIT ${LINHAS_POR_CONSULTA}`,
      )
      .bind(...params),
    db.prepare(`${cte} SELECT ${soma} FROM filtradas`).bind(...params),
  ];
  if (agrupar) {
    consultas.push(
      db
        .prepare(
          `${cte} SELECT chave, ${agrupar.rotulo} AS rotulo, ${soma}
      FROM (SELECT *, ${agrupar.chave} AS chave FROM filtradas)
      GROUP BY chave ORDER BY MAX(periodo_inicio) DESC, MAX(criado_em) DESC, chave`,
        )
        .bind(...params),
    );
  }
  const [registros, apuracao, grupos] = await db.batch(consultas);
  const total = totais(apuracao?.results[0] as LinhaTotal);
  return {
    registros: registros?.results as RegistroMetrica[],
    ...total,
    registros_truncados: total.quantidade > LINHAS_POR_CONSULTA,
    grupos: (
      grupos?.results as (LinhaTotal & { chave: string; rotulo: string })[] | undefined
    )?.map((g) => ({ chave: g.chave, rotulo: g.rotulo, ...totais(g) })),
  };
}
