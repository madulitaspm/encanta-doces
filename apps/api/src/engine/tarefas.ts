import { executarLote, guardaCondicao, registroEfeito } from '../db/lote';

/**
 * Fila de tarefas persistente no D1 (substitui Queues/Workflows na Fase 01 — ADR 0001).
 *
 * - Requisições HTTP apenas ENFILEIRAM (resposta rápida); o processamento ocorre no Cron,
 *   em lotes limitados por quantidade e tempo.
 * - Reivindicação por lease: um UPDATE condicional atômico; apenas um executor obtém a
 *   tarefa. Lease expirado (executor interrompido) pode ser retomado por outro executor.
 * - Cada efeito é gravado com chave idempotente e guarda de posse do lease no mesmo lote:
 *   executor "zumbi" (lease perdido) não confirma efeitos e reexecução não duplica efeitos.
 */

export type StatusTarefa = 'pendente' | 'executando' | 'concluida' | 'falhou';

export interface Tarefa {
  id: string;
  tipo: string;
  payload: string;
  status: StatusTarefa;
  tentativas: number;
  max_tentativas: number;
  lease_dono: string | null;
  lease_ate: number | null;
  proxima_tentativa_em: number;
  ultimo_erro: string | null;
  /** Escopo de empresa da tarefa (definido pelo servidor; nunca pelo payload). */
  empresa_id: string | null;
}

export interface NovaTarefa {
  id: string;
  tipo: string;
  payload?: unknown;
  chaveDedupe?: string;
  maxTentativas?: number;
  empresaId?: string;
}

/**
 * Instrução de enfileiramento para compor um lote atômico (ex.: decisão + execução).
 * A coluna empresa_id (migração 0004) só é usada quando há escopo de empresa.
 */
export function instrucaoEnfileirar(
  db: D1Database,
  nova: NovaTarefa,
  agora: number,
): D1PreparedStatement {
  const comEmpresa = nova.empresaId !== undefined;
  return db
    .prepare(
      `INSERT INTO tarefas (id, tipo, payload, chave_dedupe, status, max_tentativas,
         proxima_tentativa_em, criado_em, atualizado_em${comEmpresa ? ', empresa_id' : ''})
       VALUES (?, ?, ?, ?, 'pendente', ?, ?, ?, ?${comEmpresa ? ', ?' : ''})
       ON CONFLICT (chave_dedupe) DO NOTHING`,
    )
    .bind(
      nova.id,
      nova.tipo,
      JSON.stringify(nova.payload ?? {}),
      nova.chaveDedupe ?? null,
      nova.maxTentativas ?? 5,
      agora,
      agora,
      agora,
      ...(comEmpresa ? [nova.empresaId] : []),
    );
}

/** Enfileira uma tarefa. Com chave de dedupe, reenfileirar a mesma tarefa não a duplica. */
export async function enfileirar(
  db: D1Database,
  nova: NovaTarefa,
  agora: number,
): Promise<{ id: string; criada: boolean }> {
  const resultado = await instrucaoEnfileirar(db, nova, agora).run();
  if (resultado.meta.changes === 1) return { id: nova.id, criada: true };
  const existente = await db
    .prepare('SELECT id FROM tarefas WHERE chave_dedupe = ?')
    .bind(nova.chaveDedupe ?? null)
    .first<{ id: string }>();
  if (!existente) throw new Error('Falha ao enfileirar tarefa');
  return { id: existente.id, criada: false };
}

/** Tenta obter o lease de UMA tarefa. Retorna a tarefa se este executor venceu. */
export async function reivindicar(
  db: D1Database,
  tarefaId: string,
  dono: string,
  agora: number,
  leaseMs: number,
): Promise<Tarefa | null> {
  const r = await db
    .prepare(
      `UPDATE tarefas
         SET status = 'executando', lease_dono = ?, lease_ate = ?,
             tentativas = tentativas + 1, atualizado_em = ?
       WHERE id = ?
         AND ((status = 'pendente' AND proxima_tentativa_em <= ?)
              OR (status = 'executando' AND lease_ate < ?))`,
    )
    .bind(dono, agora + leaseMs, agora, tarefaId, agora, agora)
    .run();
  if (r.meta.changes !== 1) return null;
  const tarefa = await db
    .prepare('SELECT * FROM tarefas WHERE id = ?')
    .bind(tarefaId)
    .first<Tarefa>();
  return tarefa && tarefa.lease_dono === dono ? tarefa : null;
}

function guardaLease(db: D1Database, tarefaId: string, dono: string, agora: number) {
  return guardaCondicao(
    db,
    'lease',
    `SELECT 1 FROM tarefas WHERE id = ? AND status = 'executando' AND lease_dono = ? AND lease_ate >= ?`,
    tarefaId,
    dono,
    agora,
  );
}

export type ResultadoEfeito = 'executado' | 'ja_executado' | 'lease_perdido';

/** Contexto entregue ao manipulador de uma tarefa. */
export interface ContextoTarefa {
  tarefa: Tarefa;
  agora: () => number;
  /** Grava efeitos atomicamente com chave idempotente e guarda de posse do lease. */
  efeito: (chave: string, instrucoes: D1PreparedStatement[]) => Promise<ResultadoEfeito>;
}

