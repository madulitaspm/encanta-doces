/**
 * D11: apuração DETERMINÍSTICA de divergências de inventário. Sem tolerâncias inventadas: qualquer
 * diferença é divergência. Movimento após a contagem exige recontar antes de ajustar.
 */
export interface BaseLote {
  lote_id: string;
  saldo_milesimos: number;
}
export interface ContagemLote {
  id: string;
  lote_id: string;
  saldo_referencia_milesimos: number | null;
  versao_lote_referencia: number | null;
  quantidade_milesimos: number;
  justificativa: string | null;
  evidencia: string | null;
  destino: 'perda' | 'descarte' | null;
}
export interface Divergencia {
  loteId: string;
  contagemId: string;
  versaoLote: number;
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
  saldosAtuais: ReadonlyMap<string, { saldo: number; versao: number }>,
): Apuracao {
  const porLote = new Map(contagens.map((c) => [c.lote_id, c]));
  const r: Apuracao = {
    divergencias: [],
    semDivergencia: [],
    naoContados: [],
    movimentadosAposAbertura: [],
  };
  for (const b of base) {
    const c = porLote.get(b.lote_id);
    if (!c) {
      r.naoContados.push(b.lote_id);
      continue;
    }
    const atual = saldosAtuais.get(b.lote_id);
    const referencia = c.saldo_referencia_milesimos ?? b.saldo_milesimos;
    if (
      !atual ||
      atual.saldo !== referencia ||
      (c.versao_lote_referencia !== null && atual.versao !== c.versao_lote_referencia)
    ) {
      r.movimentadosAposAbertura.push(b.lote_id);
      continue;
    }
    const diferenca = c.quantidade_milesimos - referencia;
    if (diferenca === 0) {
      r.semDivergencia.push(b.lote_id);
      continue;
    }
    r.divergencias.push({
      loteId: b.lote_id,
      contagemId: c.id,
      versaoLote: atual.versao,
      esperado: referencia,
      contado: c.quantidade_milesimos,
      diferenca,
      destino: diferenca > 0 ? 'ajuste_positivo' : (c.destino ?? 'ajuste_negativo'),
      justificativa: c.justificativa,
      evidencia: c.evidencia,
    });
  }
  return r;
}
