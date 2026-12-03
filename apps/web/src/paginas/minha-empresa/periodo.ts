import { SEM_INFORMACAO } from '../../formato/centavos';

import { FUSO_PADRAO, fusoReconhecido } from '../../formato/fuso';

export { FUSO_PADRAO, fusoReconhecido };

/** Data (AAAA-MM-DD) de um instante no fuso informado — independe do fuso do aparelho. */
export function dataNoFuso(instante: Date, fuso: string = FUSO_PADRAO): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instante);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

/** Primeiro dia do mês da data (AAAA-MM-DD). Só manipula o texto da data. */
export const inicioDoMes = (dataISO: string): string => `${dataISO.slice(0, 8)}01`;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatarData(iso: string | null | undefined): string {
  const m = typeof iso === 'string' ? ISO.exec(iso) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : SEM_INFORMACAO;
}

/** Validação de entrada (não é regra de negócio): evita uma requisição que o servidor recusaria. */
export function validarPeriodo(inicio: string, fim: string): string | null {
  if (!ISO.test(inicio) || !ISO.test(fim)) return 'Informe as duas datas do período.';
  if (fim < inicio) return 'A data final não pode ser anterior à data inicial.';
  return null;
}

/** Códigos de pendência conhecidos; os desconhecidos são exibidos como vieram. */
const PENDENCIAS: Record<string, string> = {
  OCORRENCIA_ENTREGA_PENDENTE: 'Ocorrências de entrega pendentes de decisão',
  MOVIMENTO_NAO_CONCILIADO: 'Movimentos financeiros não conciliados',
  SALDO_DESCONHECIDO: 'Saldo desconhecido na conta',
  SEM_CONTA_EMPRESARIAL_CADASTRADA: 'Nenhuma conta empresarial cadastrada',
  PRODUCAO_SEM_PERDAS_INFORMADAS: 'Produções realizadas sem perdas informadas',
  PRODUCAO_PLANEJADA_SEM_DESFECHO:
    'Produções planejadas sem desfecho (nem realizadas nem canceladas)',
  ESTOQUE_VALIDADE_A_CONFIRMAR: 'Lotes com validade a confirmar',
  ESTOQUE_LOTES_VENCIDOS_COM_SALDO: 'Lotes vencidos ainda com saldo',
};
export function descreverPendencia(codigo: string): string {
  const [base, n] = codigo.split(':');
  const texto = base ? PENDENCIAS[base] : undefined;
  return texto ? `${texto}${n ? `: ${n}` : ''}` : codigo;
}

const FORMATOS_INSTANTE = new Map<string, Intl.DateTimeFormat>();
const formatoDoFuso = (fuso: string): Intl.DateTimeFormat => {
  let f = FORMATOS_INSTANTE.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat('pt-BR', {
      timeZone: fusoReconhecido(fuso) ? fuso : FUSO_PADRAO,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    FORMATOS_INSTANTE.set(fuso, f);
  }
  return f;
};

/** Instante (milissegundos) no fuso da empresa, ex.: "27/11/2026 14:32". Só formatação. */
export const formatarInstante = (ms: number, fuso: string = FUSO_PADRAO): string =>
  Number.isFinite(ms) ? formatoDoFuso(fuso).format(ms) : SEM_INFORMACAO;
