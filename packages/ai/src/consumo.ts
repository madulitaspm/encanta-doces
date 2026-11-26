import { ErroIA, type ProvedorIA, type RequisicaoIA, type RespostaIA } from './provedor';

/**
 * Controle de consumo de IA (Auditorias 001/6, 002/c.4 e 003/1-2).
 *
 * 1. A reserva usa o LIMITE MÁXIMO verificável da chamada (não a estimativa). Como cada
 *    chamada só pode custar até o que reservou, chamadas concorrentes não ultrapassam o
 *    orçamento, mesmo que o custo real supere a estimativa.
 * 2. Se um provedor violar o próprio limite (custo real > limite), a violação é registrada e
 *    o armazenamento BLOQUEIA novas reservas até revisão humana.
 * 3. Falha do FORNECEDOR ≠ falha de LIQUIDAÇÃO:
 *    - fornecedor falhou → liquida-se pelo limite (conservador); o provedor nunca é chamado
 *      de novo por esta função;
 *    - liquidação falhou (persistência) → a reserva PERMANECE (contando pelo limite) e a
 *      pendência é devolvida para reconciliação idempotente; o provedor não é repetido.
 * 4. Provedores reais permanecem bloqueados nesta fase (somente simulação).
 */
export interface Orcamento {
  diarioMicroUsd: number;
  mensalMicroUsd: number;
}

export interface Periodo {
  dia: string; // AAAA-MM-DD no fuso da empresa
  mes: string; // AAAA-MM
}

export interface NovaReserva {
  id: string;
  provedor: string;
  simulacao: boolean;
  proposito: string;
  /** Informativo. */
  estimadoMicroUsd: number;
  /** Valor efetivamente reservado contra o orçamento. */
  limiteMicroUsd: number;
  periodo: Periodo;
  agora: number;
}

export type ResultadoReserva = { ok: true } | { ok: false; motivo: 'ORCAMENTO' | 'IA_BLOQUEADA' };

export type DesfechoChamada = 'sucesso' | 'falha_provedor' | 'expirada';

export interface Liquidacao {
  custoMicroUsd: number;
  tokensEntrada: number;
  tokensSaida: number;
  desfecho: DesfechoChamada;
}

/** `liquidar` é idempotente: repetir com os mesmos valores devolve 'ja_liquidado'. */
export type ResultadoLiquidacao = 'liquidado' | 'ja_liquidado' | 'conflito' | 'inexistente';

export interface RegistroConsumo {
  reservar(r: NovaReserva, orcamento: Orcamento): Promise<ResultadoReserva>;
  /** Lança exceção apenas em falha de persistência. */
  liquidar(id: string, l: Liquidacao, agora: number): Promise<ResultadoLiquidacao>;
}

export interface PendenciaReconciliacao {
  consumoId: string;
  liquidacao: Liquidacao;
  erro: string;
}

export interface ResultadoExecucao {
  resposta: RespostaIA;
  consumoId: string;
  liquidacao: 'liquidada' | 'pendente_reconciliacao';
  limiteViolado: boolean;
  pendencia?: PendenciaReconciliacao;
}

export interface DependenciasExecucao {
  provedor: ProvedorIA;
  registro: RegistroConsumo;
  orcamento: Orcamento;
  periodo: Periodo;
  agora: () => number;
  novoId: () => string;
}

const inteiro = (v: number) => Number.isSafeInteger(v) && v >= 0;

/** Tenta liquidar sem nunca lançar; devolve a pendência se não for possível confirmar. */
async function tentarLiquidar(
  registro: RegistroConsumo,
  consumoId: string,
  liquidacao: Liquidacao,
  agora: number,
): Promise<PendenciaReconciliacao | null> {
  try {
    const r = await registro.liquidar(consumoId, liquidacao, agora);
    if (r === 'liquidado' || r === 'ja_liquidado') return null;
    return { consumoId, liquidacao, erro: `liquidação ${r}` };
  } catch (erro) {
    return { consumoId, liquidacao, erro: erro instanceof Error ? erro.message : String(erro) };
  }
}

