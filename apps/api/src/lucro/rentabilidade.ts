import {
  POLITICA_PROVISORIA,
  arredondarNumero,
  somar,
  conhecido,
  desconhecido,
  dividir,
  fracao,
  multiplicar,
  subtrair,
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

export interface PeriodoRanking {
  /** Datas de entrega 'AAAA-MM-DD' (inclusive). Ausente = sem limite. */
  inicio?: string;
  fim?: string;
}

/** Parâmetros que dependem da proprietária (desconhecido = indicador indisponível, nunca zero). */
export interface ParametrosRanking {
  taxaPb: Valor<number>;
  impostoPb: Valor<number>;
  tarifaCentavos: Valor<number>;
}

const PB = fracao(10_000);

export async function rankingRentabilidadeHistorica(
  db: D1Database,
  empresaId: string,
  periodo: PeriodoRanking = {},
  parametros?: ParametrosRanking,
  /** Custo de produção ATUAL por unidade (centavos) de cada produto; só para a variação de custo. */
  custoAtual: ReadonlyMap<string, number | null> = new Map(),
) {
  const r = await db
    .prepare(
      `SELECT p.id AS produto_id, p.nome, SUM(ei.quantidade) AS quantidade,
              SUM(ei.valor_centavos) AS valor_centavos, h.custo_unitario_exato AS custo
         FROM entrega_itens ei
         JOIN entregas en ON en.id = ei.entrega_id AND en.empresa_id = ei.empresa_id
         JOIN pedido_itens pi ON pi.id = ei.pedido_item_id AND pi.empresa_id = ei.empresa_id
         JOIN produtos p ON p.id = pi.produto_id AND p.empresa_id = pi.empresa_id
         LEFT JOIN custo_venda_historico h ON h.entrega_item_id = ei.id AND h.empresa_id = ei.empresa_id
        WHERE ei.empresa_id = ? AND (?2 IS NULL OR en.data_efetiva >= ?2) AND (?3 IS NULL OR en.data_efetiva <= ?3)
        GROUP BY p.id, p.nome, h.custo_unitario_exato
        ORDER BY p.id, h.custo_unitario_exato`,
    )
    .bind(empresaId, periodo.inicio ?? null, periodo.fim ?? null)
    .all<Linha>();
  const nomes = new Map<string, string>();
  const receita = new Map<string, number>();
  const quantidade = new Map<string, number>();
  const custo = new Map<string, Fracao>();
  const semCusto = new Set<string>();
  for (const l of r.results) {
    nomes.set(l.produto_id, l.nome);
    receita.set(l.produto_id, (receita.get(l.produto_id) ?? 0) + l.valor_centavos);
    quantidade.set(l.produto_id, (quantidade.get(l.produto_id) ?? 0) + l.quantidade);
    const c = frac(l.custo);
    if (!c) {
      semCusto.add(l.produto_id);
      continue;
    }
    const acc = custo.get(l.produto_id) ?? fracao(0);
    custo.set(l.produto_id, somar(acc, multiplicar(c, fracao(l.quantidade))));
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

  /** Margem de contribuição histórica = receita − custo − (taxa+imposto)×receita − tarifa×unidades. */
  const contribuicao = (id: string): { centavos: number | null; faltantes: string[] } => {
    const faltantes: string[] = [];
    if (!parametros) return { centavos: null, faltantes: ['taxas e imposto não configurados'] };
    if (!parametros.taxaPb.conhecido) faltantes.push('taxa de pagamento');
    if (!parametros.impostoPb.conhecido) faltantes.push('imposto');
    if (!parametros.tarifaCentavos.conhecido) faltantes.push('tarifa fixa');
    const c = custo.get(id);
    if (semCusto.has(id) || !c) faltantes.push('custo histórico');
    if (
      faltantes.length ||
      !parametros.taxaPb.conhecido ||
      !parametros.impostoPb.conhecido ||
      !parametros.tarifaCentavos.conhecido ||
      !c
    )
      return { centavos: null, faltantes };
    const rec = fracao(receita.get(id) ?? 0);
    const descontos = multiplicar(
      rec,
      dividir(fracao(parametros.taxaPb.valor + parametros.impostoPb.valor), PB),
    );
    const tarifas = multiplicar(
      fracao(parametros.tarifaCentavos.valor),
      fracao(quantidade.get(id) ?? 0),
    );
    return {
      centavos: arredondarNumero(
        subtrair(subtrair(subtrair(rec, c), descontos), tarifas),
        POLITICA_PROVISORIA.monetario,
      ),
      faltantes: [],
    };
  };
  const variacao = (id: string): number | null => {
    const c = custo.get(id);
    const q = quantidade.get(id) ?? 0;
    const atual = custoAtual.get(id);
    if (!c || semCusto.has(id) || q <= 0 || atual === null || atual === undefined) return null;
    const medio = dividir(c, fracao(q));
    if (medio.n <= 0n) return null;
    return arredondarNumero(
      multiplicar(dividir(subtrair(fracao(atual), medio), medio), PB),
      POLITICA_PROVISORIA.percentual,
    );
  };

  return {
    base: 'entregas confirmadas, com o custo da época preservado',
    periodo: { inicio: periodo.inicio ?? null, fim: periodo.fim ?? null },
    nao_e_lucro_liquido: true,
    ranking: out.ranking.map((l) => {
      const mc = contribuicao(l.produtoId);
      return {
        produto_id: l.produtoId,
        nome: nomes.get(l.produtoId) ?? l.produtoId,
        quantidade_vendida: quantidade.get(l.produtoId) ?? 0,
        receita_centavos: l.receitaCentavos,
        custo_centavos: l.custoCentavos,
        lucro_bruto_centavos: l.lucroBrutoCentavos,
        margem_bruta_pb: l.margemBrutaPb,
        margem_contribuicao_centavos: mc.centavos,
        margem_contribuicao_faltantes: mc.faltantes,
        variacao_custo_atual_sobre_historico_pb: variacao(l.produtoId),
      };
    }),
    sem_informacao: out.semInformacao.map((s) => ({
      produto_id: s.produtoId,
      nome: nomes.get(s.produtoId) ?? s.produtoId,
      quantidade_vendida: quantidade.get(s.produtoId) ?? 0,
      motivo: s.motivo,
    })),
  };
}
