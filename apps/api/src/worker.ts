import { validarConfiguracao, type Env } from './config';
import { criarApp } from './http/app';
import { processarPendentes } from './engine/tarefas';
import { criarManipuladores } from './engine/manipuladores';
import { RegistroConsumoD1 } from './ai/registro-d1';
import { despacharEventos } from './central/despacho';

const app = criarApp();

export default {
  fetch: app.fetch,

  /** Cron: processa tarefas pendentes em lote limitado (condicionantes 2 e 5). */
  async scheduled(_evento: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const r = validarConfiguracao(env);
    if (!r.ok) {
      console.error('Cron recusado: configuração inválida', r.erros);
      return;
    }
    ctx.waitUntil(
      // Reservas de IA abertas além do prazo são liquidadas pelo limite (conservador).
      new RegistroConsumoD1(env.DB).reconciliarExpiradas(Date.now()).then(() => undefined),
    );
    ctx.waitUntil(
      // Outbox → tarefas (roteamento de p.28) e depois processamento da fila, em sequência.
      despacharEventos(env.DB, Date.now())
        .then(() =>
          processarPendentes({
            db: env.DB,
            dono: `cron-${crypto.randomUUID()}`,
            agora: Date.now,
            manipuladores: criarManipuladores(env.DB, r.config),
            limiteTarefas: 10,
            orcamentoMs: 20_000,
            leaseMs: 60_000,
          }),
        )
        .then(() => undefined),
    );
  },
} satisfies ExportedHandler<Env>;
