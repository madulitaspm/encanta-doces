import {
  POLITICA_PROVISORIA,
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
  const [n, d] = t.split('/');
  try {
    return fracao(BigInt(n ?? ''), BigInt(d ?? '1'));
  } catch {
    return null;
  }
};

export async function rankingRentabilidadeHistorica(db: D1Database, empresaId: string) {
  const r = await db
    .prepare(
      `SELECT h.produto_id, p.nome, ei.quantidade, ei.valor_centavos, h.custo_unitario_exato AS custo
         FROM custo_venda_historico h
         JOIN entrega_itens ei ON ei.id = h.entrega_item_id AND ei.empresa_id = h.empresa_id
         JOIN produtos p ON p.id = h.produto_id AND p.empresa_id = h.empresa_id
        WHERE h.empresa_id = ? LIMIT 5000`,
    )
    .bind(empresaId)
    .all();
  const linhas = (r.results ?? []) as unknown as Linha[];
  const nomes = new Map<string, string>();
  const receita = new Map<string, number>();
  const custo = new Map<string, Fracao>();
  const semCusto = new Set<string>();
  for (const l of linhas) {
    nomes.set(l.produto_id, l.nome);
    receita.set(l.produto_id, (receita.get(l.produto_id) ?? 0) + l.valor_centavos);
    const c = frac(l.custo);
    if (!c) {
      semCusto.add(l.produto_id);
      continue;
    }
    const acc = custo.get(l.produto_id) ?? fracao(0);
    const parcela = multiplicar(c, fracao(l.quantidade));
    custo.set(l.produto_id, fracao(acc.n * parcela.d + parcela.n * acc.d, acc.d * parcela.d));
  }
  const entradas: EntradaRentabilidade[] = [...nomes.keys()].map((id) => {
    const c = custo.get(id);
    const custoValor: Valor<number> =
      semCusto.has(id) || !c
        ? desconhecido('entrega sem custo registrado (ficha técnica não calculada na época)')
        : conhecido(Number((c.n + c.d / 2n) / c.d));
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
