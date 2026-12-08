/**
 * F06: cálculo DETERMINÍSTICO das ocorrências de uma rotina (sem IA, sem relógio escondido).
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
const [ANO, MES, DIA] = [0, 1, 2] as const;
const partes = (d: string): number[] => d.split('-').map(Number);
const ultimoDiaDoMes = (ano: number, mes: number): number => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

export const textoParaDiasSemana = (t: string | null): number[] =>
  (t ?? '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);

export function ocorreEm(r: DefinicaoRotina, dia: string): boolean {
  if (dia < r.inicio || (r.fim !== null && dia > r.fim)) return false;
  const n = paraDia(dia);
  const i = paraDia(r.inicio);
  if (r.frequencia === 'diaria' || r.frequencia === 'personalizada')
    return (n - i) % r.intervalo === 0;
  if (r.frequencia === 'semanal') {
    const semanaDe = (x: number) => x - ((x + 4) % 7); // domingo da semana (dia 0 da época = quinta)
    const dow = (n + 4) % 7;
    return r.diasSemana.includes(dow) && ((semanaDe(n) - semanaDe(i)) / 7) % r.intervalo === 0;
  }
  const a = partes(dia);
  const b = partes(r.inicio);
  const meses = (a[ANO]! - b[ANO]!) * 12 + (a[MES]! - b[MES]!);
  if (meses % r.intervalo !== 0 || r.diaDoMes === null) return false;
  return a[DIA]! === Math.min(r.diaDoMes, ultimoDiaDoMes(a[ANO]!, a[MES]!));
}

/** Ocorrências em [de, ate] (inclusive). Janela limitada a 400 dias para nunca varrer sem fim. */
export function ocorrenciasEntre(r: DefinicaoRotina, de: string, ate: string): string[] {
  const ini = Math.max(paraDia(de), paraDia(r.inicio));
  const fim = Math.min(paraDia(ate), r.fim ? paraDia(r.fim) : Infinity, ini + 399);
  const saida: string[] = [];
  for (let n = ini; n <= fim; n++) if (ocorreEm(r, deDia(n))) saida.push(deDia(n));
  return saida;
}
export const somarDiasData = (d: string, dias: number): string => deDia(paraDia(d) + dias);
