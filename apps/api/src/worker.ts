import { validarConfiguracao, type Configuracao, type Env } from './config';
import { criarApp } from './http/app';
import { processarPendentes } from './engine/tarefas';
import { criarManipuladores } from './engine/manipuladores';
import { RegistroConsumoD1 } from './ai/registro-d1';
import { despacharEventos } from './central/despacho';
import { gerarAlertas } from './alertas/servico';
import { preencherAssinaturas } from './manutencao/assinaturas';
import { prepararFechamentos } from './fechamentos/servico';
import { resolverAgentes } from './agentes/manipulador';

const app = criarApp();

/** Despacha eventos e processa a fila (mesmo trabalho do Cron), em lote pequeno. */
async function processarFila(env: Env, config: Configuracao, limite: number): Promise<void> {
  await despacharEventos(env.DB, Date.now());
  await processarPendentes({
    db: env.DB,
    dono: `fila-${crypto.randomUUID()}`,
    agora: Date.now,
    manipuladores: criarManipuladores(env.DB, config, {
      dependencias: resolverAgentes(env, config),
      interno: (usuario, metodo, caminho, corpo) =>
        app.interno(env, usuario, metodo, caminho, corpo),
      segredos: () => [...app.segredosConhecidos(), env.CODIGO_ACESSO_TESTE ?? ''],
    }),
    limiteTarefas: limite,
    orcamentoMs: 25_000,
    leaseMs: 60_000,
  });
}

export default {
  /**
   * API. No ambiente REMOTO de testes (`PROCESSAR_NA_REQUISICAO=1`), depois de uma escrita aceita a fila é
   * processada em segundo plano (`waitUntil`), para o Guardião responder sem esperar o Cron (10 min).
   */
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const res = await app.fetch(req, env, ctx);
    if (req.method === 'POST' && res.status < 300) {
      const r = validarConfiguracao(env);
      if (r.ok && r.config.processarNaRequisicao)
        ctx.waitUntil(processarFila(env, r.config, 3).catch((e) => console.error('fila', e)));
    }
    return res;
  },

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
            manipuladores: criarManipuladores(env.DB, r.config, {
              dependencias: resolverAgentes(env, r.config),
              interno: (usuario, metodo, caminho, corpo) =>
                app.interno(env, usuario, metodo, caminho, corpo),
              segredos: () => [...app.segredosConhecidos(), env.CODIGO_ACESSO_TESTE ?? ''],
            }),
            limiteTarefas: 10,
            orcamentoMs: 20_000,
            leaseMs: 60_000,
          }),
        )
        .then(() => undefined),
    );
    ctx.waitUntil(
      // Fase 02B: assinaturas antigas (uma vez) e alertas de validade/estoque mínimo (informativos;
      // o bloqueio de uso não depende do Cron).
      preencherAssinaturas(env.DB, Date.now())
        .then(() => gerarAlertas(env.DB, Date.now()))
        // Fase 02C-3: fechamentos preparados automaticamente; aprovação sempre na Central.
        .then(() => prepararFechamentos(env.DB, Date.now()))
        .then(() => undefined),
    );
  },
} satisfies ExportedHandler<Env>;
