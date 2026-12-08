import { RRule } from 'rrule';
/**
 * F06: cálculo DETERMINÍSTICO das ocorrências de uma rotina (sem IA, sem relógio escondido), feito pela
 * biblioteca `rrule` 2.8.0 (BSD-3-Clause, © Jakub Roztocil e Lars Schöning).
 *  - diária / personalizada: a cada `intervalo` dias, contados do início;
 *  - semanal: nos `diasSemana` (0 = domingo … 6 = sábado), a cada `intervalo` semanas (semana de domingo a sábado,
 *    contada da semana do início);
 *  - mensal: no `diaDoMes`, a cada `intervalo` meses; em mês mais curto, vale o ÚLTIMO dia do mês (regra técnica
 *    de calendário, não de negócio).
 * Datas AAAA-MM-DD, tratadas em UTC só como calendário (sem horário).
 */
export interface DefinicaoRotina {
  frequencia: 'diaria' | 'semanal' | 'mensal' | 'personalizada';
  intervalo: number;
  diasSemana: readonly number[];
  diaDoMes: number | null;
  inicio: string;
  fim: string | null;
}

const MS_DIA = 86_400_000;
const paraDia = (d: string): number => Date.parse(`${d}T00:00:00Z`) / MS_DIA;
const deDia = (n: number): string => new Date(n * MS_DIA).toISOString().slice(0, 10);
const DIAS_RRULE = [RRule.SU, RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR, RRule.SA];

export const textoParaDiasSemana = (t: string | null): number[] =>
  (t ?? '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);

/**
 * Regra de recorrência (RFC 5545) montada com a biblioteca `rrule` (BSD-3-Clause), que faz o cálculo.
 * Datas como UTC à meia-noite = calendário puro (o fuso da empresa define só o "hoje"; ver `hojeDaEmpresa`).
 * Mensal acima do dia 28: `bymonthday` 28..d + `bysetpos -1` = o último dia existente até d (31 → último dia do mês).
 */
export function regraDe(r: DefinicaoRotina): RRule {
  const base = {
    dtstart: new Date(`${r.inicio}T00:00:00Z`),
    ...(r.fim ? { until: new Date(`${r.fim}T00:00:00Z`) } : {}),
    interval: r.intervalo,
    wkst: RRule.SU,
  };
  if (r.frequencia === 'semanal')
    return new RRule({
      ...base,
      freq: RRule.WEEKLY,
      byweekday: r.diasSemana.map((d) => DIAS_RRULE[d]!),
    });
  if (r.frequencia === 'mensal') {
    const d = r.diaDoMes ?? 1;
    return new RRule({
      ...base,
      freq: RRule.MONTHLY,
      ...(d > 28
        ? {
            bymonthday: Array.from({ length: d - 27 }, (_, k) => 28 + k),
            bysetpos: -1,
          }
        : { bymonthday: d }),
    });
  }
  return new RRule({ ...base, freq: RRule.DAILY });
}

export function ocorreEm(r: DefinicaoRotina, dia: string): boolean {
  return ocorrenciasEntre(r, dia, dia).length === 1;
}

/** Ocorrências em [de, ate] (inclusive). Janela limitada a 400 dias para nunca varrer sem fim. */
export function ocorrenciasEntre(r: DefinicaoRotina, de: string, ate: string): string[] {
  const ini = Math.max(paraDia(de), paraDia(r.inicio));
  const fim = Math.min(paraDia(ate), ini + 399);
  if (fim < ini) return [];
  return regraDe(r)
    .between(new Date(ini * MS_DIA), new Date(fim * MS_DIA), true)
    .map((d) => d.toISOString().slice(0, 10));
}
export const somarDiasData = (d: string, dias: number): string => deDia(paraDia(d) + dias);
