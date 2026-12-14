import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { GUARDIOES } from '@encanta/guardians';
import type { Permissao } from '../auth/rbac';
import { ErroCentral } from '../central/tipos';
import { enviarMensagemConversa } from '../conversas/mensagens';
import { resolverAgentes } from '../agentes/manipulador';
import { consumoDoDia, diaUTC } from '../agentes/consumo';
import { sinaisDoConselho } from '../agentes/sinais';
import {
  liberarLeituraDeTerceiros,
  naoEncontrado,
  podeNaSala,
  privado,
  salasDoPerfil,
  situacaoDaEntrada,
  type Ambiente,
  type C,
  type OpcoesApp,
} from '../conversas/servico';
import { fatiar, lerPagina } from './paginacao';

/**
 * Rotas da Fase 03E: Conselho dos Guardiões (conversas por autoria, C5) e revisão da trilha de
 * leitura (C6). Sem permissões novas: `entradas:criar`/`entradas:ler` (C11: Atendimento e
 * Marketing seguem negados) e `auditoria:ler` (proprietária). A IA é a SIMULADA existente: o texto
 * vira uma entrada comum, interpretada só por fixtures, e todo efeito passa pela Central.
 */
const CorpoConversa = z.object({ sala: z.string().min(1).max(40) }).strict();
const CorpoMensagem = z
  .object({
    texto: z.string().trim().min(1).max(4000),
    chave_idempotencia: z.string().trim().min(8).max(60).optional(),
  })
  .strict();

/**
 * Situação das PROPOSTAS geradas por uma entrada (código fixo): enviada ≠ aprovada ≠ executada.
 * Só códigos, nunca texto de proposta.
 */
async function situacaoDasPropostas(
  db: D1Database,
  empresaId: string,
  entradaId: string,
): Promise<string> {
  const e = await db
    .prepare(`SELECT status FROM entradas WHERE empresa_id = ? AND id = ?`)
    .bind(empresaId, entradaId)
    .first<{ status: string }>();
  if (!e) return 'desconhecida';
  if (e.status === 'falhou') return 'entrada_recusada';
  const ps = await db
    .prepare(
      `SELECT p.estado_decisao d, p.estado_execucao x FROM propostas p JOIN grupos_aprovacao g ON g.id = p.grupo_id AND g.empresa_id = p.empresa_id
        WHERE g.empresa_id = ? AND g.entrada_id = ?`,
    )
    .bind(empresaId, entradaId)
    .all<{ d: string; x: string }>();
  const l = ps.results;
  if (l.length === 0) return e.status === 'recebida' ? 'enviada_em_processamento' : 'sem_proposta';
  if (l.some((p) => ['pendente', 'em_revisao', 'adiada'].includes(p.d)))
    return 'aguardando_decisao';
  const vivas = l.filter((p) => p.d === 'aprovada');
  if (vivas.length === 0) return 'rejeitada_ou_invalidada';
  if (vivas.some((p) => p.x === 'falhou' || p.x === 'parcial'))
    return 'aprovada_com_falha_na_execucao';
  if (vivas.every((p) => p.x === 'concluida')) return 'executada';
  return 'aprovada_execucao_pendente';
}

const corpo = async <T>(c: C, schema: z.ZodType<T>): Promise<T> => {
  const r = schema.safeParse(await c.req.json().catch(() => undefined));
  if (!r.success)
    throw new ErroCentral(400, 'ENTRADA_INVALIDA', { problemas: r.error.issues.slice(0, 10) });
  return r.data;
};

/** Cota efetiva da empresa: a definida em `ia_cotas_empresa` (nunca acima do teto global) ou o padrão. */
async function limiteDaEmpresa(
  db: D1Database,
  empresaId: string,
  cfg: { limiteNeuronsDia: number; limiteNeuronsEmpresaDia: number } | undefined,
): Promise<number> {
  if (!cfg) return 0;
  const r = await db
    .prepare(`SELECT limite_neurons_dia AS n FROM ia_cotas_empresa WHERE empresa_id = ?`)
    .bind(empresaId)
    .first<{ n: number }>();
  return Math.min(cfg.limiteNeuronsDia, r?.n ?? cfg.limiteNeuronsEmpresaDia);
}