export type Manipulador = (ctx: ContextoTarefa) => Promise<void>;

export class LeasePerdidoError extends Error {
  constructor() {
    super('LEASE_PERDIDO');
  }
}

async function gravarEfeito(
  db: D1Database,
  tarefa: Tarefa,
  dono: string,
  agora: number,
  chave: string,
  instrucoes: D1PreparedStatement[],
): Promise<ResultadoEfeito> {
  const r = await executarLote(db, [
    guardaLease(db, tarefa.id, dono, agora),
    registroEfeito(db, chave, tarefa.id, agora),
    ...instrucoes,
  ]);
  if (r.ok) return 'executado';
  if (r.motivo === 'EFEITO_JA_EXECUTADO') return 'ja_executado';
  if (r.motivo === 'GUARDA_FALHOU') return 'lease_perdido';
  throw new Error(r.erro);
}

async function concluir(db: D1Database, t: Tarefa, dono: string, agora: number) {
  return executarLote(db, [
    guardaLease(db, t.id, dono, agora),
    db
      .prepare(
        `UPDATE tarefas SET status = 'concluida', lease_dono = NULL, lease_ate = NULL,
           ultimo_erro = NULL, atualizado_em = ? WHERE id = ?`,
      )
      .bind(agora, t.id),
  ]);
}

async function registrarFalha(
  db: D1Database,
  t: Tarefa,
  dono: string,
  agora: number,
  erro: string,
  backoffBaseMs: number,
) {
  const definitiva = t.tentativas >= t.max_tentativas;
  const espera = backoffBaseMs * 2 ** Math.max(0, t.tentativas - 1);
  return executarLote(db, [
    guardaLease(db, t.id, dono, agora),
    db
      .prepare(
        `UPDATE tarefas SET status = ?, lease_dono = NULL, lease_ate = NULL,
           proxima_tentativa_em = ?, ultimo_erro = ?, atualizado_em = ? WHERE id = ?`,
      )
      .bind(definitiva ? 'falhou' : 'pendente', agora + espera, erro.slice(0, 500), agora, t.id),
  ]);
}

export interface OpcoesProcessamento {
  db: D1Database;
  dono: string;
  manipuladores: Record<string, Manipulador>;
  agora: () => number;
  limiteTarefas?: number;
  orcamentoMs?: number;
  leaseMs?: number;
  backoffBaseMs?: number;
  /** Consultado antes de cada tarefa: `true` interrompe o lote (ex.: orçamento de consultas ao D1 da invocação). */
  deveParar?: () => boolean;
}

export interface ResumoProcessamento {
  concluidas: string[];
  falhas: string[];
  ignoradas: string[];
}

/**
 * Processa tarefas pendentes (ou com lease expirado) em lote LIMITADO por quantidade e tempo.
 * Projetado para o Cron; nunca para processamento prolongado em requisição HTTP.
 */
export async function processarPendentes(op: OpcoesProcessamento): Promise<ResumoProcessamento> {
  const limite = op.limiteTarefas ?? 10;
  const orcamentoMs = op.orcamentoMs ?? 20_000;
  const leaseMs = op.leaseMs ?? 60_000;
  const backoff = op.backoffBaseMs ?? 30_000;
  const inicio = op.agora();
  const resumo: ResumoProcessamento = { concluidas: [], falhas: [], ignoradas: [] };

  const candidatas = await op.db
    .prepare(
      `SELECT id FROM tarefas
        WHERE (status = 'pendente' AND proxima_tentativa_em <= ?)
           OR (status = 'executando' AND lease_ate < ?)
        ORDER BY proxima_tentativa_em LIMIT ?`,
    )
    .bind(inicio, inicio, limite)
    .all<{ id: string }>();

  for (const { id } of candidatas.results) {
    if (op.agora() - inicio > orcamentoMs || op.deveParar?.()) break;
    const tarefa = await reivindicar(op.db, id, op.dono, op.agora(), leaseMs);
    if (!tarefa) {
      resumo.ignoradas.push(id);
      continue;
    }
    const manipulador = op.manipuladores[tarefa.tipo];
    try {
      if (!manipulador) throw new Error(`Sem manipulador para o tipo ${tarefa.tipo}`);
      await manipulador({
        tarefa,
        agora: op.agora,
        efeito: async (chave, instrucoes) => {
          const r = await gravarEfeito(op.db, tarefa, op.dono, op.agora(), chave, instrucoes);
          if (r === 'lease_perdido') throw new LeasePerdidoError();
          return r;
        },
      });
      const fim = await concluir(op.db, tarefa, op.dono, op.agora());
      if (fim.ok) resumo.concluidas.push(id);
      else resumo.ignoradas.push(id);
    } catch (erro) {
      if (erro instanceof LeasePerdidoError) {
        resumo.ignoradas.push(id);
        continue;
      }
      await registrarFalha(
        op.db,
        tarefa,
        op.dono,
        op.agora(),
        erro instanceof Error ? erro.message : String(erro),
        backoff,
      );
      resumo.falhas.push(id);
    }
  }
  return resumo;
}
