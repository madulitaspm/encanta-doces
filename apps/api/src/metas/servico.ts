import { dataLocal } from '@encanta/domain';

/**
 * Metas e conquistas: o progresso é CALCULADO pelo servidor (sem IA) a partir de resultados já
 * registrados. Nada é inventado: sem registro, o progresso é 0 e a meta não é atingida.
 * - faturamento: faturamento líquido reconhecido na competência do período (centavos);
 * - vendas: unidades entregues no período (data efetiva da entrega);
 * - produção: unidades produzidas em produções realizadas no período (fuso da empresa);
 * - personalizada: soma dos progressos informados com evidência.
 * Conquista = meta não cancelada cujo progresso atingiu o alvo.
 */
export interface MetaApurada {
  id: string;
  categoria: string;
  nome: string;
  inicio: string;
  fim: string;
  alvo: number;
  unidade: string | null;
  status: string;
  versao: number;
  progresso: number;
  progresso_pb: number;
  atingida: boolean;
  conquista: boolean;
}

interface Linha {
  id: string;
  categoria: string;
  nome: string;
  inicio: string;
  fim: string;
  alvo: number;
  unidade: string | null;
  status: string;
  versao: number;
}

export async function apurarMetas(
  db: D1Database,
  empresaId: string,
  fuso: string,
): Promise<MetaApurada[]> {
  const metas = await db
    .prepare(
      `SELECT id, categoria, nome, inicio, fim, alvo, unidade, status, versao FROM metas WHERE empresa_id = ? ORDER BY inicio DESC, nome LIMIT 200`,
    )
    .bind(empresaId)
    .all<Linha>();
  if (metas.results.length === 0) return [];
  const [fat, ven, prod, reg] = await db.batch([
    db
      .prepare(
        `SELECT competencia AS d, sinal * valor_centavos AS v FROM faturamento_fatos WHERE empresa_id = ?`,
      )
      .bind(empresaId),
    db
      .prepare(
        `SELECT e.data_efetiva AS d, ei.quantidade AS v FROM entrega_itens ei JOIN entregas e ON e.id = ei.entrega_id AND e.empresa_id = ei.empresa_id WHERE ei.empresa_id = ?`,
      )
      .bind(empresaId),
    db
      .prepare(
        `SELECT realizada_em AS t, unidades_produzidas AS v FROM producoes WHERE empresa_id = ? AND estado = 'realizada'`,
      )
      .bind(empresaId),
    db
      .prepare(`SELECT meta_id AS m, valor AS v FROM meta_registros WHERE empresa_id = ?`)
      .bind(empresaId),
  ]);
  const pontos = {
    faturamento: (fat?.results ?? []) as { d: string; v: number }[],
    vendas: (ven?.results ?? []) as { d: string; v: number }[],
    producao: ((prod?.results ?? []) as { t: number | null; v: number | null }[])
      .filter((r) => r.t !== null)
      .map((r) => ({ d: dataLocal(r.t as number, fuso), v: r.v ?? 0 })),
  };
  const registros = (reg?.results ?? []) as { m: string; v: number }[];
  return metas.results.map((m): MetaApurada => {
    const soma = (lista: { d: string; v: number }[]) =>
      lista.filter((x) => x.d >= m.inicio && x.d <= m.fim).reduce((a, x) => a + x.v, 0);
    const progresso =
      m.categoria === 'personalizada'
        ? registros.filter((r) => r.m === m.id).reduce((a, r) => a + r.v, 0)
        : soma(pontos[m.categoria as 'faturamento' | 'vendas' | 'producao']);
    const atingida = progresso >= m.alvo;
    return {
      ...m,
      progresso,
      progresso_pb: Math.floor((progresso * 10_000) / m.alvo),
      atingida,
      conquista: atingida && m.status !== 'cancelada',
    };
  });
}
