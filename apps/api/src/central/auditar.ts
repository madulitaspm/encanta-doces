/** Registro de auditoria e de evento (outbox), sempre com escopo de empresa. */
export function auditoria(
  db: D1Database,
  a: {
    empresaId: string;
    agora: number;
    atorTipo: 'usuario' | 'guardiao' | 'sistema';
    atorId: string;
    acao: string;
    entidade: string;
    entidadeId: string;
    antes?: unknown;
    depois?: unknown;
    fonte?: string;
    motivo?: string | null;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, antes, depois, fonte, motivo, empresa_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      a.agora,
      a.atorTipo,
      a.atorId,
      a.acao,
      a.entidade,
      a.entidadeId,
      a.antes === undefined ? null : JSON.stringify(a.antes),
      a.depois === undefined ? null : JSON.stringify(a.depois),
      a.fonte ?? null,
      a.motivo ?? null,
      a.empresaId,
    );
}

export function evento(
  db: D1Database,
  e: {
    empresaId: string;
    agora: number;
    tipo: string;
    objetoTipo: string;
    objetoId: string;
    objetoVersao: number;
    correlacaoId: string;
    causaId: string | null;
    profundidade?: number;
    payload?: unknown;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO eventos (id, tipo, objeto_tipo, objeto_id, objeto_versao, correlacao_id, causa_id, profundidade, payload, status, criado_em, empresa_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      e.tipo,
      e.objetoTipo,
      e.objetoId,
      e.objetoVersao,
      e.correlacaoId,
      e.causaId,
      e.profundidade ?? 0,
      JSON.stringify(e.payload ?? {}),
      e.agora,
      e.empresaId,
    );
}
