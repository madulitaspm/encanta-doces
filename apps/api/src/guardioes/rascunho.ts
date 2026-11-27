import type { PropostaRascunho } from '../central/tipos';
import type { ContextoGuardiao } from './contexto';

/**
 * Monta um rascunho de proposta com a saída padrão p.28. Chamar SÓ depois de apurar todos os
 * bloqueios e de usar as ferramentas: a saída e a lista de ferramentas são fotografadas aqui
 * (a saída com bloqueios tem status "bloqueada"; ver correção da Auditoria 009).
 */
export function montarRascunho(
  ctx: ContextoGuardiao,
  base: Omit<PropostaRascunho, 'saida' | 'agente' | 'ferramentas' | 'nivel' | 'individual'> & {
    premissas?: string[];
    calculos?: Record<string, unknown>;
    individual?: boolean;
  },
): PropostaRascunho {
  const { premissas, calculos, individual, ...resto } = base;
  return {
    ...resto,
    agente: ctx.id,
    nivel: 'aprovacao',
    individual: individual ?? false,
    saida: ctx.saida({
      actionType: base.actionType,
      objetoId: base.objetoId,
      expectedVersion: base.expectedVersion,
      mudancas: [
        { campo: base.objetoTipo, antes: base.antes ?? null, depois: base.depois ?? null },
      ],
      faltantes: base.faltantes,
      bloqueios: base.bloqueios,
      premissas: premissas ?? [],
      ...(calculos ? { calculos } : {}),
    }),
    ferramentas: ctx.ferramentas(),
  };
}
