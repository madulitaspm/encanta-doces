import {
  ErroIA,
  estimarTokens,
  tokensMaximos,
  type LimiteChamada,
  type ProvedorIA,
  type RequisicaoIA,
  type RespostaIA,
} from './provedor';

/**
 * ADAPTADOR DE IA SIMULADO — Auditoria 001, ponto 4.
 * Responde apenas com fixtures pré-cadastradas; NUNCA inventa conteúdo para entradas
 * desconhecidas. Toda resposta é marcada com `simulacao: true` e provedor "SIMULADO".
 * Recusa ser criado fora de development/test (a API valida também).
 * O limite por chamada é verificável: a saída é truncada em `maxTokensSaida` e os tokens
 * de entrada são contados pelo limite superior (1 por caractere).
 */
export const PROVEDOR_SIMULADO = 'SIMULADO';
export const AVISO_SIMULACAO = 'SIMULAÇÃO — resposta pré-definida, não gerada por IA real';

export interface FixtureSimulada {
  proposito: RequisicaoIA['proposito'];
  /** Correspondência exata do texto de entrada (após trim). */
  entrada: string;
  conteudo: unknown;
}

export interface TabelaPrecoSimulada {
  /** Valores FICTÍCIOS para exercitar o controle de consumo em testes. */
  microUsdPorTokenEntrada: number;
  microUsdPorTokenSaida: number;
}

export class ProvedorSimulado implements ProvedorIA {
  readonly id = PROVEDOR_SIMULADO;
  readonly simulacao = true;

  constructor(
    ambiente: string,
    private readonly fixtures: readonly FixtureSimulada[],
    private readonly preco: TabelaPrecoSimulada = {
      microUsdPorTokenEntrada: 0,
      microUsdPorTokenSaida: 0,
    },
  ) {
    if (ambiente !== 'development' && ambiente !== 'test')
      throw new ErroIA('USO_PROIBIDO', `IA simulada não pode ser usada no ambiente "${ambiente}"`);
    for (const v of [preco.microUsdPorTokenEntrada, preco.microUsdPorTokenSaida])
      if (!Number.isSafeInteger(v) || v < 0) throw new RangeError('Preço simulado inválido');
  }

  private custo(tokensEntrada: number, tokensSaida: number): number {
    return (
      tokensEntrada * this.preco.microUsdPorTokenEntrada +
      tokensSaida * this.preco.microUsdPorTokenSaida
    );
  }

  estimarCustoMicroUsd(req: RequisicaoIA): number {
    return this.custo(estimarTokens(req.entrada), Math.ceil(req.maxTokensSaida / 2));
  }

  limitePorChamada(req: RequisicaoIA): LimiteChamada {
    return {
      maxMicroUsd: this.custo(tokensMaximos(req.entrada), req.maxTokensSaida),
      verificavel: true,
      fundamento: 'simulado: entrada contada a 1 token/caractere; saída truncada em maxTokensSaida',
    };
  }

  async executar(req: RequisicaoIA): Promise<RespostaIA> {
    const f = this.fixtures.find(
      (x) => x.proposito === req.proposito && x.entrada === req.entrada.trim(),
    );
    if (!f) throw new ErroIA('SEM_FIXTURE', 'Sem resposta simulada cadastrada para esta entrada');
    const tokensEntrada = estimarTokens(req.entrada);
    const tokensSaida = Math.min(req.maxTokensSaida, estimarTokens(JSON.stringify(f.conteudo)));
    return {
      provedor: PROVEDOR_SIMULADO,
      simulacao: true,
      conteudo: { aviso: AVISO_SIMULACAO, simulacao: true, dados: f.conteudo },
      uso: { tokensEntrada, tokensSaida, custoMicroUsd: this.custo(tokensEntrada, tokensSaida) },
    };
  }
}
