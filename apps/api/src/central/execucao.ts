import { conhecido, desconhecido, ordemTopologica, type Valor } from '@encanta/domain';
import { executarLote, guardaCondicao } from '../db/lote';
import { LeasePerdidoError, type Manipulador } from '../engine/tarefas';
import { calcularFicha, type ItemCalculavel } from '../fichas/calculo';
import { guardasConsistenciaFicha } from '../fichas/consistencia';
import { MemoriaEmpresa } from '../memoria/memoria';
import { auditoria } from './auditar';
import {
  arestasDoFecho,
  carregarEfeitos,
  carregarPropostas,
  correlacaoDoGrupo,
  hojeDaEmpresa,
} from './consultas';
import { instrucoesEfeito } from './efeitos';
import { revalidar } from './revalidacao';
import type { EfeitoBanco, PropostaBanco } from './tipos';

/**
 * Execução das propostas APROVADAS (tarefa `aprovacao.executar`, processada pelo Cron).
 * Auditorias 005 e 006:
 * - O componente inseparável é executado inteiro ou não é executado: se algum membro deixou
 *   de estar aprovado, os demais são invalidados (sem efeitos) — nunca executados sozinhos.
 * - Revalidação (leitura) ANTES de cada etapa e guardas DENTRO de cada lote: decisão, versão,
 *   estado de execução, conjunto inseparável completo, dependências separáveis concluídas e
 *   as guardas de cada efeito (versões, identidade, consistência da ficha).
 * - Transições de falha, invalidação e fechamento são guardadas e auditadas NO MESMO lote:
 *   não há registro de auditoria sem alteração efetiva.
 * - Etapas distintas são separáveis e retomáveis com as mesmas chaves.
 */
const RETOMAVEIS = ['nao_iniciada', 'parcial', 'falhou'];

/** Transição guardada de uma proposta + auditoria, atômica. Devolve se foi efetiva. */
async function transicaoGuardada(
  db: D1Database,
  empresaId: string,
  p: PropostaBanco,
  condicao: string,
  atualizacao: { sql: string; params: unknown[] },
  acao: string,
  motivo: string,
  agora: number,
  paramsCondicao: unknown[] = [],
): Promise<boolean> {
  const r = await executarLote(db, [
    guardaCondicao(
      db,
      `transicao:${acao}`,
      `SELECT 1 FROM propostas WHERE empresa_id = ? AND id = ? AND versao = ? AND ${condicao}`,
      empresaId,
      p.id,
      p.versao,
      ...paramsCondicao,
    ),
    db.prepare(atualizacao.sql).bind(...atualizacao.params),
    auditoria(db, {
      empresaId,
      agora,
      atorTipo: 'sistema',
      atorId: 'central',
      acao,
      entidade: 'propostas',
      entidadeId: p.id,
      motivo,
    }),
  ]);
  return r.ok;
}

async function marcarFalha(
  db: D1Database,
  empresaId: string,
  propostas: PropostaBanco[],
  motivo: string,
  agora: number,
) {
  for (const p of propostas)
    await transicaoGuardada(
      db,
      empresaId,
      p,
      `estado_decisao = 'aprovada' AND (estado_execucao IN ('nao_iniciada', 'parcial') OR (estado_execucao = 'falhou' AND motivo_estado IS NOT ?))`,
      {
        sql: `UPDATE propostas SET estado_execucao = 'falhou', motivo_estado = ?, atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
        params: [motivo.slice(0, 500), agora, empresaId, p.id],
      },
      'execucao.falhou',
      motivo,
      agora,
      [motivo.slice(0, 500)],
    );
}

async function invalidarObsoletas(
  db: D1Database,
  empresaId: string,
  propostas: PropostaBanco[],
  motivo: string,
  agora: number,
) {
  const efeitos = await carregarEfeitos(
    db,
    empresaId,
    propostas.map((p) => p.id),
  );
  for (const p of propostas) {
    if (efeitos.some((e) => e.proposta_id === p.id && e.estado === 'concluido')) {
      // Decisão histórica preservada; exige proposta corretiva.
      await marcarFalha(db, empresaId, [p], `REVALIDACAO_FALHOU_APOS_EFEITOS: ${motivo}`, agora);
      continue;
    }
    await transicaoGuardada(
      db,
      empresaId,
      p,
      `estado_decisao = 'aprovada' AND estado_execucao IN ('nao_iniciada', 'falhou')
         AND NOT EXISTS (SELECT 1 FROM proposta_efeitos e WHERE e.empresa_id = propostas.empresa_id AND e.proposta_id = propostas.id AND e.estado = 'concluido')`,
      {
        sql: `UPDATE propostas SET estado_decisao = 'invalidada', versao = versao + 1, motivo_estado = ?, atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
        params: [`OBSOLETA_ANTES_DA_EXECUCAO: ${motivo}`.slice(0, 500), agora, empresaId, p.id],
      },
      'proposta.invalidada',
      motivo,
      agora,
    );
  }
}