export async function executarComOrcamento(
  d: DependenciasExecucao,
  req: RequisicaoIA,
): Promise<ResultadoExecucao> {
  if (!d.provedor.simulacao)
    throw new ErroIA('USO_PROIBIDO', 'API de IA real bloqueada nesta fase');
  if (!inteiro(req.maxTokensSaida) || req.maxTokensSaida === 0)
    throw new RangeError('maxTokensSaida deve ser inteiro positivo');
  for (const v of [d.orcamento.diarioMicroUsd, d.orcamento.mensalMicroUsd])
    if (!inteiro(v)) throw new RangeError('Orçamento inválido');

  const limite = d.provedor.limitePorChamada(req);
  if (!limite.verificavel || !inteiro(limite.maxMicroUsd))
    throw new ErroIA('LIMITE_NAO_VERIFICAVEL', 'Provedor sem limite verificável por chamada');
  const estimado = d.provedor.estimarCustoMicroUsd(req);
  if (!inteiro(estimado) || estimado > limite.maxMicroUsd)
    throw new RangeError('Estimativa inválida ou acima do limite máximo');

  const consumoId = d.novoId();
  const reserva = await d.registro.reservar(
    {
      id: consumoId,
      provedor: d.provedor.id,
      simulacao: d.provedor.simulacao,
      proposito: req.proposito,
      estimadoMicroUsd: estimado,
      limiteMicroUsd: limite.maxMicroUsd,
      periodo: d.periodo,
      agora: d.agora(),
    },
    d.orcamento,
  );
  if (!reserva.ok)
    throw new ErroIA(
      reserva.motivo === 'IA_BLOQUEADA' ? 'IA_BLOQUEADA' : 'ORCAMENTO_EXCEDIDO',
      reserva.motivo,
    );

  let resposta: RespostaIA;
  try {
    resposta = await d.provedor.executar(req); // chamada ÚNICA: nunca repetida aqui
  } catch (causa) {
    const pendencia = await tentarLiquidar(
      d.registro,
      consumoId,
      {
        custoMicroUsd: limite.maxMicroUsd,
        tokensEntrada: 0,
        tokensSaida: 0,
        desfecho: 'falha_provedor',
      },
      d.agora(),
    );
    throw new ErroIA('FALHA_PROVEDOR', 'O fornecedor de IA falhou', {
      consumoId,
      causa:
        causa instanceof ErroIA
          ? causa.codigo
          : causa instanceof Error
            ? causa.message
            : String(causa),
      liquidacao: pendencia ? 'pendente_reconciliacao' : 'liquidada',
      ...(pendencia ? { pendencia } : {}),
    });
  }

  const uso = resposta.uso;
  const custoValido =
    inteiro(uso.custoMicroUsd) && inteiro(uso.tokensEntrada) && inteiro(uso.tokensSaida);
  // Uso inválido é tratado como violação: registra no mínimo o limite e bloqueia.
  const custo = custoValido ? uso.custoMicroUsd : limite.maxMicroUsd + 1;
  const limiteViolado = custo > limite.maxMicroUsd;
  const liquidacao: Liquidacao = {
    custoMicroUsd: custo,
    tokensEntrada: custoValido ? uso.tokensEntrada : 0,
    tokensSaida: custoValido ? uso.tokensSaida : 0,
    desfecho: 'sucesso',
  };
  const pendencia = await tentarLiquidar(d.registro, consumoId, liquidacao, d.agora());
  return {
    resposta,
    consumoId,
    liquidacao: pendencia ? 'pendente_reconciliacao' : 'liquidada',
    limiteViolado,
    ...(pendencia ? { pendencia } : {}),
  };
}

/** Reconciliação idempotente de uma liquidação pendente (pode ser repetida com segurança). */
export async function reconciliar(
  registro: RegistroConsumo,
  p: PendenciaReconciliacao,
  agora: number,
): Promise<ResultadoLiquidacao> {
  return registro.liquidar(p.consumoId, p.liquidacao, agora);
}
