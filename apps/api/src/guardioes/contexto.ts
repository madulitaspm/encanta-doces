import { GUARDIOES, type IdFerramenta, type IdGuardiao } from '@encanta/guardians';
import type { SaidaAgente } from '@encanta/schemas';
import { guardiaoPodeUsar } from '../auth/rbac';
import type { MemoriaEmpresa } from '../memoria/memoria';

/**
 * Contexto de execução de UM guardião sobre a memória compartilhada (Fase 02A).
 * - Ferramentas: somente as da allowlist do guardião (packages/guardians); uso registrado.
 * - Memória: visão escopada à empresa e aos escopos de leitura do guardião.
 * - Sem escrita: o guardião devolve rascunhos; quem grava é o motor da Central.
 * O orquestrador é código, não um oitavo guardião.
 */
export class FerramentaNegadaError extends Error {
  constructor(
    readonly guardiao: IdGuardiao,
    readonly ferramenta: string,
  ) {
    super(`Guardião ${guardiao} não tem a ferramenta ${ferramenta}`);
  }
}

export interface MetaEntrada {
  entradaId: string;
  correlacaoId: string;
  hash: string;
  simulacao: boolean;
}

export class ContextoGuardiao {
  readonly usadas = new Set<IdFerramenta>();
  readonly memoria: MemoriaEmpresa;
  readonly titulo: string;

  constructor(
    readonly id: IdGuardiao,
    memoriaCompartilhada: MemoriaEmpresa,
    readonly meta: MetaEntrada,
  ) {
    this.memoria = memoriaCompartilhada.paraGuardiao(id);
    this.titulo = GUARDIOES[id].titulo;
  }

  usar(ferramenta: IdFerramenta): void {
    if (!guardiaoPodeUsar(this.id, ferramenta))
      throw new FerramentaNegadaError(this.id, ferramenta);
    this.usadas.add(ferramenta);
  }

  ferramentas(): string[] {
    return [...this.usadas].sort();
  }

  /** Monta a saída no contrato de p.28 (validada pelo motor antes de gravar). */
  saida(s: {
    actionType: string;
    objetoId: string;
    expectedVersion: number;
    mudancas: { campo: string; antes: unknown; depois: unknown }[];
    calculos?: Record<string, unknown>;
    faltantes?: string[];
    premissas?: string[];
    bloqueios?: string[];
  }): SaidaAgente {
    const bloqueios = s.bloqueios ?? [];
    const faltantes = s.faltantes ?? [];
    const premissas = [...(s.premissas ?? [])];
    if (this.meta.simulacao)
      premissas.push('Extração por IA SIMULADA (fixture rotulada); confirme os dados.');
    return {
      event_id: this.meta.correlacaoId,
      agent_id: this.id,
      action_type: s.actionType,
      object_id: s.objetoId,
      source_ids: [this.meta.entradaId],
      expected_version: s.expectedVersion,
      proposed_changes: s.mudancas,
      calculations: s.calculos ?? {},
      missing_fields: faltantes,
      assumptions: premissas,
      confidence: this.meta.simulacao ? 0.5 : 1,
      blockers: bloqueios,
      approval_required: true,
      status: bloqueios.length ? 'bloqueada' : faltantes.length ? 'informativa' : 'proposta',
    };
  }
}