/** Guardas comuns do lote: decisão/versão/estado de TODO o componente e conjunto completo. */
function guardasDoComponente(
  db: D1Database,
  empresaId: string,
  componente: PropostaBanco[],
  ids: readonly string[],
) {
  const json = JSON.stringify(ids);
  return componente.flatMap((p) => [
    guardaCondicao(
      db,
      'proposta_aprovada',
      `SELECT 1 FROM propostas WHERE empresa_id = ? AND id = ? AND versao = ? AND estado_decisao = 'aprovada'
         AND estado_execucao IN ('nao_iniciada', 'parcial', 'falhou')`,
      empresaId,
      p.id,
      p.versao,
    ),
    // Todo parceiro inseparável está no componente (e, pela guarda acima, aprovado).
    guardaCondicao(
      db,
      'conjunto_inseparavel_completo',
      `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM proposta_dependencias d WHERE d.empresa_id = ? AND d.inseparavel = 1
         AND (d.proposta_id = ? OR d.depende_de_id = ?)
         AND (CASE WHEN d.proposta_id = ? THEN d.depende_de_id ELSE d.proposta_id END) NOT IN (SELECT value FROM json_each(?)))`,
      empresaId,
      p.id,
      p.id,
      p.id,
      json,
    ),
    // Dependências separáveis concluídas.
    guardaCondicao(
      db,
      'dependencias_concluidas',
      `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM proposta_dependencias d JOIN propostas x ON x.id = d.depende_de_id AND x.empresa_id = d.empresa_id
         WHERE d.empresa_id = ? AND d.proposta_id = ? AND d.inseparavel = 0 AND x.estado_execucao <> 'concluida')`,
      empresaId,
      p.id,
    ),
  ]);
}

const valorQ = (v: unknown, q: unknown): Valor<number> =>
  v === null || v === undefined || q === 'a_confirmar'
    ? desconhecido('a confirmar')
    : conhecido(v as number, q === 'estimado' ? 'estimado' : 'confirmado');

/** Recalcula a ficha de um efeito `ficha.registrar` com os dados ATUAIS e suas guardas. */
async function fichaAtual(
  db: D1Database,
  empresaId: string,
  ficha: EfeitoBanco,
  todos: EfeitoBanco[],
) {
  const dadosFicha = JSON.parse(ficha.dados) as { versaoId: string; impressao?: string };
  const versao = todos.find(
    (e) =>
      e.tipo === 'receita_versao.criar' &&
      (JSON.parse(e.dados) as { id: string }).id === dadosFicha.versaoId,
  );
  if (!versao) return null;
  const v = JSON.parse(versao.dados) as Record<string, unknown> & {
    itens: {
      insumoId: string;
      quantidadeMilesimos: string;
      dimensao: ItemCalculavel['dimensao'];
      tipo?: ItemCalculavel['tipo'];
      nome?: string;
    }[];
  };
  const memoria = new MemoriaEmpresa(db, empresaId).paraGuardiao('precificacao');
  const itens: ItemCalculavel[] = [];
  for (const i of v.itens) {
    const existente = await memoria.insumoPorId(i.insumoId);
    const criado = todos.find(
      (e) => e.tipo === 'insumo.criar' && (JSON.parse(e.dados) as { id: string }).id === i.insumoId,
    );
    const tipo =
      i.tipo ??
      existente?.tipo ??
      (criado
        ? (JSON.parse(criado.dados) as { tipo: ItemCalculavel['tipo'] }).tipo
        : 'ingrediente');
    itens.push({
      insumoId: i.insumoId,
      nome: i.nome ?? existente?.nome ?? i.insumoId,
      tipo,
      dimensao: i.dimensao,
      quantidadeMilesimos: BigInt(i.quantidadeMilesimos),
      ...(existente ? {} : { novo: true }),
    });
  }
  const calculada = await calcularFicha(memoria, {
    rendimento: valorQ(v.rendimento, v.rendimentoQualidade),
    tempoMinutos: valorQ(v.tempoMinutos, v.tempoQualidade),
    perdaPb: valorQ(v.perdaPb, v.perdaQualidade),
    energiaCentavos: valorQ(v.energiaCentavos, v.energiaQualidade),
    embalagemDispensada: Boolean(v.embalagemDispensada),
    itens,
    ...(typeof v.receitaId === 'string' ? { receitaId: v.receitaId } : {}),
  });
  if (calculada.impressao !== dadosFicha.impressao)
    calculada.premissas.push(
      'Ficha recalculada no momento da execução: custos ou parâmetros mudaram desde a proposta.',
    );
  return {
    dados: { ...calculada },
    guardas: guardasConsistenciaFicha(db, empresaId, dadosFicha.versaoId, calculada),
  };
}

