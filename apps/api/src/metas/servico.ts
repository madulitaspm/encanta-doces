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

const METAS_NO_PERIODO = `empresa_id = ? AND fora_do_fechamento = 0 AND inicio <= ? AND fim >= ?`;

/** Primeiro instante cuja data local já passou de `dia` (inclusive em transições de horário). */
function depoisDoDia(dia: string, fuso: string): number {
  const utc = Date.parse(`${dia}T00:00:00Z`);
  const umDia = 86_400_000;
  let anterior = utc - umDia;
  let posterior = utc + 2 * umDia;
  while (posterior - anterior > 1) {
    const meio = Math.floor((anterior + posterior) / 2);
    if (dataLocal(meio, fuso) <= dia) anterior = meio;
    else posterior = meio;
  }
  return posterior;
}

export function sqlMetasParaFechamento(
  empresa: string,
  inicio: string,
  fim: string,
  limitesProducao: string,
) {
  return {
    // A leitura e a guarda usam exatamente as mesmas definições, somas e contagens.
    sql: `SELECT COALESCE(json_group_array(json_object(
              'id', id, 'categoria', categoria, 'nome', nome, 'inicio', inicio, 'fim', fim,
              'alvo', alvo, 'unidade', unidade, 'status', status, 'versao', versao,
              'resultado', json(resultado)
            )), '[]') AS marca
          FROM (
            SELECT m.*, CASE m.categoria
              WHEN 'faturamento' THEN (
                SELECT json_array(COUNT(*), SUM(f.sinal * f.valor_centavos))
                  FROM faturamento_fatos f WHERE f.empresa_id = m.empresa_id
                    AND f.competencia BETWEEN m.inicio AND MIN(m.fim, p.corte)
              )
              WHEN 'vendas' THEN (
                SELECT json_array(COUNT(*), SUM(i.quantidade))
                  FROM entrega_itens i JOIN entregas e ON e.empresa_id = i.empresa_id AND e.id = i.entrega_id
                 WHERE i.empresa_id = m.empresa_id
                   AND e.data_efetiva BETWEEN m.inicio AND MIN(m.fim, p.corte)
              )
              WHEN 'producao' THEN CASE WHEN b.value IS NOT NULL THEN (
                SELECT json_array(COUNT(u.unidades_produzidas), SUM(u.unidades_produzidas))
                  FROM producoes u WHERE u.empresa_id = m.empresa_id AND u.estado = 'realizada'
                    AND u.realizada_em >= json_extract(b.value, '$[0]')
                    AND u.realizada_em < json_extract(b.value, '$[1]')
              ) END
              WHEN 'personalizada' THEN (
                SELECT json_array(COUNT(*), SUM(r.valor))
                  FROM meta_registros r WHERE r.empresa_id = m.empresa_id AND r.meta_id = m.id
                    AND r.data BETWEEN m.inicio AND MIN(m.fim, p.corte)
              )
            END AS resultado
            FROM (SELECT * FROM metas WHERE ${METAS_NO_PERIODO}) m
            CROSS JOIN (SELECT ? AS corte) p
            LEFT JOIN json_each(?) b ON b.key = m.inicio || '/' || MIN(m.fim, p.corte)
            ORDER BY m.inicio, m.nome, m.id
          )`,
    params: [empresa, fim, inicio, fim, limitesProducao],
  };
}

export async function metasParaFechamento(
  db: D1Database,
  empresaId: string,
  fuso: string,
  inicio: string,
  fim: string,
): Promise<{ metas: MetaNoFechamento[]; marca: string; limitesProducao: string } | null> {
  const datasProducao = await db
    .prepare(
      `SELECT DISTINCT inicio, MIN(fim, ?) AS fim FROM metas
        WHERE ${METAS_NO_PERIODO} AND categoria = 'producao'`,
    )
    .bind(fim, empresaId, fim, inicio)
    .all<{ inicio: string; fim: string }>();
  const limitesProducao = JSON.stringify(
    Object.fromEntries(
      datasProducao.results.map((periodo) => {
        const vespera = new Date(Date.parse(`${periodo.inicio}T00:00:00Z`) - 86_400_000)
          .toISOString()
          .slice(0, 10);
        return [
          `${periodo.inicio}/${periodo.fim}`,
          [depoisDoDia(vespera, fuso), depoisDoDia(periodo.fim, fuso)],
        ];
      }),
    ),
  );
  const can = sqlMetasParaFechamento(empresaId, inicio, fim, limitesProducao);
  const marca = (await db
    .prepare(can.sql)
    .bind(...can.params)
    .first<string>('marca'))!;
  const linhas = JSON.parse(marca) as (Linha & { resultado: [number, number | null] | null })[];
  // Uma meta de produção pode ter mudado entre as consultas. O próximo preparo relê os limites.
  if (linhas.some((m) => m.resultado === null)) return null;
  const metas = linhas.map(({ resultado, ...m }): MetaNoFechamento => {
    const [quantidade, progresso] = resultado!;
    return {
      ...m,
      corte: fim,
      progresso,
      progresso_pb: progresso === null ? null : Math.floor((progresso * 10_000) / m.alvo),
      atingida: progresso === null ? null : progresso >= m.alvo,
      resultados_considerados: quantidade,
    };
  });
  return { metas, marca, limitesProducao };
}
