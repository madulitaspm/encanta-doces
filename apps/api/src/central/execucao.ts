import { ordemTopologica } from '@encanta/domain';
import { executarLote, guardaCondicao } from '../db/lote';
import { LeasePerdidoError, type Manipulador } from '../engine/tarefas';
import { auditoria } from './auditar';
import { arestasDoFecho, carregarEfeitos, carregarPropostas, correlacaoDoGrupo } from './consultas';
import { instrucoesEfeito } from './efeitos';
import { revalidar } from './revalidacao';
import type { PropostaBanco } from './tipos';

/**
 * Execução das propostas APROVADAS (tarefa `aprovacao.executar`, processada pelo Cron).
 * - Um componente inseparável é gravado em UM lote por etapa: guardas, efeitos, estados,
 *   auditoria e outbox juntos (Auditoria 005).
 * - Antes de cada lote: revalidação de versões e dependências. Dentro do lote: as guardas de
 *   cada efeito e do lease da tarefa. Obsolescência antes de efeitos → invalidada (histórico).
 * - Etapas distintas são separáveis: se uma falhar, a proposta fica parcial/falhou e a
 *   retomada usa as MESMAS chaves (efeito concluído nunca é repetido).
 */
const RETOMAVEIS = ['nao_iniciada', 'parcial', 'falhou'];

async function marcarFalha(
  db: D1Database,
  empresaId: string,
  propostas: PropostaBanco[],
  motivo: string,
  agora: number,
) {
  const instrucoes = propostas
    .filter((p) => p.estado_execucao !== 'falhou')
    .flatMap((p) => [
      db
        .prepare(
          `UPDATE propostas SET estado_execucao = 'falhou', motivo_estado = ?, atualizado_em = ?
            WHERE empresa_id = ? AND id = ? AND estado_execucao IN ('nao_iniciada', 'parcial')`,
        )
        .bind(motivo.slice(0, 500), agora, empresaId, p.id),
      auditoria(db, {
        empresaId,
        agora,
        atorTipo: 'sistema',
        atorId: 'central',
        acao: 'execucao.falhou',
        entidade: 'propostas',
        entidadeId: p.id,
        motivo,
      }),
    ]);
  if (instrucoes.length) await executarLote(db, instrucoes);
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
  const instrucoes: D1PreparedStatement[] = [];
  for (const p of propostas) {
    const comEfeitos = efeitos.some((e) => e.proposta_id === p.id && e.estado === 'concluido');
    if (comEfeitos) {
      // Decisão histórica preservada; exige proposta corretiva.
      await marcarFalha(db, empresaId, [p], `REVALIDACAO_FALHOU_APOS_EFEITOS: ${motivo}`, agora);
      continue;
    }
    instrucoes.push(
      db
        .prepare(
          `UPDATE propostas SET estado_decisao = 'invalidada', versao = versao + 1, motivo_estado = ?, atualizado_em = ?
            WHERE empresa_id = ? AND id = ? AND estado_decisao = 'aprovada' AND estado_execucao IN ('nao_iniciada', 'falhou')`,
        )
        .bind(`OBSOLETA_ANTES_DA_EXECUCAO: ${motivo}`.slice(0, 500), agora, empresaId, p.id),
      auditoria(db, {
        empresaId,
        agora,
        atorTipo: 'sistema',
        atorId: 'central',
        acao: 'proposta.invalidada',
        entidade: 'propostas',
        entidadeId: p.id,
        motivo,
      }),
    );
  }
  if (instrucoes.length) await executarLote(db, instrucoes);
}

