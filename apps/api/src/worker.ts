import { criarAdaptador } from './social/adaptadores';
import { CAMINHO_WEBHOOK_WHATSAPP, tratarWebhookWhatsapp } from './social/webhook-publico';
import { enviarLinkDeCadastro } from './hotmart/link-cadastro';
import { CAMINHO_WEBHOOK_HOTMART, tratarWebhookHotmart } from './hotmart/webhook';
import { enfileirarPublicacoesDevidas } from './social/publicador';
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
import { contarD1 } from './db/contador';
import { comHsts, ehAvancoRetido, exigirHttps, marcarAplicacao } from './http/https';

const app = criarApp();

/** Despacha eventos e processa a fila (mesmo trabalho do Cron), em lote pequeno. */
async function processarFila(
  env: Env,
  config: Configuracao,
  limite: number,
  consultasD1?: () => number,
): Promise<void> {
  await despacharEventos(env.DB, Date.now());
  await processarPendentes({
    db: env.DB,
    ...(consultasD1 && config.limiteConsultasD1 !== null
      ? { deveParar: () => consultasD1() >= config.limiteConsultasD1! - 20 }
      : {}),
    dono: `fila-${crypto.randomUUID()}`,
    agora: Date.now,
    manipuladores: criarManipuladores(env.DB, config, {
      dependencias: resolverAgentes(env, config),
      interno: (usuario, metodo, caminho, corpo) =>
        app.interno(env, usuario, metodo, caminho, corpo),
      segredos: () => [...app.segredosConhecidos(), env.CODIGO_ACESSO_TESTE ?? ''],
      ...(consultasD1 ? { consultasD1 } : {}),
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
  async fetch(req: Request, bruto: Env, ctx: ExecutionContext): Promise<Response> {
    // HTTPS obrigatório: em HTTP nada é processado nem lido (código de ativação, convites, sessão).
    const emHttp = exigirHttps(req, bruto);
    if (emHttp) return marcarAplicacao(emHttp);
    // Plano gratuito: 50 consultas ao D1 por invocação. Conta todas (requisição + fila em segundo plano).
    const contado = bruto.DB ? contarD1(bruto.DB) : null;
    const env: Env = contado ? { ...bruto, DB: contado.db } : bruto;
    // Webhook público do WhatsApp: caminho exato, fora de /api/*, desligado por padrão.
    if (new URL(req.url).pathname === CAMINHO_WEBHOOK_WHATSAPP)
      return marcarAplicacao(comHsts(await tratarWebhookWhatsapp(req, env), bruto));
    // Webhook da Hotmart: caminho exato, fora de /api/*, desligado por padrão, Hottok conferido no servidor.
    if (new URL(req.url).pathname === CAMINHO_WEBHOOK_HOTMART)
      return marcarAplicacao(
        comHsts(
          await tratarWebhookHotmart(req, env, Date.now(), async (compraId) =>
            env.DB && (await enviarLinkDeCadastro(env, env.DB, compraId, Date.now())) === 'falha'
              ? 'falha'
              : 'ok',
          ),
          bruto,
        ),
      );
    // Tábula: `?processar=1` retém ESTA requisição até uma tarefa de Guardião terminar. O trabalho em
    // segundo plano (`waitUntil`) é cortado 30 s após a resposta, e uma resposta da IA pode levar mais
    // que isso; uma requisição HTTP não tem limite de duração enquanto o cliente está conectado.
    const url = new URL(req.url);
    const retida = ehAvancoRetido(req.method, url);
    const copia = retida ? req.clone() : null;
    let res = await app.fetch(req, env, ctx);
    if (retida && copia && res.status < 300) {
      const r = validarConfiguracao(env);
      if (r.ok && r.config.processarNaRequisicao) {
        // Cada requisição reivindica UMA tarefa (reserva atômica): várias em paralelo = vários Guardiões
        // ao mesmo tempo, cada um com o seu próprio orçamento de consultas ao D1.
        const trabalho = processarFila(env, r.config, 1, contado?.total).catch((e) =>
          console.error('fila', e),
        );
        ctx.waitUntil(trabalho);
        await trabalho;
        try {
          // Relê o estado já com a fala pronta; se o orçamento acabou, devolve a primeira resposta.
          const atualizada = await app.fetch(copia, env, ctx);
          if (atualizada.status < 300) res = atualizada;
        } catch {
          /* mantém a primeira resposta; a próxima consulta traz o estado novo */
        }
      }
    } else if (
      req.method === 'POST' &&
      res.status < 300 &&
      !url.pathname.startsWith('/api/tabula/')
    ) {
      const r = validarConfiguracao(env);
      if (r.ok && r.config.processarNaRequisicao)
        ctx.waitUntil(
          processarFila(env, r.config, 3, contado?.total).catch((e) => console.error('fila', e)),
        );
    }
    return marcarAplicacao(comHsts(res, bruto));
  },

  /** Cron: processa tarefas pendentes em lote limitado (condicionantes 2 e 5). */
  async scheduled(_evento: ScheduledController, bruto: Env, _ctx: ExecutionContext): Promise<void> {
    const contado = bruto.DB ? contarD1(bruto.DB) : null;
    const env: Env = contado ? { ...bruto, DB: contado.db } : bruto;
    const r = validarConfiguracao(env);
    if (!r.ok) {
      console.error('Cron recusado: configuração inválida', r.erros);
      return;
    }
    const trabalhos: Promise<void>[] = [];
    trabalhos.push(
      // Reservas de IA abertas além do prazo são liquidadas pelo limite (conservador).
      new RegistroConsumoD1(env.DB).reconciliarExpiradas(Date.now()).then(() => undefined),
    );
    trabalhos.push(
      // Outbox → tarefas (roteamento de p.28) e depois processamento da fila, em sequência.
      despacharEventos(env.DB, Date.now())
        .then(() =>
          r.config.socialModo === 'simulado' ? enfileirarPublicacoesDevidas(env.DB, Date.now()) : 0,
        )
        .then(() =>
          processarPendentes({
            db: env.DB,
            dono: `cron-${crypto.randomUUID()}`,
            agora: Date.now,
            ...(contado && r.config.limiteConsultasD1 !== null
              ? { deveParar: () => contado.total() >= r.config.limiteConsultasD1! - 20 }
              : {}),
            manipuladores: criarManipuladores(env.DB, r.config, {
              dependencias: resolverAgentes(env, r.config),
              interno: (usuario, metodo, caminho, corpo) =>
                app.interno(env, usuario, metodo, caminho, corpo),
              segredos: () => [...app.segredosConhecidos(), env.CODIGO_ACESSO_TESTE ?? ''],
              ...(contado ? { consultasD1: contado.total } : {}),
              social: criarAdaptador(r.config.socialModo),
            }),
            limiteTarefas: 10,
            orcamentoMs: 20_000,
            leaseMs: 60_000,
          }),
        )
        .then(() => undefined),
    );
    trabalhos.push(
      // Fase 02B: assinaturas antigas (uma vez) e alertas de validade/estoque mínimo (informativos;
      // o bloqueio de uso não depende do Cron).
      preencherAssinaturas(env.DB, Date.now())
        .then(() => gerarAlertas(env.DB, Date.now()))
        // Fase 02C-3: fechamentos preparados automaticamente; aprovação sempre na Central.
        .then(() => prepararFechamentos(env.DB, Date.now()))
        .then(() => undefined),
    );
    // O Cron precisa AGUARDAR o trabalho (limite de 15 min por invocação). Com `waitUntil`, o que sobra depois que o
    // handler retorna é cortado em 30 s, e uma resposta longa da IA seria interrompida e refeita (neurons em dobro).
    await Promise.all(trabalhos.map((t) => t.catch((e) => console.error('cron', e))));
  },
} satisfies ExportedHandler<Env>;
