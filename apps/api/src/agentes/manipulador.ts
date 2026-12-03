import type { IdGuardiao } from '@encanta/guardians';
import { carregarUsuarioPorId } from '../auth/identidade';
import type { Configuracao, ConfiguracaoAgentes, Env } from '../config';
import type { Manipulador } from '../engine/tarefas';
import type { ExecutorInterno } from './ferramentas';
import { diaUTC } from './consumo';
import { dataLocal } from '@encanta/domain';
import { fusoDaEmpresa } from '../central/consultas';
import { ModeloWorkersAI, type MensagemModelo, type ModeloGenerativo } from './modelo';
import { criarPesquisaSeAutorizada } from './pesquisa-tavily';
import { PesquisaIndisponivel, type PesquisaExterna } from './pesquisa';
import {
  executarTurno,
  novoEstado,
  type DependenciasTurno,
  type Fonte,
  type NumeroCitado,
} from './turno';

/**
 * Tarefa `agente.responder`: roda o turno do guardião para UMA mensagem da conversa, no mesmo motor
 * de fila (lease, retomada, idempotência) das demais tarefas. O resultado é gravado uma vez
 * (`agente_respostas` só muda de `pendente` para o estado final). Falha do provedor ou limite de
 * consumo viram um estado de INDISPONIBILIDADE explícito: nunca uma resposta pronta.
 */
export interface DependenciasAgentes {
  config: ConfiguracaoAgentes;
  modelo: ModeloGenerativo;
  pesquisa: PesquisaExterna;
}

/** Dependências reais (Workers AI) só quando a configuração as liberou; testes injetam o modelo. */
export function resolverAgentes(
  env: Env,
  config: Configuracao,
  injetado?: DependenciasAgentes,
): DependenciasAgentes | null {
  if (injetado) return injetado;
  if (config.provedorIA !== 'workers-ai' || !config.agentes || !env.AI) return null;
  return {
    config: config.agentes,
    modelo: new ModeloWorkersAI(env.AI, config.agentes.modelo, {
      formato: config.agentes.formato,
      esforco: config.agentes.esforco,
      timeoutMs: config.agentes.timeoutMs,
      jsonNativo: config.agentes.jsonNativo,
      enviarEsforco: config.agentes.enviarEsforco,
    }),
    pesquisa: criarPesquisaSeAutorizada(env) ?? PesquisaIndisponivel,
  };
}

const palavras = (t: string): Set<string> =>
  new Set(
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length >= 4),
  );

/** Recuperação CONTEXTUAL: até 4 notas mais parecidas com a mensagem + as 2 mais recentes. */
export async function recuperarMemorias(
  db: D1Database,
  empresaId: string,
  usuarioId: string,
  guardiao: IdGuardiao,
  mensagem: string,
): Promise<string[]> {
  const r = await db
    .prepare(
      `SELECT conteudo FROM agente_memorias WHERE empresa_id = ? AND usuario_id = ? AND guardiao = ? ORDER BY criado_em DESC, id DESC LIMIT 60`,
    )
    .bind(empresaId, usuarioId, guardiao)
    .all<{ conteudo: string }>();
  const q = palavras(mensagem);
  const pontuadas = r.results.map((m, i) => ({
    m: m.conteudo,
    i,
    s: [...palavras(m.conteudo)].filter((p) => q.has(p)).length,
  }));
  const parecidas = pontuadas
    .filter((p) => p.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, 4);
  const recentes = pontuadas.slice(0, 2);
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const p of [...parecidas, ...recentes]) {
    if (vistos.has(p.m)) continue;
    vistos.add(p.m);
    saida.push(p.m);
  }
  return saida;
}

/**
 * Recuperação ENTRE CONVERSAS: resumo das últimas conversas anteriores DESTA pessoa com ESTE
 * guardião (autoria e isolamento: só `usuario_id` e `guardiao` iguais; nunca de outra pessoa nem
 * de outro guardião). É contexto antigo e pode estar desatualizado: números devem ser
 * reconsultados nas ferramentas.
 */
