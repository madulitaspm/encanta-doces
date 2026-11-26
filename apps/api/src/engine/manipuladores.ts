import type { Manipulador } from './tarefas';

/**
 * Manipuladores de tarefas registrados na Fase 01. Só existe o diagnóstico do sistema
 * (grava um registro de auditoria): os fluxos de negócio entram na Fase 02.
 */
export const TIPOS_TAREFA = ['sistema.diagnostico'] as const;
export type TipoTarefa = (typeof TIPOS_TAREFA)[number];

export function criarManipuladores(db: D1Database): Record<TipoTarefa, Manipulador> {
  return {
    'sistema.diagnostico': async (ctx) => {
      await ctx.efeito(`${ctx.tarefa.id}:diagnostico`, [
        db
          .prepare(
            `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte)
             VALUES (?, ?, 'sistema', 'motor', 'diagnostico.executado', 'tarefas', ?, 'cron')`,
          )
          .bind(crypto.randomUUID(), ctx.agora(), ctx.tarefa.id),
      ]);
    },
  };
}
