import { guardioesAtivados, TIPOS_EVENTO, type TipoEvento } from '@encanta/guardians';
import { executarLote } from '../db/lote';
import { instrucaoEnfileirar } from '../engine/tarefas';
import { auditoria } from './auditar';

/**
 * Despacho do outbox (Cron): cada evento é roteado aos guardiões necessários pela tabela de
 * p.28 (ROTEAMENTO). Na Fase 02A só a Precificação tem ação automática (recálculo de
 * fichas); o roteamento aos demais fica auditado. Marcação do evento e criação das tarefas
 * no MESMO lote: nenhum evento é perdido nem processado duas vezes.
 */
const RECALCULAM: readonly string[] = [
  'receita.aprovada',
  'correcao.confirmada',
  'custo.atualizado',
];

export async function despacharEventos(
  db: D1Database,
  agora: number,
  limite = 50,
): Promise<number> {
  const eventos = await db
    .prepare(
      `SELECT id, tipo, payload, empresa_id FROM eventos WHERE status = 'pendente' AND empresa_id IS NOT NULL
        ORDER BY criado_em, id LIMIT ?`,
    )
    .bind(limite)
    .all<{ id: string; tipo: string; payload: string; empresa_id: string }>();
  let despachados = 0;
  for (const e of eventos.results) {
    const conhecido = (TIPOS_EVENTO as readonly string[]).includes(e.tipo);
    const guardioes = conhecido ? guardioesAtivados(e.tipo as TipoEvento) : [];
    const acionados: string[] = [];
    const instrucoes: D1PreparedStatement[] = [];
    if (RECALCULAM.includes(e.tipo) && guardioes.includes('precificacao')) {
      acionados.push('precificacao');
      instrucoes.push(
        instrucaoEnfileirar(
          db,
          {
            id: crypto.randomUUID(),
            tipo: 'ficha.recalcular',
            payload: { eventoId: e.id, tipo: e.tipo, payload: JSON.parse(e.payload) as unknown },
            chaveDedupe: `recalculo:${e.id}`,
            empresaId: e.empresa_id,
          },
          agora,
        ),
      );
    }
    instrucoes.push(
      db
        .prepare(
          `UPDATE eventos SET status = 'despachado' WHERE empresa_id = ? AND id = ? AND status = 'pendente'`,
        )
        .bind(e.empresa_id, e.id),
      auditoria(db, {
        empresaId: e.empresa_id,
        agora,
        atorTipo: 'sistema',
        atorId: 'orquestrador',
        acao: 'evento.roteado',
        entidade: 'eventos',
        entidadeId: e.id,
        depois: { tipo: e.tipo, guardioes, acionados_na_fase_02a: acionados },
      }),
    );
    const r = await executarLote(db, instrucoes);
    if (r.ok) despachados++;
  }
  return despachados;
}