export function criarManipuladorExecucao(db: D1Database): Manipulador {
  return async (ctx) => {
    const empresaId = ctx.tarefa.empresa_id;
    if (!empresaId) throw new Error('TAREFA_SEM_ESCOPO_DE_EMPRESA');
    const ids = (JSON.parse(ctx.tarefa.payload) as { propostas: string[] }).propostas;

    for (let rodada = 0; rodada < 20; rodada++) {
      const todas = await carregarPropostas(db, empresaId, ids);
      const pendentes = todas.filter(
        (p) => p.estado_decisao === 'aprovada' && RETOMAVEIS.includes(p.estado_execucao),
      );
      if (pendentes.length === 0) break;
      // Componente incompleto (membro rejeitado/invalidado): nunca executar parte dele.
      const fora = todas.filter((p) => p.estado_decisao !== 'aprovada');
      if (fora.length || todas.length !== ids.length) {
        await invalidarObsoletas(
          db,
          empresaId,
          pendentes,
          `CONJUNTO_INSEPARAVEL_INCOMPLETO: ${fora.map((p) => p.id).join(',')}`,
          ctx.agora(),
        );
        return;
      }
      const componente = todas.filter((p) => p.estado_execucao !== 'concluida');
      const arestas = await arestasDoFecho(db, empresaId, ids);
      // Revalidação a CADA etapa.
      const rv = await revalidar(db, empresaId, componente, arestas, 'execucao', ctx.agora());
      if (!rv.ok) {
        if (rv.motivo === 'DEPENDENCIA_PENDENTE') throw new Error('DEPENDENCIA_PENDENTE'); // nova tentativa com backoff
        await invalidarObsoletas(
          db,
          empresaId,
          componente,
          `${rv.motivo}: ${rv.detalhes.join('; ')}`,
          ctx.agora(),
        );
        return;
      }
      const efeitos = await carregarEfeitos(db, empresaId, ids);
      const pendentesEf = efeitos.filter((e) => e.estado === 'pendente');
      if (pendentesEf.length === 0) break;
      const etapa = Math.min(...pendentesEf.map((e) => e.etapa));
      const ordem = ordemTopologica(ids, arestas);
      const daEtapa = pendentesEf
        .filter((e) => e.etapa === etapa)
        .sort(
          (a, b) =>
            ordem.indexOf(a.proposta_id) - ordem.indexOf(b.proposta_id) || a.ordem - b.ordem,
        );
      const membros = componente.filter((p) => daEtapa.some((e) => e.proposta_id === p.id));
      const correlacaoId = await correlacaoDoGrupo(db, empresaId, componente[0]!.grupo_id);
      const fichasAtuais = new Map<
        string,
        { dados: Record<string, unknown>; guardas: D1PreparedStatement[] }
      >();
      for (const e of daEtapa.filter((x) => x.tipo === 'ficha.registrar')) {
        const f = await fichaAtual(db, empresaId, e, efeitos);
        if (f) fichasAtuais.set(e.id, f);
      }
      const agora = ctx.agora();
      const hoje = await hojeDaEmpresa(db, empresaId, agora);
      const instrucoes: D1PreparedStatement[] = [
        ...guardasDoComponente(db, empresaId, componente, ids),
      ];
      for (const p of membros)
        instrucoes.push(
          db
            .prepare(
              `UPDATE propostas SET estado_execucao = 'executando', atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
            )
            .bind(agora, empresaId, p.id),
        );
      for (const e of daEtapa) {
        const p = membros.find((m) => m.id === e.proposta_id)!;
        instrucoes.push(
          ...instrucoesEfeito(
            { db, proposta: p, componente: ids, correlacaoId, agora, fichasAtuais, hoje },
            e,
          ),
          db
            .prepare(
              `UPDATE proposta_efeitos SET estado = 'concluido', concluido_em = ? WHERE empresa_id = ? AND id = ? AND estado = 'pendente'`,
            )
            .bind(agora, empresaId, e.id),
        );
      }
      for (const p of membros) {
        const restam = pendentesEf.some((e) => e.proposta_id === p.id && e.etapa > etapa);
        instrucoes.push(
          db
            .prepare(
              `UPDATE propostas SET estado_execucao = ?, motivo_estado = NULL, atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
            )
            .bind(restam ? 'parcial' : 'concluida', agora, empresaId, p.id),
          auditoria(db, {
            empresaId,
            agora,
            atorTipo: 'sistema',
            atorId: 'central',
            acao: restam ? 'execucao.etapa_concluida' : 'execucao.concluida',
            entidade: 'propostas',
            entidadeId: p.id,
            depois: { etapa },
          }),
        );
      }
      try {
        await ctx.efeito(`exec:${empresaId}:${ids.join(',')}:etapa:${etapa}`, instrucoes);
      } catch (erro) {
        if (erro instanceof LeasePerdidoError) throw erro; // guarda/lease: a nova tentativa revalida
        await marcarFalha(
          db,
          empresaId,
          membros,
          erro instanceof Error ? erro.message : String(erro),
          ctx.agora(),
        );
        return;
      }
    }

    // Fechamento de propostas sem efeitos pendentes (ex.: "manter preço"), guardado: só fecha
    // se nenhum efeito obrigatório estiver pendente.
    const restantes = (await carregarPropostas(db, empresaId, ids)).filter(
      (p) => p.estado_decisao === 'aprovada' && RETOMAVEIS.includes(p.estado_execucao),
    );
    const efeitos = await carregarEfeitos(
      db,
      empresaId,
      restantes.map((p) => p.id),
    );
    const semPendencia = restantes.filter(
      (p) => !efeitos.some((e) => e.proposta_id === p.id && e.estado === 'pendente'),
    );
    if (semPendencia.length === 0) return;
    const agora = ctx.agora();
    await ctx.efeito(
      `exec:${empresaId}:${ids.join(',')}:fechamento`,
      semPendencia.flatMap((p) => [
        guardaCondicao(
          db,
          'fechamento_sem_pendencias',
          `SELECT 1 FROM propostas WHERE empresa_id = ? AND id = ? AND versao = ? AND estado_decisao = 'aprovada'
             AND estado_execucao IN ('nao_iniciada', 'parcial', 'falhou')
             AND NOT EXISTS (SELECT 1 FROM proposta_efeitos e WHERE e.empresa_id = propostas.empresa_id AND e.proposta_id = propostas.id AND e.estado = 'pendente')`,
          empresaId,
          p.id,
          p.versao,
        ),
        db
          .prepare(
            `UPDATE propostas SET estado_execucao = 'executando', atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
          )
          .bind(agora, empresaId, p.id),
        db
          .prepare(
            `UPDATE propostas SET estado_execucao = 'concluida', atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
          )
          .bind(agora, empresaId, p.id),
        auditoria(db, {
          empresaId,
          agora,
          atorTipo: 'sistema',
          atorId: 'central',
          acao: 'execucao.concluida',
          entidade: 'propostas',
          entidadeId: p.id,
          depois: { efeitos_excluidos: true },
        }),
      ]),
    );
  };
}
