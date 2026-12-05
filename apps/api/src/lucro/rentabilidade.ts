import {
  POLITICA_PROVISORIA,
  arredondarNumero,
  somar,
  conhecido,
  desconhecido,
  fracao,
  multiplicar,
  rankearRentabilidade,
  type EntradaRentabilidade,
  type Fracao,
  type Valor,
} from '@encanta/domain';

/**
 * Ranking de rentabilidade pelo CUSTO HISTÓRICO preservado na entrega (custo_venda_historico).
 * Lucro bruto (receita − custo); NÃO é lucro líquido. Produto com algum item entregue sem custo
 * conhecido fica "sem informação" (nunca custo zero). Cálculo determinístico, sem IA.
 */
interface Linha {
  produto_id: string;
  nome: string;
  quantidade: number;
  valor_centavos: number;
  custo: string | null;
}

const frac = (t: string | null): Fracao | null => {
  if (!t) return null;
  if (!/^\d+(?:\/\d+)?$/.test(t)) return null;
  const [n, d = '1'] = t.split('/');
  try {
    return fracao(BigInt(n!), BigInt(d));
  } catch {
    return null;
  }
};

export async function rankingRentabilidadeHistorica(db: D1Database, empresaId: string) {
  const r = await db
    .prepare(
      `SELECT p.id AS produto_id, p.nome, SUM(ei.quantidade) AS quantidade,
              SUM(ei.valor_centavos) AS valor_centavos, h.custo_unitario_exato AS custo
         FROM entrega_itens ei
         JOIN pedido_itens pi ON pi.id = ei.pedido_item_id AND pi.empresa_id = ei.empresa_id
         JOIN produtos p ON p.id = pi.produto_id AND p.empresa_id = pi.empresa_id
         LEFT JOIN custo_venda_historico h ON h.entrega_item_id = ei.id AND h.empresa_id = ei.empresa_id
        WHERE ei.empresa_id = ?
        GROUP BY p.id, p.nome, h.custo_unitario_exato
        ORDER BY p.id, h.custo_unitario_exato`,
    )
    .bind(empresaId)
    .all<Linha>();
  const nomes = new Map<string, string>();
  const receita = new Map<string, number>();
  const custo = new Map<string, Fracao>();
  const semCusto = new Set<string>();
  for (const l of r.results) {
    nomes.set(l.produto_id, l.nome);
    receita.set(l.produto_id, (receita.get(l.produto_id) ?? 0) + l.valor_centavos);
    const c = frac(l.custo);
    if (!c) {
      semCusto.add(l.produto_id);
      continue;
    }
    const acc = custo.get(l.produto_id) ?? fracao(0);
    const parcela = multiplicar(c, fracao(l.quantidade));
    custo.set(l.produto_id, somar(acc, parcela));
  }
  const entradas: EntradaRentabilidade[] = [...nomes.keys()].map((id) => {
    const c = custo.get(id);
    const custoValor: Valor<number> =
      semCusto.has(id) || !c
        ? desconhecido('entrega sem custo registrado (ficha técnica não calculada na época)')
        : conhecido(arredondarNumero(c, POLITICA_PROVISORIA.monetario));
    return {
      produtoId: id,
      receitaCentavos: conhecido(receita.get(id) ?? 0),
      custoCentavos: custoValor,
    };
  });
  const out = rankearRentabilidade(entradas, POLITICA_PROVISORIA);
  return {
    base: 'entregas confirmadas, com o custo da época preservado',
    nao_e_lucro_liquido: true,
    ranking: out.ranking.map((l) => ({
      produto_id: l.produtoId,
      nome: nomes.get(l.produtoId) ?? l.produtoId,
      receita_centavos: l.receitaCentavos,
      custo_centavos: l.custoCentavos,
      lucro_bruto_centavos: l.lucroBrutoCentavos,
      margem_bruta_pb: l.margemBrutaPb,
    })),
    sem_informacao: out.semInformacao.map((s) => ({
      produto_id: s.produtoId,
      nome: nomes.get(s.produtoId) ?? s.produtoId,
      motivo: s.motivo,
    })),
  };
}