export function criarManipuladorExecucao(db: D1Database): Manipulador {
  return async (ctx) => {
    const empresaId = ctx.tarefa.empresa_id;
    if (!empresaId) throw new Error('TAREFA_SEM_ESCOPO_DE_EMPRESA');
    const ids = (JSON.parse(ctx.tarefa.payload) as { propostas: string[] }).propostas;
    const carregar = async () =>
      (await carregarPropostas(db, empresaId, ids)).filter(
        (p) => p.estado_decisao === 'aprovada' && RETOMAVEIS.includes(p.estado_execucao),
      );
    let componente = await carregar();
    if (componente.length === 0) return; // rejeitada/invalidada no meio do caminho ou já concluída

    const arestas = await arestasDoFecho(
      db,
      empresaId,
      componente.map((p) => p.id),
    );
    const rv = await revalidar(db, empresaId, componente, arestas, 'execucao');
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

    const correlacaoId = await correlacaoDoGrupo(db, empresaId, componente[0]!.grupo_id);
    const etapas = [
      ...new Set(
        (await carregarEfeitos(db, empresaId, ids))
          .filter((e) => e.estado === 'pendente')
          .map((e) => e.etapa),
      ),
    ].sort((a, b) => a - b);

    for (const etapa of etapas) {
      componente = await carregar();
      if (componente.length === 0) return;
      const efeitos = await carregarEfeitos(
        db,
        empresaId,
        componente.map((p) => p.id),
      );
      // Dependências primeiro (ex.: insumo e produto antes da receita; receita antes da ficha).
      const ordem = ordemTopologica(
        componente.map((p) => p.id),
        arestas,
      );
      const posicao = (id: string) => ordem.indexOf(id);
      const daEtapa = efeitos
        .filter((e) => e.etapa === etapa && e.estado === 'pendente')
        .sort((a, b) => posicao(a.proposta_id) - posicao(b.proposta_id) || a.ordem - b.ordem);
      if (daEtapa.length === 0) continue;
      const membros = componente.filter((p) => daEtapa.some((e) => e.proposta_id === p.id));
      const agora = ctx.agora();
      const instrucoes: D1PreparedStatement[] = [];
      for (const p of membros) {
        instrucoes.push(
          guardaCondicao(
            db,
            'proposta_aprovada',
            `SELECT 1 FROM propostas WHERE empresa_id = ? AND id = ? AND versao = ? AND estado_decisao = 'aprovada'
               AND estado_execucao IN ('nao_iniciada', 'parcial', 'falhou')`,
            empresaId,
            p.id,
            p.versao,
          ),
          // Dependências separáveis concluídas — revalidado dentro do lote.
          guardaCondicao(
            db,
            'dependencias_concluidas',
            `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM proposta_dependencias d JOIN propostas x ON x.id = d.depende_de_id
               WHERE d.empresa_id = ? AND d.proposta_id = ? AND d.inseparavel = 0 AND x.estado_execucao <> 'concluida')`,
            empresaId,
            p.id,
          ),
          db
            .prepare(
              `UPDATE propostas SET estado_execucao = 'executando', atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
            )
            .bind(agora, empresaId, p.id),
        );
      }
      for (const e of daEtapa) {
        const p = membros.find((m) => m.id === e.proposta_id)!;
        instrucoes.push(
          ...instrucoesEfeito({ db, proposta: p, componente: ids, correlacaoId, agora }, e),
          db
            .prepare(
              `UPDATE proposta_efeitos SET estado = 'concluido', concluido_em = ? WHERE empresa_id = ? AND id = ? AND estado = 'pendente'`,
            )
            .bind(agora, empresaId, e.id),
        );
      }
      for (const p of membros) {
        const restam = efeitos.some(
          (e) => e.proposta_id === p.id && e.etapa > etapa && e.estado === 'pendente',
        );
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
        if (erro instanceof LeasePerdidoError) throw erro; // guarda/lease: nova tentativa revalida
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

    // Propostas sem efeitos pendentes (ex.: "manter preço" excluiu o único efeito) concluem.
    const restantes = await carregar();
    const pendentes = await carregarEfeitos(
      db,
      empresaId,
      restantes.map((p) => p.id),
    );
    const semPendencia = restantes.filter(
      (p) => !pendentes.some((e) => e.proposta_id === p.id && e.estado === 'pendente'),
    );
    if (semPendencia.length === 0) return;
    const agora = ctx.agora();
    await ctx.efeito(
      `exec:${empresaId}:${ids.join(',')}:fechamento`,
      semPendencia.flatMap((p) => [
        guardaCondicao(
          db,
          'proposta_aprovada',
          `SELECT 1 FROM propostas WHERE empresa_id = ? AND id = ? AND versao = ? AND estado_decisao = 'aprovada'`,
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