export async function recuperarConversasAnteriores(
  db: D1Database,
  empresaId: string,
  usuarioId: string,
  guardiao: IdGuardiao,
  conversaAtualId: string,
  limite = 2,
): Promise<string[]> {
  const r = await db
    .prepare(
      `SELECT m.conteudo AS pergunta, a.texto AS resposta, a.criado_em AS em
         FROM agente_respostas a
         JOIN mensagens m ON m.id = a.mensagem_id AND m.empresa_id = a.empresa_id
        WHERE a.empresa_id = ? AND a.usuario_id = ? AND a.guardiao = ? AND a.conversa_id <> ?
          AND a.estado = 'respondida' AND a.texto IS NOT NULL
        ORDER BY a.criado_em DESC, a.id DESC LIMIT ?`,
    )
    .bind(empresaId, usuarioId, guardiao, conversaAtualId, limite)
    .all<{ pergunta: string; resposta: string; em: number }>();
  return r.results.map(
    (x) =>
      `Conversa anterior (${new Date(x.em).toISOString().slice(0, 10)}): a pessoa perguntou "${x.pergunta.slice(0, 160)}" e você respondeu "${x.resposta.slice(0, 220)}" (reconsulte os números nas ferramentas)`,
  );
}

async function historicoDaConversa(
  db: D1Database,
  empresaId: string,
  conversaId: string,
  mensagemId: string,
  criadoEm: number,
): Promise<MensagemModelo[]> {
  const [u, a] = await Promise.all([
    db
      .prepare(
        `SELECT conteudo, criado_em FROM mensagens WHERE empresa_id = ? AND conversa_id = ? AND id <> ? AND criado_em <= ? ORDER BY criado_em DESC, id DESC LIMIT 6`,
      )
      .bind(empresaId, conversaId, mensagemId, criadoEm)
      .all<{ conteudo: string; criado_em: number }>(),
    db
      .prepare(
        `SELECT texto AS conteudo, criado_em FROM agente_respostas WHERE empresa_id = ? AND conversa_id = ? AND mensagem_id <> ? AND estado IN ('respondida', 'esclarecimento') ORDER BY criado_em DESC, id DESC LIMIT 6`,
      )
      .bind(empresaId, conversaId, mensagemId)
      .all<{ conteudo: string; criado_em: number }>(),
  ]);
  return [
    ...u.results.map((m) => ({ ...m, papel: 'user' as const })),
    ...a.results.map((m) => ({ ...m, papel: 'assistant' as const })),
  ]
    .sort((x, y) => x.criado_em - y.criado_em)
    .slice(-8)
    .map((m) => ({ papel: m.papel, conteudo: m.conteudo.slice(0, 1_500) }));
}

