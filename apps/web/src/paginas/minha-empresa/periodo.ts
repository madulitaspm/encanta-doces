import { SEM_INFORMACAO } from '../../formato/centavos';

const dois = (n: number) => String(n).padStart(2, '0');

/** Data local do navegador no formato aceito pela API (AAAA-MM-DD). Só formatação de data. */
export const paraISO = (d: Date): string =>
  `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
export const inicioDoMes = (d: Date): string => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-01`;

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
};
export function descreverPendencia(codigo: string): string {
  const [base, n] = codigo.split(':');
  const texto = base ? PENDENCIAS[base] : undefined;
  return texto ? `${texto}${n ? `: ${n}` : ''}` : codigo;
}
