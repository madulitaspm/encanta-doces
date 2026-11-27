import { normalizarNumeroDocumento } from './ocorrencias';

/**
 * Financeiro EMPRESARIAL (Fase 02C-2; p.11; p.22; B1). Distingue caixa (movimentos
 * confirmados), compromissos (títulos/parcelas), competência e resultado. Aporte e retirada da
 * proprietária NÃO são faturamento nem despesa operacional; transferência entre contas próprias
 * é neutra. Sem saldo inicial confirmado, o saldo é DESCONHECIDO (G-02-06). A mesma tabela de
 * efeitos é imposta no D1 (migração 0009); um teste compara as fontes.
 */
export const TIPOS_MOVIMENTO_FINANCEIRO = [
  'recebimento',
  'pagamento',
  'aporte',
  'retirada',
  'transferencia_saida',
  'transferencia_entrada',
  'taxa',
  'reembolso',
] as const;
export type TipoMovimentoFinanceiro = (typeof TIPOS_MOVIMENTO_FINANCEIRO)[number];

export const EFEITO_FINANCEIRO: Readonly<
  Record<
    TipoMovimentoFinanceiro,
    {
      sinal: -1 | 1;
      afetaResultado: boolean;
      naturezaAlocavel: 'receber' | 'pagar' | null;
      contraparteProprietaria: boolean;
    }
  >
> = {
  recebimento: {
    sinal: 1,
    afetaResultado: true,
    naturezaAlocavel: 'receber',
    contraparteProprietaria: false,
  },
  pagamento: {
    sinal: -1,
    afetaResultado: true,
    naturezaAlocavel: 'pagar',
    contraparteProprietaria: false,
  },
  aporte: {
    sinal: 1,
    afetaResultado: false,
    naturezaAlocavel: null,
    contraparteProprietaria: true,
  },
  retirada: {
    sinal: -1,
    afetaResultado: false,
    naturezaAlocavel: null,
    contraparteProprietaria: true,
  },
  transferencia_saida: {
    sinal: -1,
    afetaResultado: false,
    naturezaAlocavel: null,
    contraparteProprietaria: false,
  },
  transferencia_entrada: {
    sinal: 1,
    afetaResultado: false,
    naturezaAlocavel: null,
    contraparteProprietaria: false,
  },
  taxa: { sinal: -1, afetaResultado: true, naturezaAlocavel: null, contraparteProprietaria: false },
  reembolso: {
    sinal: -1,
    afetaResultado: false,
    naturezaAlocavel: null,
    contraparteProprietaria: false,
  },
};

export type SaldoConta =
  | {
      conhecido: true;
      saldoCentavos: number;
      fronteira: string;
      movimentosSomados: number;
      anterioresIgnorados: number;
    }
  | { conhecido: false; motivo: 'SEM_SALDO_INICIAL_CONFIRMADO'; movimentos: number };

/**
 * Saldo = saldo inicial confirmado + Σ movimentos POSTERIORES à fronteira (data_referencia).
 * Movimentos até a fronteira já estão no saldo informado: exibidos, nunca somados de novo.
 */
export function saldoConta(
  inicial: { dataReferencia: string; valorCentavos: number } | null,
  movimentos: readonly { dataCaixa: string; deltaCentavos: number }[],
): SaldoConta {
  if (!inicial)
    return {
      conhecido: false,
      motivo: 'SEM_SALDO_INICIAL_CONFIRMADO',
      movimentos: movimentos.length,
    };
  const posteriores = movimentos.filter((m) => m.dataCaixa > inicial.dataReferencia);
  const saldo = posteriores.reduce((t, m) => t + m.deltaCentavos, inicial.valorCentavos);
  if (!Number.isSafeInteger(saldo)) throw new RangeError('SALDO_FORA_DO_LIMITE');
  return {
    conhecido: true,
    saldoCentavos: saldo,
    fronteira: inicial.dataReferencia,
    movimentosSomados: posteriores.length,
    anterioresIgnorados: movimentos.length - posteriores.length,
  };
}

export const normalizarIdentificador = (v: string | undefined | null): string | null =>
  normalizarNumeroDocumento(v ? v.replace(/[^0-9A-Za-z]/g, '') : v);

export interface MovimentoComparavel {
  id: string;
  contaId: string;
  tipo: string;
  dataCaixa: string;
  valorCentavos: number;
  identificador: string | null;
}

/**
 * Identidade de movimento: identificador externo normalizado na MESMA conta é chave forte
 * (duplicata); mesma conta + tipo + data + valor sem identificador é apenas CANDIDATO.
 */
export function avaliarMovimento(
  novo: Omit<MovimentoComparavel, 'id'>,
  existentes: readonly MovimentoComparavel[],
): { resultado: 'nova' | 'duplicata_confirmada' | 'candidata_duplicata'; referencias: string[] } {
  if (novo.identificador) {
    const fortes = existentes
      .filter((e) => e.contaId === novo.contaId && e.identificador === novo.identificador)
      .map((e) => e.id);
    if (fortes.length) return { resultado: 'duplicata_confirmada', referencias: fortes };
  }
  const fracos = existentes
    .filter(
      (e) =>
        e.contaId === novo.contaId &&
        e.tipo === novo.tipo &&
        e.dataCaixa === novo.dataCaixa &&
        e.valorCentavos === novo.valorCentavos &&
        !(novo.identificador && e.identificador && e.identificador !== novo.identificador),
    )
    .map((e) => e.id);
  return fracos.length
    ? { resultado: 'candidata_duplicata', referencias: fracos }
    : { resultado: 'nova', referencias: [] };
}

/** Distribui um valor nas parcelas em aberto pela ordem de vencimento (sem exceder o devido). */
export function distribuirAlocacao(
  parcelas: readonly { id: string; abertoCentavos: number }[],
  valorCentavos: number,
): { alocacoes: { parcelaId: string; valorCentavos: number }[]; naoAlocado: number } {
  let resta = valorCentavos;
  const alocacoes: { parcelaId: string; valorCentavos: number }[] = [];
  for (const p of parcelas) {
    if (resta <= 0) break;
    const v = Math.min(resta, Math.max(0, p.abertoCentavos));
    if (v > 0) alocacoes.push({ parcelaId: p.id, valorCentavos: v });
    resta -= v;
  }
  return { alocacoes, naoAlocado: resta };
}
