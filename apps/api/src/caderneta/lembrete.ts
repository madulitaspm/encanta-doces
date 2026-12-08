/**
 * Lembrete de caderneta — decisão PURA (sem envio). O sistema só prepara o lembrete quando todas as
 * condições valem; quem envia é a fila existente do WhatsApp, e nenhum envio tarifado está
 * autorizado: o modo vem de fora e `tarifado` bloqueia. Nada aqui chama a Meta.
 */
export type MotivoBloqueio =
  | 'SEM_SALDO'
  | 'SEM_CONSENTIMENTO'
  | 'AINDA_NAO_VENCEU'
  | 'JA_ENVIADO'
  | 'ATENDIMENTO_HUMANO'
  | 'ENVIO_TARIFADO_NAO_AUTORIZADO'
  | 'SEM_CHAVE_PIX';

export interface EntradaLembrete {
  saldoCentavos: number;
  /** Vencimento mais antigo em aberto (AAAA-MM-DD). */
  vencimento: string;
  hoje: string;
  consentimento: 'concedido' | 'revogado' | 'desconhecido';
  atendimento: 'assistente' | 'humano';
  /** Já existe lembrete para este cliente, vencimento e saldo (prevenção de duplicidade). */
  jaEnviadoParaEstaData: boolean;
  /** O envio fora da janela de 24 h exige modelo aprovado e é cobrado pela Meta. */
  envioSeriaTarifado: boolean;
  tarifadoAutorizado: boolean;
  temChavePix: boolean;
}

export type DecisaoLembrete = { enviar: true } | { enviar: false; motivos: MotivoBloqueio[] };

export function decidirLembrete(e: EntradaLembrete): DecisaoLembrete {
  const m: MotivoBloqueio[] = [];
  if (e.saldoCentavos <= 0) m.push('SEM_SALDO');
  if (e.consentimento !== 'concedido') m.push('SEM_CONSENTIMENTO');
  if (e.vencimento > e.hoje) m.push('AINDA_NAO_VENCEU');
  if (e.jaEnviadoParaEstaData) m.push('JA_ENVIADO');
  if (e.atendimento === 'humano') m.push('ATENDIMENTO_HUMANO');
  if (e.envioSeriaTarifado && !e.tarifadoAutorizado) m.push('ENVIO_TARIFADO_NAO_AUTORIZADO');
  if (!e.temChavePix) m.push('SEM_CHAVE_PIX');
  return m.length === 0 ? { enviar: true } : { enviar: false, motivos: m };
}

/** Reais em texto a partir de centavos inteiros ("R$ 1.234,56"), sem ponto flutuante. */
export function reais(centavos: number): string {
  const s = String(centavos).padStart(3, '0');
  const inteiro = s.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${inteiro},${s.slice(-2)}`;
}

export const MODELO_PADRAO =
  'Oi, {nome}! Tudo bem? 💗 Hoje é o dia de acertarmos sua caderneta da Encanta Doces. Seu saldo pendente é de {valor}. Estou deixando aqui nossa chave Pix para facilitar. Muito obrigada pela preferência!';

/** Preenche {nome} e {valor}; o texto do cliente nunca é interpretado como modelo. */
export function montarMensagem(modelo: string, nome: string, saldoCentavos: number): string {
  const valor = reais(saldoCentavos);
  return modelo.replace(/\{(nome|valor)\}/g, (_, c: string) => (c === 'nome' ? nome : valor));
}

/** Quem já pagou (saldo zerado) cancela o lembrete pendente; saldo menor não cancela. */
export const lembreteDeveSerCancelado = (saldoAtualCentavos: number): boolean =>
  saldoAtualCentavos <= 0;
