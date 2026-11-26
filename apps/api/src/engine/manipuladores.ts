import type { Manipulador } from './tarefas';
import type { Configuracao } from '../config';
import { criarManipuladorExecucao } from '../central/execucao';
import { criarManipuladorEntrada } from '../entradas/servico';
import { criarManipuladorRecalculo } from '../fichas/recalculo';

/**
 * Manipuladores de tarefas. `TIPOS_TAREFA` são os que um usuário pode enfileirar por HTTP
 * (apenas diagnóstico); os demais são internos da Fase 02A (Central, entradas, recálculo).
 */
export const TIPOS_TAREFA = ['sistema.diagnostico'] as const;
export type TipoTarefa = (typeof TIPOS_TAREFA)[number];

export function criarManipuladores(
  db: D1Database,
  config?: Configuracao,
): Record<string, Manipulador> {
  return {
    'aprovacao.executar': criarManipuladorExecucao(db),
    'ficha.recalcular': criarManipuladorRecalculo(db),
    ...(config ? { 'entrada.interpretar': criarManipuladorEntrada(db, config) } : {}),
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
