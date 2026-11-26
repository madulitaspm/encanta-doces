/**
 * Interface única de IA (Auditoria 001, ponto 6): o fornecedor é substituível por
 * configuração. A IA INTERPRETA; cálculos e validações são determinísticos (CLAUDE.md).
 *
 * Auditoria 003, ponto 1: ESTIMATIVA (informativa) ≠ LIMITE MÁXIMO por chamada (reservado).
 * O orçamento reserva sempre o limite máximo; só provedores com limite VERIFICÁVEL
 * (teto que o próprio provedor impõe, ex.: max_tokens truncado + tabela de preço fixa)
 * podem ser usados. Provedores reais permanecem bloqueados nesta fase.
 */
export type Proposito = 'extrair' | 'classificar' | 'redigir' | 'transcrever';

export interface RequisicaoIA {
  proposito: Proposito;
  /** Nome do schema esperado na saída estruturada (ex.: 'receita', 'nota_fiscal'). */
  schema?: string;
  /** Conteúdo NÃO CONFIÁVEL fornecido pela usuária ou por documentos (p.29). */
  entrada: string;
  /** Tokens de saída máximos; o provedor deve truncar a resposta neste limite. */
  maxTokensSaida: number;
}

export interface UsoIA {
  tokensEntrada: number;
  tokensSaida: number;
  custoMicroUsd: number;
}

export interface RespostaIA {
  provedor: string;
  simulacao: boolean;
  conteudo: unknown;
  uso: UsoIA;
}

export interface LimiteChamada {
  /** Custo máximo possível desta chamada, em micro-USD (reservado no orçamento). */
  maxMicroUsd: number;
  /** Verdadeiro somente se o provedor GARANTE não ultrapassar `maxMicroUsd`. */
  verificavel: boolean;
  /** Como o limite é garantido (auditável). */
  fundamento: string;
}

export interface ProvedorIA {
  readonly id: string;
  readonly simulacao: boolean;
  /** Estimativa informativa do custo provável (não usada para reservar orçamento). */
  estimarCustoMicroUsd(req: RequisicaoIA): number;
  /** Teto por chamada usado na reserva do orçamento. */
  limitePorChamada(req: RequisicaoIA): LimiteChamada;
  executar(req: RequisicaoIA): Promise<RespostaIA>;
}

export type CodigoErroIA =
  | 'SEM_FIXTURE'
  | 'PROVEDOR_INDISPONIVEL'
  | 'ORCAMENTO_EXCEDIDO'
  | 'IA_BLOQUEADA'
  | 'LIMITE_NAO_VERIFICAVEL'
  | 'USO_PROIBIDO'
  | 'FALHA_PROVEDOR';

export class ErroIA extends Error {
  constructor(
    readonly codigo: CodigoErroIA,
    mensagem: string,
    readonly detalhes: Readonly<Record<string, unknown>> = {},
  ) {
    super(mensagem);
  }
}

/**
 * Limite superior de tokens para um texto: 1 token por caractere (UTF-16). Nenhum
 * tokenizador conhecido gera mais tokens que caracteres para texto comum; a estimativa
 * informativa usa 1 token a cada 3 caracteres.
 */
export const tokensMaximos = (texto: string): number => texto.length;
export const estimarTokens = (texto: string): number => Math.ceil(texto.length / 3);
