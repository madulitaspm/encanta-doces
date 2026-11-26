/**
 * Interface única de IA (Auditoria 001, ponto 6): o fornecedor é substituível por
 * configuração. A IA INTERPRETA; cálculos e validações são determinísticos (CLAUDE.md).
 */
export type Proposito = 'extrair' | 'classificar' | 'redigir' | 'transcrever';

export interface RequisicaoIA {
  proposito: Proposito;
  /** Nome do schema esperado na saída estruturada (ex.: 'receita', 'nota_fiscal'). */
  schema?: string;
  /** Conteúdo NÃO CONFIÁVEL fornecido pela usuária ou por documentos (p.29). */
  entrada: string;
  /** Limite superior de tokens de saída — base para a estimativa de custo. */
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

export interface ProvedorIA {
  readonly id: string;
  readonly simulacao: boolean;
  /** Estimativa conservadora (limite superior) do custo da requisição, em micro-USD. */
  estimarCustoMicroUsd(req: RequisicaoIA): number;
  executar(req: RequisicaoIA): Promise<RespostaIA>;
}

export class ErroIA extends Error {
  constructor(
    readonly codigo:
      | 'SEM_FIXTURE'
      | 'PROVEDOR_INDISPONIVEL'
      | 'ORCAMENTO_EXCEDIDO'
      | 'USO_PROIBIDO',
    mensagem: string,
  ) {
    super(mensagem);
  }
}

/** Tokens aproximados por caractere (limite superior conservador: 1 token por 3 caracteres). */
export const estimarTokens = (texto: string): number => Math.ceil(texto.length / 3);
