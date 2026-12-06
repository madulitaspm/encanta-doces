import type { Manipulador } from './tarefas';
import type { Configuracao } from '../config';
import { criarManipuladorExecucao } from '../central/execucao';
import { criarManipuladorEntrada } from '../entradas/servico';
import { criarManipuladorRecalculo } from '../fichas/recalculo';
import { criarManipuladorAgente, type DependenciasAgentes } from '../agentes/manipulador';
import { criarManipuladorTabula } from '../conversas/tabula';
import type { ExecutorInterno } from '../agentes/ferramentas';
import type { AdaptadorSocial } from '../social/adaptadores';
import { criarManipuladorSugestoes } from '../social/automacao';
import { criarManipuladorPublicar, criarManipuladorReconciliar } from '../social/publicador';

/**
 * Manipuladores de tarefas. `TIPOS_TAREFA` são os que um usuário pode enfileirar por HTTP
 * (apenas diagnóstico); os demais são internos da Fase 02A (Central, entradas, recálculo).
 */
export const TIPOS_TAREFA = ['sistema.diagnostico'] as const;
export type TipoTarefa = (typeof TIPOS_TAREFA)[number];

export function criarManipuladores(
  db: D1Database,
  config?: Configuracao,
  /** Agentes generativos: modelo e executor interno (rotas da API como a pessoa). */
  agentes?: {
    dependencias: DependenciasAgentes | null;
    interno: ExecutorInterno | null;
    segredos?: () => readonly string[];
    /** Consultas ao D1 já feitas nesta invocação (plano gratuito: 50 por invocação). */
    consultasD1?: () => number;
    /** Redes sociais (M13): `null`/ausente = integração desativada. */
    social?: AdaptadorSocial | null;
  },
): Record<string, Manipulador> {
  return {
    'aprovacao.executar': criarManipuladorExecucao(db),
    'ficha.recalcular': criarManipuladorRecalculo(db),
    'social.publicar': criarManipuladorPublicar(db, agentes?.social ?? null),
    'social.sugerir': criarManipuladorSugestoes(db),
    'social.reconciliar': criarManipuladorReconciliar(db, agentes?.social ?? null),
    ...(config ? { 'entrada.interpretar': criarManipuladorEntrada(db, config) } : {}),
    ...(config
      ? {
          'tabula.continuar': criarManipuladorTabula(
            db,
            !!agentes?.dependencias && !!agentes.interno,
          ),
          'agente.responder': criarManipuladorAgente(
            db,
            config,
            agentes?.dependencias ?? null,
            agentes?.interno ?? null,
            agentes?.segredos,
            agentes?.consultasD1,
          ),
        }
      : {}),
    'sistema.diagnostico': async (ctx) => {
      await ctx.efeito(`${ctx.tarefa.id}:diagnostico`, [
        db
          .prepare(
            `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte, empresa_id)
             VALUES (?, ?, 'sistema', 'motor', 'diagnostico.executado', 'tarefas', ?, 'cron', ?)`,
          )
          .bind(crypto.randomUUID(), ctx.agora(), ctx.tarefa.id, ctx.tarefa.empresa_id),
      ]);
    },
  };
}
