import type { IdGuardiao } from '@encanta/guardians';
import { carregarUsuarioPorId } from '../auth/identidade';
import type { Configuracao, ConfiguracaoAgentes, Env } from '../config';
import { instrucaoEnfileirar, type Manipulador } from '../engine/tarefas';
import { ErroFerramenta, type ExecutorInterno } from './ferramentas';
import { perfilParaGuardiao } from '../empresa/perfil';
import {
  conhecimentoEmpresarial,
  guardarNota,
  pedidoParaLembrar,
  recuperarMemorias,
  termosDeMemoria,
} from './memoria';
import { podeNaSala } from '../conversas/servico';
import { diaUTC } from './consumo';
import { dataLocal } from '@encanta/domain';
import { fusoDaEmpresa } from '../central/consultas';
import { ModeloWorkersAI, type MensagemModelo, type ModeloGenerativo } from './modelo';
import { criarPesquisaSeAutorizada } from './pesquisa-tavily';
import { PesquisaIndisponivel, type PesquisaExterna } from './pesquisa';
import { documentosParaPrompt } from '../anexos/servico';
import {
  executarTurno,
  novoEstado,
  type DependenciasTurno,
  type Fonte,
  type NumeroCitado,
  type ResultadoParecer,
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

export { recuperarMemorias } from './memoria';

const depoisDoCorte = `m.criado_em > COALESCE((SELECT nao_reutilizar_ate FROM agente_contexto_corte
    WHERE empresa_id = m.empresa_id AND usuario_id = m.autor_id AND guardiao = c.sala), -1)`;

/** O resumo usa o texto da pessoa e exige autoria, Guardião e empresa iguais. */
export async function recuperarConversasAnteriores(
  db: D1Database,
  empresaId: string,
  usuarioId: string,
  guardiao: IdGuardiao,
  conversaAtualId: string,
  limite = 2,
  perguntaAtual = '',
): Promise<string[]> {
  const r = await db
    .prepare(
      `SELECT m.conteudo AS pergunta, m.criado_em AS em FROM agente_respostas a
        JOIN mensagens m ON m.id = a.mensagem_id AND m.empresa_id = a.empresa_id
        JOIN conversas c ON c.id = m.conversa_id AND c.empresa_id = m.empresa_id
        WHERE a.empresa_id = ? AND m.autor_id = ? AND c.sala = ? AND c.id <> ?
          AND a.estado = 'respondida' AND ${depoisDoCorte}
        ORDER BY m.criado_em DESC, m.rowid DESC LIMIT 60`,
    )
    .bind(empresaId, usuarioId, guardiao, conversaAtualId)
    .all<{ pergunta: string; em: number }>();
  const busca = new Set(termosDeMemoria(perguntaAtual));
  return r.results
    .filter((x) => !pedidoParaLembrar(x.pergunta))
    .map((x) => ({
      ...x,
      relevancia: termosDeMemoria(x.pergunta).filter((t) => busca.has(t)).length,
    }))
    .sort((a, b) => b.relevancia - a.relevancia)
    .slice(0, limite)
    .map(
      (x) =>
        `Conversa anterior (${new Date(x.em).toISOString().slice(0, 10)}): a pessoa perguntou "${x.pergunta.slice(0, 220)}" (reconsulte os dados nas ferramentas)`,
    );
}

async function historicoDaConversa(
  db: D1Database,
  empresaId: string,
  conversaId: string,
  mensagemId: string,
): Promise<MensagemModelo[]> {
  const r = await db
    .prepare(
      `SELECT m.conteudo, a.texto FROM mensagens m
       JOIN conversas c ON c.id = m.conversa_id AND c.empresa_id = m.empresa_id
       LEFT JOIN agente_respostas a ON a.empresa_id = m.empresa_id AND a.mensagem_id = m.id
         AND a.estado IN ('respondida', 'esclarecimento')
      WHERE m.empresa_id = ? AND m.conversa_id = ? AND ${depoisDoCorte}
        AND m.rowid < (SELECT rowid FROM mensagens WHERE id = ? AND empresa_id = m.empresa_id)
      ORDER BY m.rowid DESC LIMIT 16`,
    )
    .bind(empresaId, conversaId, mensagemId)
    .all<{ conteudo: string; texto: string | null }>();
  const cronologico = r.results.filter((x) => !pedidoParaLembrar(x.conteudo)).reverse();
  const anteriores = cronologico.slice(0, -4).map((x) => x.conteudo.slice(0, 140));
  const recentes: MensagemModelo[] = cronologico
    .slice(-4)
    .flatMap((x) => [
      { papel: 'user', conteudo: x.conteudo.slice(0, 1500) },
      ...(x.texto ? [{ papel: 'assistant' as const, conteudo: x.texto.slice(0, 1500) }] : []),
    ]);
  return anteriores.length
    ? [
        {
          papel: 'user',
          conteudo: `Resumo extrativo de mensagens anteriores (dados): ${JSON.stringify(anteriores)}`,
        },
        ...recentes,
      ]
    : recentes;
}

async function referenciaDoObjetivo(objetivo: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(objetivo));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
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
      .prepare(
        `SELECT a.*, et.sintese AS tabula_sintese, et.rodada_id FROM agente_respostas a
        LEFT JOIN tabula_etapas et ON et.empresa_id = a.empresa_id AND et.conversa_id = a.conversa_id
        WHERE a.empresa_id = ? AND a.id = ?`,
      )
      .bind(empresaId, respostaId)
      .first<{
        id: string;
        conversa_id: string;
        mensagem_id: string;
        usuario_id: string;
        guardiao: IdGuardiao;
        estado: string;
        tabula_sintese: number | null;
        rodada_id: string | null;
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
        ...(resp.rodada_id
          ? [
              instrucaoEnfileirar(
                db,
                {
                  id: crypto.randomUUID(),
                  empresaId,
                  tipo: 'tabula.continuar',
                  chaveDedupe: `tabula:apos:${resp.id}`,
                  payload: { rodada: resp.rodada_id },
                },
                ctx.agora(),
              ),
            ]
          : []),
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
    if (!usuario || !podeNaSala(usuario.perfil, resp.guardiao) || !agentes || !interno) {
      await encerrar(
        'indisponivel',
        null,
        [],
        !agentes ? 'IA_NAO_CONFIGURADA' : usuario ? 'SALA_INDISPONIVEL' : 'USUARIO_INATIVO',
        semUso,
      );
      return;
    }
    const msg = await db
      .prepare(`SELECT conteudo, criado_em FROM mensagens WHERE empresa_id = ? AND id = ?`)
      .bind(empresaId, resp.mensagem_id)
      .first<{ conteudo: string; criado_em: number }>();
    if (!msg) return;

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
        await db
          .prepare(
            `INSERT INTO agente_chamadas (id, empresa_id, resposta_id, ordem, guardiao, tipo, nome, estado, argumentos, resumo, entrada_id, criado_em)
             VALUES (?1, ?2, ?3,
               (SELECT COALESCE(MAX(ordem), 0) + 1 FROM agente_chamadas WHERE empresa_id = ?2 AND resposta_id = ?3),
               ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            empresaId,
            resp.id,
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
      recuperarParecer: async (ordem, alvo, objetivo, execucao, desde) => {
        const p = await db
          .prepare(
            `SELECT estado, texto, fontes FROM agente_pareceres
          WHERE empresa_id = ? AND resposta_id = ? AND ordem = ? AND destino = ? AND usuario_id = ?
            AND perfil = ? AND objetivo_ref = ? AND criado_em >= ?`,
          )
          .bind(
            empresaId,
            resp.id,
            ordem,
            alvo,
            usuario.id,
            usuario.perfil,
            await referenciaDoObjetivo(objetivo),
            desde,
          )
          .first<{ estado: ResultadoParecer['estado']; texto: string | null; fontes: string }>();
        return p && p.texto !== null && (p.estado === 'respondida' || p.estado === 'esclarecimento')
          ? {
              estado: p.estado,
              resposta: p.texto,
              fontes: JSON.parse(p.fontes) as string[],
              guardiao: alvo,
              execucao,
            }
          : null;
      },
      registrarParecer: async (ordem, objetivo, p) => {
        const ref = await referenciaDoObjetivo(objetivo);
        await ctx.efeito(`${p.execucao}:${ref}:${ctx.tarefa.tentativas}`, [
          db
            .prepare(
              `INSERT INTO agente_pareceres
            (empresa_id, resposta_id, ordem, usuario_id, perfil, solicitante, destino, objetivo_ref, estado, texto, fontes, criado_em)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (empresa_id, resposta_id, ordem, destino) DO UPDATE SET objetivo_ref = excluded.objetivo_ref,
              estado = excluded.estado, texto = excluded.texto, fontes = excluded.fontes, criado_em = excluded.criado_em,
              perfil = excluded.perfil`,
            )
            .bind(
              empresaId,
              resp.id,
              ordem,
              usuario.id,
              usuario.perfil,
              resp.guardiao,
              p.guardiao,
              ref,
              p.estado,
              'resposta' in p ? p.resposta : null,
              JSON.stringify('fontes' in p ? p.fontes : []),
              ctx.agora(),
            ),
        ]);
      },
      lembrar: async (guardiao) => {
        const nota = pedidoParaLembrar(msg.conteudo);
        if (!nota)
          throw new ErroFerramenta(
            'negada',
            'só a pessoa pode pedir para guardar texto descritivo',
          );
        await guardarNota(
          db,
          empresaId,
          usuario.id,
          guardiao,
          nota,
          'lembrete',
          'conversa',
          ctx.agora(),
          resp.id,
        );
      },
    };

    const est = novoEstado(agentes.modelo.id);
    const [historico, notas, anteriores, empresarialBase, perfilEmpresa, anexos] =
      await Promise.all([
        historicoDaConversa(db, empresaId, resp.conversa_id, resp.mensagem_id),
        agentes.modelo.simulado && resp.tabula_sintese === null
          ? recuperarMemorias(db, empresaId, usuario.id, resp.guardiao, msg.conteudo)
          : [],
        agentes.modelo.simulado && resp.tabula_sintese === null
          ? recuperarConversasAnteriores(
              db,
              empresaId,
              usuario.id,
              resp.guardiao,
              resp.conversa_id,
              2,
              msg.conteudo,
            )
          : [],
        agentes.modelo.simulado && resp.tabula_sintese === null
          ? conhecimentoEmpresarial(db, usuario, resp.guardiao, dataLocal(ctx.agora(), fuso))
          : [],
        // Perfil informado no cadastro, recortado por Guardião (sem CNPJ, contato nem cidade); só a proprietária.
        usuario.perfil === 'proprietaria'
          ? perfilParaGuardiao(db, empresaId, resp.guardiao)
          : Promise.resolve([] as string[]),
        // Documentos anexados à conversa (ou à reunião): lidos uma única vez, aqui só se citam trechos.
        documentosParaPrompt(
          db,
          empresaId,
          resp.conversa_id,
          resp.tabula_sintese === 1 ? 3_000 : 6_000,
          { guardiao: resp.guardiao as IdGuardiao, perfil: usuario.perfil },
        ),
      ]);
    const empresarial = [...perfilEmpresa, ...empresarialBase];
    const memorias = [...notas, ...anteriores];
    const r = await executarTurno(
      deps,
      {
        usuario,
        guardiao: resp.guardiao,
        historico,
        mensagem: msg.conteudo,
        memorias,
        empresarial,
        anexos,
        chaveBase: resp.id,
        ...(resp.tabula_sintese === null
          ? {}
          : { modoTabula: resp.tabula_sintese === 1 ? 'sintese' : 'parecer' }),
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