export function registrarRotas03E(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
  relogio: () => number,
  opcoes: OpcoesApp = {},
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;

  app.get('/api/conselho/salas', autenticado, permissao('entradas:ler'), (c) => {
    privado(c);
    return c.json({
      salas: salasDoPerfil(u(c).perfil).map((id) => ({ id, nome: GUARDIOES[id].titulo })),
    });
  });

  app.get('/api/conselho/sinais', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    return c.json({ sinais: await sinaisDoConselho(db(c), u(c), relogio()) });
  });

  app.post('/api/conversas', autenticado, permissao('entradas:criar'), async (c) => {
    privado(c);
    const b = await corpo(c, CorpoConversa);
    // Sala inexistente ou fora do perfil: o mesmo 404 (não revela quais salas existem).
    if (!podeNaSala(u(c).perfil, b.sala)) throw naoEncontrado();
    const id = crypto.randomUUID();
    const agora = relogio();
    await db(c)
      .prepare(
        `INSERT INTO conversas (id, empresa_id, sala, autor_id, criado_em) VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(id, u(c).empresaId, b.sala, u(c).id, agora)
      .run();
    return c.json({ id, sala: b.sala, criado_em: agora }, 201);
  });

  app.get('/api/conversas', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    const pg = lerPagina(c, { padrao: 50, maximo: 100, partesDoCursor: 2 });
    const [cEm, cId] = pg.cursor ?? [null, null];
    const r = await db(c)
      .prepare(
        `SELECT c.id, c.sala, c.criado_em,
                (SELECT COUNT(*) FROM mensagens m WHERE m.empresa_id = c.empresa_id AND m.conversa_id = c.id) AS total_mensagens
           FROM conversas c
          WHERE c.empresa_id = ?1 AND c.autor_id = ?2
            AND (?3 IS NULL OR c.criado_em < CAST(?3 AS INTEGER) OR (c.criado_em = CAST(?3 AS INTEGER) AND c.id > ?4))
          ORDER BY c.criado_em DESC, c.id LIMIT ?5`,
      )
      .bind(u(c).empresaId, u(c).id, cEm, cId, pg.limite + 1)
      .all<{ id: string; sala: string; criado_em: number; total_mensagens: number }>();
    const { itens, proximo_cursor } = fatiar(r.results, pg.limite, (x) => [
      String(x.criado_em),
      x.id,
    ]);
    return c.json({
      // `oculta`: a sala deixou de ser permitida ao perfil; o conteúdo não é mais entregue.
      conversas: itens.map((x) => ({ ...x, oculta: !podeNaSala(u(c).perfil, x.sala) })),
      proximo_cursor,
    });
  });

  app.get('/api/conversas/:id', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    const conv = await db(c)
      .prepare(
        `SELECT id, sala, autor_id, criado_em FROM conversas WHERE empresa_id = ? AND id = ?`,
      )
      .bind(u(c).empresaId, c.req.param('id'))
      .first<{ id: string; sala: string; autor_id: string; criado_em: number }>();
    if (!conv) throw naoEncontrado();
    if (conv.autor_id !== u(c).id)
      await liberarLeituraDeTerceiros(
        c,
        opcoes,
        { tipo: 'conversa', id: conv.id, autorId: conv.autor_id },
        relogio(),
      );
    // Permissão removida: a conversa continua sendo dela, mas o conteúdo fica oculto.
    const oculta = conv.autor_id === u(c).id && !podeNaSala(u(c).perfil, conv.sala);
    // A018-04: as mensagens MAIS RECENTES primeiro (página de `limite`), com cursor para as
    // anteriores; ordem estável (criado_em, id). A página sai em ordem cronológica.
    const pg = lerPagina(c, { padrao: 50, maximo: 100, partesDoCursor: 2 });
    const [cEm, cId] = pg.cursor ?? [null, null];
    const [ms, total] = await Promise.all([
      db(c)
        .prepare(
          `SELECT id, conteudo, entrada_id, criado_em FROM mensagens
            WHERE empresa_id = ?1 AND conversa_id = ?2
              AND (?3 IS NULL OR criado_em < CAST(?3 AS INTEGER) OR (criado_em = CAST(?3 AS INTEGER) AND id < ?4))
            ORDER BY criado_em DESC, id DESC LIMIT ?5`,
        )
        .bind(u(c).empresaId, conv.id, cEm, cId, pg.limite + 1)
        .all<{ id: string; conteudo: string; entrada_id: string | null; criado_em: number }>(),
      db(c)
        .prepare(`SELECT COUNT(*) AS n FROM mensagens WHERE empresa_id = ? AND conversa_id = ?`)
        .bind(u(c).empresaId, conv.id)
        .first<{ n: number }>(),
    ]);
    const { itens, proximo_cursor } = fatiar(ms.results, pg.limite, (x) => [
      String(x.criado_em),
      x.id,
    ]);
    const cronologicas = [...itens].reverse();
    // Respostas dos guardiões (agentes reais) e o RASTRO verificável do que fizeram: consultas,
    // cálculos, propostas e recusas. Nunca o raciocínio interno do modelo.
    const respostas = new Map<string, Record<string, unknown>>();
    if (!oculta && cronologicas.length > 0) {
      const ids = cronologicas.map((m) => m.id);
      const marcas = ids.map(() => '?').join(',');
      const rs = await db(c)
        .prepare(
          `SELECT a.id, a.mensagem_id, a.guardiao, a.estado, a.texto, a.fontes, a.numeros, a.erro, a.modelo, a.criado_em,
                  CASE WHEN a.estado = 'pendente' AND t.status = 'falhou' THEN 1 ELSE 0 END AS pode_retomar,
                  EXISTS (SELECT 1 FROM tabula_etapas et WHERE et.empresa_id = a.empresa_id AND et.conversa_id = a.conversa_id) AS conversa_tabula
             FROM agente_respostas a
             LEFT JOIN tarefas t ON t.empresa_id = a.empresa_id AND t.chave_dedupe = 'agente:' || a.id
            WHERE a.empresa_id = ? AND a.mensagem_id IN (${marcas})`,
        )
        .bind(u(c).empresaId, ...ids)
        .all<{
          id: string;
          mensagem_id: string;
          guardiao: string;
          estado: string;
          texto: string | null;
          fontes: string;
          numeros: string;
          erro: string | null;
          modelo: string | null;
          criado_em: number;
          pode_retomar: number;
          conversa_tabula: number;
        }>();
      const ch = rs.results.length
        ? await db(c)
            .prepare(
              `SELECT resposta_id, ordem, guardiao, tipo, nome, estado, resumo, entrada_id FROM agente_chamadas WHERE empresa_id = ? AND resposta_id IN (${rs.results.map(() => '?').join(',')}) ORDER BY ordem`,
            )
            .bind(u(c).empresaId, ...rs.results.map((r) => r.id))
            .all<{
              resposta_id: string;
              ordem: number;
              guardiao: string;
              tipo: string;
              nome: string;
              estado: string;
              resumo: string;
              entrada_id: string | null;
            }>()
        : { results: [] };
      const pareceres =
        rs.results.length && conv.autor_id === u(c).id
          ? (
              await db(c)
                .prepare(
                  `SELECT resposta_id, ordem, solicitante, destino, estado, texto, fontes, criado_em
            FROM agente_pareceres WHERE empresa_id = ? AND usuario_id = ? AND perfil = ?
              AND resposta_id IN (SELECT value FROM json_each(?)) ORDER BY ordem, criado_em`,
                )
                .bind(
                  u(c).empresaId,
                  u(c).id,
                  u(c).perfil,
                  JSON.stringify(rs.results.map((r) => r.id)),
                )
                .all<{
                  resposta_id: string;
                  ordem: number;
                  solicitante: string;
                  destino: string;
                  estado: string;
                  texto: string | null;
                  fontes: string;
                  criado_em: number;
                }>()
            ).results
          : [];
      // Situação das propostas geradas (enviada ≠ aprovada ≠ executada), uma vez por entrada.
      const situacoes = new Map<string, string>();
      for (const x of ch.results)
        if (x.entrada_id && !situacoes.has(x.entrada_id))
          situacoes.set(
            x.entrada_id,
            await situacaoDasPropostas(db(c), u(c).empresaId, x.entrada_id),
          );
      for (const r of rs.results)
        respostas.set(r.mensagem_id, {
          id: r.id,
          guardiao: r.guardiao,
          estado: r.pode_retomar === 1 ? 'falhou' : r.estado,
          pode_retomar:
            r.pode_retomar === 1 && conv.autor_id === u(c).id && r.conversa_tabula === 0,
          texto: r.texto,
          fontes: JSON.parse(r.fontes) as unknown,
          numeros: JSON.parse(r.numeros) as unknown,
          erro: r.pode_retomar === 1 ? 'PROCESSAMENTO_INTERROMPIDO' : r.erro,
          modelo: r.modelo,
          criado_em: r.criado_em,
          pareceres: pareceres
            .filter((p) => p.resposta_id === r.id && podeNaSala(u(c).perfil, p.destino))
            .map((p) => ({
              execucao: `${p.resposta_id}:parecer:${p.ordem}:${p.destino}`,
              solicitante: p.solicitante,
              destino: p.destino,
              estado: p.estado,
              texto: p.texto,
              fontes: JSON.parse(p.fontes) as unknown,
              criado_em: p.criado_em,
            })),
          acoes: ch.results
            .filter((x) => x.resposta_id === r.id)
            .map((x) => ({
              ordem: x.ordem,
              guardiao: x.guardiao,
              tipo: x.tipo,
              nome: x.nome,
              estado: x.estado,
              resumo: x.resumo,
              entrada_id: x.entrada_id,
              situacao_proposta: x.entrada_id
                ? (situacoes.get(x.entrada_id) ?? 'desconhecida')
                : null,
            })),
        });
    }
    const mensagens = [];
    for (const m of cronologicas) {
      const s =
        !oculta && m.entrada_id
          ? await situacaoDaEntrada(db(c), u(c).empresaId, m.entrada_id, u(c).perfil)
          : null;
      mensagens.push({
        id: m.id,
        criado_em: m.criado_em,
        conteudo: oculta ? null : m.conteudo,
        conteudo_oculto: oculta,
        entrada: s,
        resposta: respostas.get(m.id) ?? null,
      });
    }
    return c.json({
      conversa: { id: conv.id, sala: conv.sala, criado_em: conv.criado_em, oculta },
      mensagens,
      total_mensagens: total?.n ?? 0,
      proximo_cursor,
    });
  });

  app.post('/api/conversas/:id/mensagens', autenticado, permissao('entradas:criar'), async (c) => {
    privado(c);
    const b = await corpo(c, CorpoMensagem);
    const conv = await db(c)
      .prepare(`SELECT id, sala, autor_id FROM conversas WHERE empresa_id = ? AND id = ?`)
      .bind(u(c).empresaId, c.req.param('id'))
      .first<{ id: string; sala: string; autor_id: string }>();
    // Só a autora/o autor escreve; sala fora do perfil também é 404 (uniforme).
    if (!conv || conv.autor_id !== u(c).id || !podeNaSala(u(c).perfil, conv.sala))
      throw naoEncontrado();
    if (
      await db(c)
        .prepare('SELECT 1 FROM tabula_etapas WHERE empresa_id = ? AND conversa_id = ?')
        .bind(u(c).empresaId, conv.id)
        .first()
    )
      throw new ErroCentral(409, 'CONVERSA_DA_TABULA');
    const agora = relogio();
    const r = await enviarMensagemConversa(
      db(c),
      u(c),
      conv,
      b,
      resolverAgentes(c.env, c.get('config'), opcoes.agentes) !== null,
      agora,
    );
    return c.json(r, r.reenvio ? 200 : 202);
  });

  app.post(
    '/api/conversas/:id/retomar/:resposta',
    autenticado,
    permissao('entradas:criar'),
    async (c) => {
      privado(c);
      const { empresaId, id, perfil } = u(c);
      const conversa = c.req.param('id');
      const resposta = c.req.param('resposta');
      const a = await db(c)
        .prepare(
          `SELECT a.guardiao FROM agente_respostas a
      JOIN conversas cv ON cv.empresa_id = a.empresa_id AND cv.id = a.conversa_id
      WHERE a.empresa_id = ? AND cv.autor_id = ? AND cv.id = ? AND a.id = ?
        AND NOT EXISTS (SELECT 1 FROM tabula_etapas et WHERE et.empresa_id = cv.empresa_id AND et.conversa_id = cv.id)`,
        )
        .bind(empresaId, id, conversa, resposta)
        .first<{ guardiao: string }>();
      if (!a || !podeNaSala(perfil, a.guardiao)) throw naoEncontrado();
      const agora = relogio();
      const alterada = await db(c)
        .prepare(
          `UPDATE tarefas SET status = 'pendente', tentativas = 0,
        proxima_tentativa_em = ?, atualizado_em = ?, ultimo_erro = NULL
      WHERE empresa_id = ? AND chave_dedupe = ? AND tipo = 'agente.responder' AND status = 'falhou'
        AND EXISTS (SELECT 1 FROM agente_respostas a WHERE a.empresa_id = tarefas.empresa_id
          AND a.id = ? AND a.estado = 'pendente')`,
        )
        .bind(agora, agora, empresaId, `agente:${resposta}`, resposta)
        .run();
      return c.json({ retomada: alterada.meta.changes === 1 });
    },
  );

  // C6: revisão da trilha de leitura pela proprietária (só ids; nunca o conteúdo lido).
  app.get('/api/auditoria/leituras', autenticado, permissao('auditoria:ler'), async (c) => {
    privado(c);
    const r = await db(c)
      .prepare(
        `SELECT id, leitor_id, alvo_tipo, alvo_id, autor_id, ocorrido_em FROM auditoria_leituras WHERE empresa_id = ? ORDER BY ocorrido_em DESC, id LIMIT 100`,
      )
      .bind(u(c).empresaId)
      .all();
    return c.json({ leituras: r.results });
  });

  // Estado dos agentes (qualquer pessoa com acesso ao Conselho): ativos? modelo real ou de teste?
  app.get('/api/agentes', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    const a = resolverAgentes(c.env, c.get('config'), opcoes.agentes);
    return c.json({
      ativos: a !== null,
      modo: a === null ? 'desativado' : a.modelo.simulado ? 'teste' : 'real',
      modelo: a?.modelo.id ?? null,
      pesquisa_externa: a?.pesquisa.id ?? 'indisponivel',
    });
  });

  // Consumo do dia contra os limites (só a proprietária): base do custo zero.
  app.get('/api/agentes/consumo', autenticado, permissao('auditoria:ler'), async (c) => {
    privado(c);
    const a = resolverAgentes(c.env, c.get('config'), opcoes.agentes);
    const dia = diaUTC(relogio());
    const ini = Date.parse(`${dia}T00:00:00Z`);
    const fim = ini + 86_400_000;
    // Medido = tokens que o modelo informou; neurons = cálculo por tokens × taxa (estimativa), nunca
    // lido da Cloudflare. Só respostas do próprio dia UTC e da própria empresa.
    const [guardioes, reunioes] = await Promise.all([
      db(c)
        .prepare(
          `SELECT guardiao, COUNT(*) AS respostas, COALESCE(SUM(tokens_entrada),0) AS tokens_entrada,
                  COALESCE(SUM(tokens_saida),0) AS tokens_saida, COALESCE(SUM(neurons_estimados),0) AS neurons_estimados
             FROM agente_respostas WHERE empresa_id = ? AND criado_em >= ? AND criado_em < ? AND estado != 'pendente'
            GROUP BY guardiao ORDER BY neurons_estimados DESC`,
        )
        .bind(u(c).empresaId, ini, fim)
        .all(),
      db(c)
        .prepare(
          `SELECT r.id, r.criado_em, r.estado, COUNT(a.id) AS respostas,
                  COALESCE(SUM(a.tokens_entrada),0) AS tokens_entrada, COALESCE(SUM(a.tokens_saida),0) AS tokens_saida,
                  COALESCE(SUM(a.neurons_estimados),0) AS neurons_estimados
             FROM tabula_rodadas r
             LEFT JOIN tabula_falas f ON f.rodada_id = r.id AND f.empresa_id = r.empresa_id
             LEFT JOIN agente_respostas a ON a.mensagem_id = f.mensagem_id AND a.empresa_id = f.empresa_id
            WHERE r.empresa_id = ? AND r.criado_em >= ? AND r.criado_em < ?
            GROUP BY r.id ORDER BY r.criado_em DESC LIMIT 20`,
        )
        .bind(u(c).empresaId, ini, fim)
        .all(),
    ]);
    return c.json({
      ...(await consumoDoDia(db(c), u(c).empresaId, dia)),
      renova_em: new Date(fim).toISOString(),
      por_guardiao: guardioes.results,
      por_reuniao: reunioes.results,
      limite_neurons_dia: a?.config.limiteNeuronsDia ?? 0,
      limite_chamadas_dia: a?.config.limiteChamadasDia ?? 0,
      limite_neurons_empresa_dia: await limiteDaEmpresa(db(c), u(c).empresaId, a?.config),
      modelo: a?.modelo.id ?? null,
    });
  });
}