export function criarManipuladorAgente(
  db: D1Database,
  config: Configuracao,
  agentes: DependenciasAgentes | null,
  interno: ExecutorInterno | null,
  segredos?: () => readonly string[],
  consultasD1?: () => number,
): Manipulador {
  return async (ctx) => {
    const empresaId = ctx.tarefa.empresa_id;
    if (!empresaId) throw new Error('TAREFA_SEM_ESCOPO_DE_EMPRESA');
    const { respostaId } = JSON.parse(ctx.tarefa.payload) as { respostaId: string };
    const resp = await db
      .prepare(`SELECT * FROM agente_respostas WHERE empresa_id = ? AND id = ?`)
      .bind(empresaId, respostaId)
      .first<{
        id: string;
        conversa_id: string;
        mensagem_id: string;
        usuario_id: string;
        guardiao: IdGuardiao;
        estado: string;
        criado_em: number;
      }>();
    if (!resp || resp.estado !== 'pendente') return; // já respondida (retomada idempotente)

    const encerrar = async (
      estado: 'respondida' | 'esclarecimento' | 'indisponivel' | 'falhou',
      texto: string | null,
      fontes: Fonte[],
      erro: string | null,
      uso: {
        modelo: string;
        tokensEntrada: number;
        tokensSaida: number;
        tokensRaciocinio: number;
        neurons: number;
      },
      numeros: NumeroCitado[] = [],
    ) => {
      await ctx.efeito(`agente:${resp.id}:final`, [
        db
          .prepare(
            `UPDATE agente_respostas SET estado = ?, texto = ?, fontes = ?, erro = ?, modelo = ?, tokens_entrada = ?, tokens_saida = ?, tokens_raciocinio = ?, neurons_estimados = ?, numeros = ?, atualizado_em = ?
              WHERE empresa_id = ? AND id = ? AND estado = 'pendente'`,
          )
          .bind(
            estado,
            texto,
            JSON.stringify(fontes),
            erro,
            uso.modelo,
            uso.tokensEntrada,
            uso.tokensSaida,
            uso.tokensRaciocinio,
            uso.neurons,
            JSON.stringify(numeros),
            ctx.agora(),
            empresaId,
            resp.id,
          ),
        db
          .prepare(
            `UPDATE entradas SET status = 'processada' WHERE empresa_id = ? AND status = 'recebida'
               AND id = (SELECT entrada_id FROM mensagens WHERE empresa_id = ? AND id = ?)`,
          )
          .bind(empresaId, empresaId, resp.mensagem_id),
      ]);
    };
    const semUso = {
      modelo: agentes?.modelo.id ?? 'nenhum',
      tokensEntrada: 0,
      tokensSaida: 0,
      tokensRaciocinio: 0,
      neurons: 0,
    };

    const usuario = await carregarUsuarioPorId(db, empresaId, resp.usuario_id);
    if (!usuario || !agentes || !interno) {
      await encerrar(
        'indisponivel',
        null,
        [],
        !agentes ? 'IA_NAO_CONFIGURADA' : 'USUARIO_INATIVO',
        semUso,
      );
      return;
    }
    const msg = await db
      .prepare(`SELECT conteudo, criado_em FROM mensagens WHERE empresa_id = ? AND id = ?`)
      .bind(empresaId, resp.mensagem_id)
      .first<{ conteudo: string; criado_em: number }>();
    if (!msg) return;

    const ordem = await db
      .prepare(
        `SELECT COALESCE(MAX(ordem), 0) AS n FROM agente_chamadas WHERE empresa_id = ? AND resposta_id = ?`,
      )
      .bind(empresaId, resp.id)
      .first<{ n: number }>();
    let n = ordem?.n ?? 0;
    const fuso = await fusoDaEmpresa(db, empresaId);
    const deps: DependenciasTurno = {
      db,
      config: agentes.config,
      modelo: agentes.modelo,
      pesquisa: agentes.pesquisa,
      interno,
      ...(segredos ? { segredos } : {}),
      ...(consultasD1 && config.limiteConsultasD1 !== null
        ? { consultasD1, limiteConsultasD1: config.limiteConsultasD1 }
        : {}),
      agora: ctx.agora,
      dia: () => diaUTC(ctx.agora()),
      hoje: () => dataLocal(ctx.agora(), fuso),
      registrar: async (r) => {
        n += 1;
        await db
          .prepare(
            `INSERT INTO agente_chamadas (id, empresa_id, resposta_id, ordem, guardiao, tipo, nome, estado, argumentos, resumo, entrada_id, criado_em)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            empresaId,
            resp.id,
            n,
            r.guardiao,
            r.tipo,
            r.nome.slice(0, 80),
            r.estado,
            r.argumentos === undefined ? null : JSON.stringify(r.argumentos).slice(0, 600),
            r.resumo.slice(0, 400),
            r.entradaId ?? null,
            ctx.agora(),
          )
          .run();
      },
      lembrar: async (guardiao, nota) => {
        // Sem duplicar a mesma nota (comparação sem diferença de maiúsculas e espaços).
        const ja = await db
          .prepare(
            `SELECT 1 AS x FROM agente_memorias WHERE empresa_id = ? AND usuario_id = ? AND guardiao = ? AND lower(trim(conteudo)) = ? LIMIT 1`,
          )
          .bind(empresaId, usuario.id, guardiao, nota.trim().toLowerCase())
          .first();
        if (ja) return;
        await db
          .prepare(
            `INSERT INTO agente_memorias (id, empresa_id, usuario_id, guardiao, conteudo, resposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(crypto.randomUUID(), empresaId, usuario.id, guardiao, nota, resp.id, ctx.agora())
          .run();
      },
    };

    const est = novoEstado(agentes.modelo.id);
    const [historico, notas, anteriores] = await Promise.all([
      historicoDaConversa(db, empresaId, resp.conversa_id, resp.mensagem_id, msg.criado_em),
      recuperarMemorias(db, empresaId, usuario.id, resp.guardiao, msg.conteudo),
      recuperarConversasAnteriores(db, empresaId, usuario.id, resp.guardiao, resp.conversa_id),
    ]);
    const memorias = [...notas, ...anteriores];
    const r = await executarTurno(
      deps,
      {
        usuario,
        guardiao: resp.guardiao,
        historico,
        mensagem: msg.conteudo,
        memorias,
        chaveBase: resp.id,
      },
      est,
    );
    const uso = {
      modelo: est.modelo,
      tokensEntrada: est.tokensEntrada,
      tokensSaida: est.tokensSaida,
      tokensRaciocinio: est.tokensRaciocinio,
      neurons: est.neurons,
    };
    if (r.estado === 'respondida' || r.estado === 'esclarecimento')
      await encerrar(r.estado, r.texto, r.fontes, null, uso, r.numeros);
    else if (r.estado === 'indisponivel') await encerrar('indisponivel', null, [], r.codigo, uso);
    else await encerrar('falhou', null, [], r.codigo, uso);
  };
}
