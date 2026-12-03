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

export async function registrosDeMetricas(
  db: D1Database,
  empresaId: string,
  f: Filtro,
): Promise<RegistroMetrica[]> {
  const r = await db
    .prepare(
      `SELECT m.id, m.conteudo_id, c.titulo,
              CASE WHEN c.categoria = 'campanha' THEN c.id ELSE c.campanha_id END AS campanha_id,
              m.plataforma, m.periodo_inicio, m.periodo_fim, m.evidencia, m.evidencia_conversoes, m.criado_em,
              m.alcance, m.visualizacoes, m.curtidas, m.comentarios, m.compartilhamentos, m.conversoes
         FROM metricas_conteudo m
         JOIN conteudos c ON c.empresa_id = m.empresa_id AND c.id = m.conteudo_id
        WHERE m.empresa_id = ?
          AND NOT EXISTS (SELECT 1 FROM metricas_conteudo s WHERE s.empresa_id = m.empresa_id AND s.substitui_id = m.id)
          AND (? IS NULL OR m.conteudo_id = ?)
          AND (? IS NULL OR (CASE WHEN c.categoria = 'campanha' THEN c.id ELSE c.campanha_id END) = ?)
          AND (? IS NULL OR lower(m.plataforma) = lower(?))
          AND (? IS NULL OR m.periodo_inicio >= ?)
          AND (? IS NULL OR m.periodo_fim <= ?)
        ORDER BY m.periodo_inicio DESC, m.criado_em DESC LIMIT 1000`,
    )
    .bind(
      empresaId,
      f.conteudoId ?? null,
      f.conteudoId ?? null,
      f.campanhaId ?? null,
      f.campanhaId ?? null,
      f.plataforma ?? null,
      f.plataforma ?? null,
      f.de ?? null,
      f.de ?? null,
      f.ate ?? null,
      f.ate ?? null,
    )
    .all<RegistroMetrica>();
  return r.results;
}

export interface Totais {
  quantidade: number;
  total: Record<CampoMetrica, number | null>;
  informado_em: Record<CampoMetrica, number>;
}

export function somar(regs: readonly RegistroMetrica[]): Totais {
  const total = {} as Record<CampoMetrica, number | null>;
  const informado = {} as Record<CampoMetrica, number>;
  for (const campo of CAMPOS_METRICA) {
    const com = regs.filter((r) => r[campo] !== null);
    informado[campo] = com.length;
    total[campo] = com.length === 0 ? null : com.reduce((s, r) => s + (r[campo] as number), 0);
  }
  return { quantidade: regs.length, total, informado_em: informado };
}

export function agrupar(regs: readonly RegistroMetrica[], por: Agrupamento) {
  const chave = (r: RegistroMetrica): string =>
    por === 'conteudo'
      ? r.conteudo_id
      : por === 'campanha'
        ? (r.campanha_id ?? 'sem_campanha')
        : por === 'plataforma'
          ? r.plataforma.toLowerCase()
          : `${r.periodo_inicio}/${r.periodo_fim}`;
  const grupos = new Map<string, RegistroMetrica[]>();
  for (const r of regs) grupos.set(chave(r), [...(grupos.get(chave(r)) ?? []), r]);
  return [...grupos.entries()].map(([k, v]) => ({
    chave: k,
    rotulo: por === 'conteudo' ? v[0]!.titulo : k,
    ...somar(v),
  }));
}
