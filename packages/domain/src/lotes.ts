import { falha, ok, type Resultado, type Valor } from './valor';

/**
 * Lotes e validade alimentar (p.12, p.17, p.20; T-09). A validade nunca é estimada:
 * sem data confirmada, o lote fica "a confirmar" e não pode ser ofertado nem reservado.
 */
export type EstadoLote =
  | 'disponivel'
  | 'reservado'
  | 'bloqueado'
  | 'vencido'
  | 'descartado'
  | 'esgotado';

export type Conservacao = 'adequada' | 'inadequada' | 'a_confirmar' | 'nao_aplicavel';

export interface Lote {
  id: string;
  itemId: string;
  estado: EstadoLote;
  /** Data 'AAAA-MM-DD' no fuso da empresa. */
  validade: Valor<string>;
  saldoMilesimos: bigint;
  /**
   * Validade aplicável ao item (Auditoria 008). `false` só por classificação EXPLÍCITA
   * (ex.: embalagem classificada); não se inventa data. Padrão: aplicável.
   */
  validadeAplicavel?: boolean;
  /** Conservação do lote; inadequada ou a confirmar impede liberação. */
  conservacao?: Conservacao;
}

export interface RegraValidade {
  /**
   * Se verdadeiro, o lote ainda pode ser ofertado NO DIA da validade.
   * Decisão da proprietária (Auditoria 008): bloquear no dia do vencimento e depois → `false`.
   */
  ofertarNoDiaDaValidade: boolean;
}

export const REGRA_VALIDADE_PADRAO: RegraValidade = { ofertarNoDiaDaValidade: false };

export type MotivoBloqueio =
  | 'VALIDADE_A_CONFIRMAR'
  | 'VALIDADE_ESTIMADA'
  | 'VENCIDO'
  | 'ESTADO_INDISPONIVEL'
  | 'SEM_SALDO'
  | 'CONSERVACAO_INADEQUADA'
  | 'CONSERVACAO_A_CONFIRMAR';

export interface AvaliacaoLote {
  estadoEfetivo: EstadoLote;
  podeOfertar: boolean;
  podeReservar: boolean;
  motivos: MotivoBloqueio[];
  acaoSugerida: 'nenhuma' | 'confirmar_validade' | 'encaminhar_descarte_ou_avaliacao_segura';
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function avaliarLote(
  lote: Lote,
  hoje: string,
  regra: RegraValidade = REGRA_VALIDADE_PADRAO,
): AvaliacaoLote {
  if (!DATA.test(hoje)) throw new RangeError(`Data inválida: ${hoje}`);
  const motivos: MotivoBloqueio[] = [];
  let estadoEfetivo = lote.estado;
  let acaoSugerida: AvaliacaoLote['acaoSugerida'] = 'nenhuma';

  if (lote.validadeAplicavel === false) {
    // Validade não aplicável por classificação explícita: nenhuma data é exigida nem inventada.
  } else if (!lote.validade.conhecido) {
    motivos.push('VALIDADE_A_CONFIRMAR');
    acaoSugerida = 'confirmar_validade';
  } else if (lote.validade.qualidade !== 'confirmado') {
    motivos.push('VALIDADE_ESTIMADA');
    acaoSugerida = 'confirmar_validade';
  } else {
    const v = lote.validade.valor;
    if (!DATA.test(v)) throw new RangeError(`Validade inválida: ${v}`);
    const vencido = regra.ofertarNoDiaDaValidade ? hoje > v : hoje >= v;
    if (vencido && lote.estado !== 'descartado') {
      estadoEfetivo = 'vencido';
      motivos.push('VENCIDO');
      acaoSugerida = 'encaminhar_descarte_ou_avaliacao_segura';
    }
  }
  if (lote.conservacao === 'inadequada') {
    motivos.push('CONSERVACAO_INADEQUADA');
    acaoSugerida = 'encaminhar_descarte_ou_avaliacao_segura';
  } else if (lote.conservacao === 'a_confirmar') motivos.push('CONSERVACAO_A_CONFIRMAR');
  if (['bloqueado', 'descartado', 'esgotado', 'vencido'].includes(lote.estado))
    motivos.push('ESTADO_INDISPONIVEL');
  if (lote.saldoMilesimos <= 0n) motivos.push('SEM_SALDO');

  const liberado = motivos.length === 0 && lote.estado === 'disponivel';
  return { estadoEfetivo, podeOfertar: liberado, podeReservar: liberado, motivos, acaoSugerida };
}

export interface BaixaLote {
  loteId: string;
  quantidadeMilesimos: bigint;
}

/**
 * Seleciona lotes para baixa por venda, priorizando a validade mais próxima (FEFO) entre
 * lotes liberados. Nunca usa lote vencido ou sem validade confirmada.
 */
export function selecionarLotesParaBaixa(
  lotes: readonly Lote[],
  quantidadeMilesimos: bigint,
  hoje: string,
  regra: RegraValidade = REGRA_VALIDADE_PADRAO,
): Resultado<BaixaLote[], 'QUANTIDADE_NAO_POSITIVA' | 'SALDO_LIBERADO_INSUFICIENTE'> {
  if (quantidadeMilesimos <= 0n) return falha('QUANTIDADE_NAO_POSITIVA');
  const liberados = lotes
    .filter((l) => avaliarLote(l, hoje, regra).podeOfertar)
    .sort((a, b) => {
      const va = a.validade.conhecido ? a.validade.valor : '';
      const vb = b.validade.conhecido ? b.validade.valor : '';
      return va < vb ? -1 : va > vb ? 1 : a.id < b.id ? -1 : 1;
    });
  const baixas: BaixaLote[] = [];
  let restante = quantidadeMilesimos;
  for (const l of liberados) {
    if (restante === 0n) break;
    const q = l.saldoMilesimos < restante ? l.saldoMilesimos : restante;
    baixas.push({ loteId: l.id, quantidadeMilesimos: q });
    restante -= q;
  }
  if (restante > 0n) return falha('SALDO_LIBERADO_INSUFICIENTE');
  return ok(baixas);
}
