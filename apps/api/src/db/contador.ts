/**
 * Conta as consultas ao D1 feitas durante UMA invocação do Worker. No plano gratuito cada invocação
 * pode fazer no máximo 50 consultas ao D1 (documentação de limites do D1); um lote conta TODAS as suas
 * instruções (conservador). O contador não altera nenhum comportamento do banco.
 */
export interface D1Contado {
  db: D1Database;
  total: () => number;
}

export function contarD1(db: D1Database): D1Contado {
  let n = 0;
  const embrulhar = (st: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(st, {
      get(alvo, prop) {
        const v = (alvo as unknown as Record<string | symbol, unknown>)[prop];
        if (prop === 'bind')
          return (...a: unknown[]) =>
            embrulhar((alvo.bind as (...x: unknown[]) => D1PreparedStatement)(...a));
        if (prop === 'first' || prop === 'all' || prop === 'run' || prop === 'raw')
          return (...a: unknown[]) => {
            n += 1;
            return (v as (...x: unknown[]) => unknown).apply(alvo, a);
          };
        return typeof v === 'function' ? (v as (...x: unknown[]) => unknown).bind(alvo) : v;
      },
    });
  const prox = new Proxy(db, {
    get(alvo, prop) {
      const v = (alvo as unknown as Record<string | symbol, unknown>)[prop];
      if (prop === 'prepare') return (sql: string) => embrulhar(alvo.prepare(sql));
      if (prop === 'batch')
        return (lista: D1PreparedStatement[]) => {
          n += lista.length;
          return alvo.batch(lista);
        };
      if (prop === 'exec')
        return (sql: string) => {
          n += 1;
          return alvo.exec(sql);
        };
      return typeof v === 'function' ? (v as (...x: unknown[]) => unknown).bind(alvo) : v;
    },
  });
  return { db: prox as D1Database, total: () => n };
}
