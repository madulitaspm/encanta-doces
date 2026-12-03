/**
 * D11: apuração DETERMINÍSTICA de divergências de inventário. Sem tolerâncias inventadas: qualquer
 * diferença é divergência. Lote movimentado depois da abertura não é ajustado (exige recontagem).
 */
export interface BaseLote {
  lote_id: string;
  saldo_milesimos: number;
}
export interface ContagemLote {
  lote_id: string;
  quantidade_milesimos: number;
  justificativa: string | null;
  evidencia: string | null;
  destino: 'perda' | 'descarte' | null;
}
export interface Divergencia {
  loteId: string;
  esperado: number;
  contado: number;
  diferenca: number;
  destino: 'ajuste_positivo' | 'ajuste_negativo' | 'perda' | 'descarte';
  justificativa: string | null;
  evidencia: string | null;
}
export interface Apuracao {
  divergencias: Divergencia[];
  semDivergencia: string[];
  naoContados: string[];
  movimentadosAposAbertura: string[];
}

export function apurarDivergencias(
  base: readonly BaseLote[],
  contagens: readonly ContagemLote[],
  saldoAtual: ReadonlyMap<string, number>,
): Apuracao {
  const porLote = new Map(contagens.map((c) => [c.lote_id, c]));
  const r: Apuracao = { divergencias: [], semDivergencia: [], naoContados: [], movimentadosAposAbertura: [] };
  for (const b of base) {
    const c = porLote.get(b.lote_id);
    if (!c) {
      r.naoContados.push(b.lote_id);
      continue;
    }
    if ((saldoAtual.get(b.lote_id) ?? b.saldo_milesimos) !== b.saldo_milesimos) {
      r.movimentadosAposAbertura.push(b.lote_id);
      continue;
    }
    const diferenca = c.quantidade_milesimos - b.saldo_milesimos;
    if (diferenca === 0) {
      r.semDivergencia.push(b.lote_id);
      continue;
    }
    r.divergencias.push({
      loteId: b.lote_id,
      esperado: b.saldo_milesimos,
      contado: c.quantidade_milesimos,
      diferenca,
      destino: diferenca > 0 ? 'ajuste_positivo' : (c.destino ?? 'ajuste_negativo'),
      justificativa: c.justificativa,
      evidencia: c.evidencia,
    });
  }
  return r;
}
