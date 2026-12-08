/**
 * Caderneta Encantada — apuração PURA sobre registros que já existem (parcelas, ajustes e
 * alocações de recebimento). Não há financeiro paralelo: o saldo de uma parcela é
 * `valor + ajustes − alocações`, o mesmo cálculo do Financeiro. Datas ISO `AAAA-MM-DD` comparam-se
 * como texto; valores são centavos inteiros.
 */
export interface ParcelaBruta {
  clienteId: string;
  parcelaId: string;
  pedidoId: string;
  numero: number;
  vencimento: string;
  liquidoCentavos: number;
  alocadoCentavos: number;
}

export interface ParcelaApurada extends ParcelaBruta {
  saldoCentavos: number;
  vencida: boolean;
  diasDeAtraso: number;
}

export interface ResumoDoCliente {
  clienteId: string;
  pendenteCentavos: number;
  vencidoCentavos: number;
  parcelasPendentes: number;
  proximoVencimento: string | null;
}

const MS_DIA = 86_400_000;
const diasEntre = (de: string, ate: string): number =>
  (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / MS_DIA;

export function apurarParcela(p: ParcelaBruta, hoje: string): ParcelaApurada {
  const saldo = p.liquidoCentavos - p.alocadoCentavos;
  const vencida = saldo > 0 && p.vencimento < hoje;
  return {
    ...p,
    saldoCentavos: saldo,
    vencida,
    diasDeAtraso: vencida ? diasEntre(p.vencimento, hoje) : 0,
  };
}

export function resumirPorCliente(
  parcelas: readonly ParcelaBruta[],
  hoje: string,
): ResumoDoCliente[] {
  const por = new Map<string, ResumoDoCliente>();
  for (const bruta of parcelas) {
    const p = apurarParcela(bruta, hoje);
    if (p.saldoCentavos <= 0) continue;
    const r = por.get(p.clienteId) ?? {
      clienteId: p.clienteId,
      pendenteCentavos: 0,
      vencidoCentavos: 0,
      parcelasPendentes: 0,
      proximoVencimento: null,
    };
    r.pendenteCentavos += p.saldoCentavos;
    if (p.vencida) r.vencidoCentavos += p.saldoCentavos;
    r.parcelasPendentes += 1;
    if (!p.vencida && (r.proximoVencimento === null || p.vencimento < r.proximoVencimento))
      r.proximoVencimento = p.vencimento;
    por.set(p.clienteId, r);
  }
  return [...por.values()].sort(
    (a, b) => b.vencidoCentavos - a.vencidoCentavos || b.pendenteCentavos - a.pendenteCentavos,
  );
}

/** Dia fixo do mês (ex.: 30) para a data de vencimento; em meses curtos usa o último dia. */
export function vencimentoNoDia(dia: number, referencia: string): string {
  const [a, m] = referencia.split('-').map(Number) as [number, number];
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const d = dia > ultimo ? ultimo : dia;
  return `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
