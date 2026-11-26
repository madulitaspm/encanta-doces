import { ErroIA, type ProvedorIA, type RequisicaoIA, type RespostaIA } from './provedor';

/**
 * Controle de consumo (Auditoria 001, ponto 6; condicionante 4 da Auditoria 002).
 * Antes da chamada, RESERVA-se atomicamente o custo estimado (limite superior) contra os
 * orçamentos diário e mensal; chamadas concorrentes não ultrapassam o orçamento porque a
 * reserva é atômica no armazenamento (D1). Após a chamada, liquida-se o custo real.
 * Em falha da chamada, liquida-se pela estimativa (conservador: o custo pode ter ocorrido).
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
  estimadoMicroUsd: number;
  periodo: Periodo;
  agora: number;
}

export type ResultadoReserva =
  | { ok: true }
  | { ok: false; motivo: 'ORCAMENTO_DIARIO' | 'ORCAMENTO_MENSAL' | 'ORCAMENTO' };

export interface RegistroConsumo {
  reservar(r: NovaReserva, orcamento: Orcamento): Promise<ResultadoReserva>;
  liquidar(
    id: string,
    uso: { custoMicroUsd: number; tokensEntrada: number; tokensSaida: number },
    agora: number,
  ): Promise<void>;
}

export interface DependenciasExecucao {
  provedor: ProvedorIA;
  registro: RegistroConsumo;
  orcamento: Orcamento;
  periodo: Periodo;
  agora: () => number;
  novoId: () => string;
}

export async function executarComOrcamento(
  d: DependenciasExecucao,
  req: RequisicaoIA,
): Promise<RespostaIA> {
  const estimado = d.provedor.estimarCustoMicroUsd(req);
  if (!Number.isSafeInteger(estimado) || estimado < 0)
    throw new RangeError('Estimativa de custo inválida');
  const id = d.novoId();
  const reserva = await d.registro.reservar(
    {
      id,
      provedor: d.provedor.id,
      simulacao: d.provedor.simulacao,
      proposito: req.proposito,
      estimadoMicroUsd: estimado,
      periodo: d.periodo,
      agora: d.agora(),
    },
    d.orcamento,
  );
  if (!reserva.ok) throw new ErroIA('ORCAMENTO_EXCEDIDO', reserva.motivo);
  try {
    const resposta = await d.provedor.executar(req);
    await d.registro.liquidar(id, resposta.uso, d.agora());
    return resposta;
  } catch (erro) {
    await d.registro.liquidar(
      id,
      { custoMicroUsd: estimado, tokensEntrada: 0, tokensSaida: 0 },
      d.agora(),
    );
    throw erro;
  }
}
