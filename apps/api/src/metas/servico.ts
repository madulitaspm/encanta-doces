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

/**
 * D14 — metas no snapshot do fechamento (decisão da proprietária, 03/12/2026):
 * entram todas as metas cujo período toca o do fechamento (ativas, encerradas e canceladas, com a
 * situação registrada), salvo as marcadas `fora_do_fechamento`. O corte é o ÚLTIMO DIA do período
 * do fechamento (mesmo corte e fuso). Dado ausente nunca vira zero: sem nenhum resultado registrado
 * até o corte, `progresso` é null ("sem resultado registrado"). O resultado entra no snapshot
 * aprovado e não muda; se algo mudar depois, nasce nova revisão com novo registro das metas.
 */
export interface MetaNoFechamento {
  id: string;
  categoria: string;
  nome: string;
  inicio: string;
  fim: string;
  alvo: number;
  unidade: string | null;
  status: string;
  versao: number;
  corte: string;
  progresso: number | null;
  progresso_pb: number | null;
  atingida: boolean | null;
  resultados_considerados: number;
}

export async function metasParaFechamento(
  db: D1Database,
  empresaId: string,
  fuso: string,
  inicio: string,
  fim: string,
): Promise<{ metas: MetaNoFechamento[]; marca: string }> {
  const lidas = await db
    .prepare(
      `SELECT id, categoria, nome, inicio, fim, alvo, unidade, status, versao FROM metas
        WHERE empresa_id = ? AND fora_do_fechamento = 0 AND inicio <= ? AND fim >= ?
        ORDER BY inicio, nome, id LIMIT 200`,
    )
    .bind(empresaId, fim, inicio)
    .all<Linha>();
  const marcaSql = await db
    .prepare(
      `SELECT (SELECT COUNT(*) || ':' || COALESCE(MAX(atualizado_em), 0) || ':' || COALESCE(SUM(fora_do_fechamento), 0) FROM metas WHERE empresa_id = ?1)
           || '|' || (SELECT COUNT(*) || ':' || COALESCE(MAX(criado_em), 0) FROM meta_registros WHERE empresa_id = ?1) AS marca`,
    )
    .bind(empresaId)
    .first<{ marca: string }>();
  const marca = marcaSql?.marca ?? '';
  if (lidas.results.length === 0) return { metas: [], marca };
  const [fat, ven, prod, reg] = await db.batch([
    db
      .prepare(
        `SELECT competencia AS d, sinal * valor_centavos AS v FROM faturamento_fatos WHERE empresa_id = ? AND competencia <= ?`,
      )
      .bind(empresaId, fim),
    db
      .prepare(
        `SELECT e.data_efetiva AS d, ei.quantidade AS v FROM entrega_itens ei JOIN entregas e ON e.id = ei.entrega_id AND e.empresa_id = ei.empresa_id WHERE ei.empresa_id = ? AND e.data_efetiva <= ?`,
      )
      .bind(empresaId, fim),
    db
      .prepare(
        `SELECT realizada_em AS t, unidades_produzidas AS v FROM producoes WHERE empresa_id = ? AND estado = 'realizada'`,
      )
      .bind(empresaId),
    db
      .prepare(
        `SELECT meta_id AS m, data AS d, valor AS v FROM meta_registros WHERE empresa_id = ? AND data <= ?`,
      )
      .bind(empresaId, fim),
  ]);
  const pontos = {
    faturamento: (fat?.results ?? []) as { d: string; v: number }[],
    vendas: (ven?.results ?? []) as { d: string; v: number }[],
    producao: ((prod?.results ?? []) as { t: number | null; v: number | null }[])
      .filter((r) => r.t !== null)
      .map((r) => ({ d: dataLocal(r.t as number, fuso), v: r.v ?? 0 }))
      .filter((r) => r.d <= fim),
  };
  const registros = (reg?.results ?? []) as { m: string; d: string; v: number }[];
  const metas = lidas.results.map((m): MetaNoFechamento => {
    const noIntervalo = <T extends { d: string }>(l: T[]) =>
      l.filter((x) => x.d >= m.inicio && x.d <= m.fim && x.d <= fim);
    const usados =
      m.categoria === 'personalizada'
        ? noIntervalo(registros.filter((r) => r.m === m.id))
        : noIntervalo(pontos[m.categoria as 'faturamento' | 'vendas' | 'producao']);
    const progresso = usados.length === 0 ? null : usados.reduce((a, x) => a + x.v, 0);
    return {
      ...m,
      corte: fim,
      progresso,
      progresso_pb: progresso === null ? null : Math.floor((progresso * 10_000) / m.alvo),
      atingida: progresso === null ? null : progresso >= m.alvo,
      resultados_considerados: usados.length,
    };
  });
  return { metas, marca };
}
