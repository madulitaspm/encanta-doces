import {
  calcularLucroUnitario,
  conhecido,
  custoDeReposicao,
  custoMedioPonderado,
  desconhecido,
  dividir,
  fracao,
  multiplicar,
  POLITICA_PROVISORIA,
  precisaRevisarPreco,
  ratearDespesasFixasPorDespesa,
  somar,
  somarTodas,
  subtrair,
  variacaoReposicaoPb,
  ZERO,
  type TipoCriterioRateio,
  type DespesaFixa,
  type Fracao,
  type Valor,
  pontoDeEquilibrio,
} from '@encanta/domain';
import { rankingRentabilidadeHistorica, type PeriodoRanking } from './rentabilidade';
import type { ParametrosMemoria } from '../memoria/memoria';

/**
 * Q7 (aprovada 02/12/2026) — leitura determinística de custo, margem de contribuição, lucro
 * estimado e alertas de aumento de custo. Poucas consultas D1 (limite de 50 por invocação):
 * tudo é agregado em memória. Nada é gravado. Dados protegidos (N4): só `financeiro:ler`.
 */
const LIMITE_PRODUTOS = 200;
const LIMITE_ITENS = 2000;

const frac = (t: string | null | undefined): Fracao | null => {
  if (!t) return null;
  const [n, d] = t.split('/');
  try {
    return fracao(BigInt(n ?? ''), BigInt(d ?? '1'));
  } catch {
    return null;
  }
};
const centavos = (f: Fracao | null) =>
  f === null ? null : Number((f.n * 100n + f.d / 2n) / f.d / 100n);

interface LinhaProduto {
  produto_id: string;
  nome: string;
  preco: number | null;
  versao_id: string;
  rend: number | null;
  perda_pb: number | null;
  minutos: number | null;
  ficha_id: string | null;
  ficha_status: string | null;
  componentes: string | null;
  contem_estimativa: number | null;
  ficha_parametros_id: string | null;
}
interface LinhaItem {
  versao_id: string;
  insumo_id: string;
  nome: string;
  qtd: number;
  tipo: string;
}
interface LinhaLote {
  insumo_id: string;
  saldo: number;
  preco: number | null;
  qtd: number | null;
}
interface LinhaPreco {
  insumo_id: string;
  preco_centavos: number;
  conteudo_milesimos: number;
  data_referencia: string;
}

export interface MedidaSaida {
  disponibilidade: string;
  centavos?: number | null;
  pb?: number | null;
  faltantes: string[];
}

export async function apurarLucro(
  db: D1Database,
  empresaId: string,
  hoje: string,
  param: ParametrosMemoria | null,
  incluirRanking = true,
  periodo: PeriodoRanking = {},
) {
  const [produtos, itens, lotes, precos, fat] = await db.batch([
    db
      .prepare(
        `SELECT p.id AS produto_id, p.nome, v.id AS versao_id, v.rendimento_unidades AS rend, v.perda_pb, v.tempo_minutos AS minutos,
                (SELECT pp.preco_centavos FROM precos_produto pp WHERE pp.empresa_id = p.empresa_id AND pp.produto_id = p.id
                  ORDER BY pp.registrado_em DESC, pp.id DESC LIMIT 1) AS preco,
                f.id AS ficha_id, f.status AS ficha_status, f.componentes, f.contem_estimativa, f.parametros_id AS ficha_parametros_id
           FROM produtos p
           JOIN receitas r ON r.produto_id = p.id AND r.empresa_id = p.empresa_id
           JOIN receita_versoes v ON v.id = r.versao_vigente_id AND v.empresa_id = r.empresa_id
           LEFT JOIN fichas_tecnicas f ON f.id = (
             SELECT f2.id FROM fichas_tecnicas f2 WHERE f2.empresa_id = v.empresa_id AND f2.receita_versao_id = v.id
              ORDER BY f2.calculada_em DESC, f2.id DESC LIMIT 1)
          WHERE p.empresa_id = ? AND p.ativo = 1 ORDER BY p.nome, p.id LIMIT ?`,
      )
      .bind(empresaId, LIMITE_PRODUTOS),
    db
      .prepare(
        `SELECT ri.receita_versao_id AS versao_id, ri.insumo_id, i.nome, ri.quantidade_milesimos AS qtd, i.tipo
           FROM receita_itens ri JOIN insumos i ON i.id = ri.insumo_id AND i.empresa_id = ri.empresa_id
           JOIN receitas r ON r.versao_vigente_id = ri.receita_versao_id AND r.empresa_id = ri.empresa_id
          WHERE ri.empresa_id = ? LIMIT ?`,
      )
      .bind(empresaId, LIMITE_ITENS),
    db
      .prepare(
        `SELECT l.insumo_id, l.saldo_milesimos AS saldo, ci.preco_total_centavos AS preco, ci.quantidade_milesimos AS qtd
           FROM lotes l LEFT JOIN compra_itens ci ON ci.id = l.compra_item_id AND ci.empresa_id = l.empresa_id
          WHERE l.empresa_id = ? AND l.item_tipo = 'insumo' AND l.saldo_milesimos > 0
            AND l.estado IN ('disponivel', 'bloqueado') LIMIT ?`,
      )
      .bind(empresaId, LIMITE_ITENS * 2),
    db
      .prepare(
        `SELECT insumo_id, preco_centavos, conteudo_milesimos, data_referencia FROM precos_insumo
          WHERE empresa_id = ? ORDER BY data_referencia DESC, registrado_em DESC, id DESC LIMIT ?`,
      )
      .bind(empresaId, LIMITE_ITENS * 2),
    db
      .prepare(
        `SELECT COALESCE(SUM(sinal * valor_centavos), 0) AS total FROM faturamento_fatos
          WHERE empresa_id = ? AND competencia > date(?, '-30 days') AND competencia <= ?`,
      )
      .bind(empresaId, hoje, hoje),
  ]);
  const linhasProduto = (produtos?.results ?? []) as unknown as LinhaProduto[];
  const linhasItem = (itens?.results ?? []) as unknown as LinhaItem[];
  const linhasLote = (lotes?.results ?? []) as unknown as LinhaLote[];
  const linhasPreco = (precos?.results ?? []) as unknown as LinhaPreco[];
  const receita30d = Number(((fat?.results ?? [])[0] as { total: number } | undefined)?.total ?? 0);

  // custo unitário por milésimo: médio (lotes) e reposição (preço mais recente)
  const medio = new Map<string, Valor<Fracao>>();
  const porInsumoLotes = new Map<string, LinhaLote[]>();
  for (const l of linhasLote) {
    const arr = porInsumoLotes.get(l.insumo_id) ?? [];
    arr.push(l);
    porInsumoLotes.set(l.insumo_id, arr);
  }
  for (const [id, ls] of porInsumoLotes)
    medio.set(
      id,
      custoMedioPonderado(
        ls
          .filter((l) => l.preco !== null && l.qtd !== null && l.qtd > 0)
          .map((l) => ({
            quantidade: BigInt(l.saldo),
            custoUnitario: fracao(BigInt(l.preco as number), BigInt(l.qtd as number)),
          })),
      ),
    );
  const repoLista = new Map<string, { data: string; custoUnitario: Fracao }[]>();
  for (const p of linhasPreco) {
    if (p.conteudo_milesimos <= 0) continue;
    const arr = repoLista.get(p.insumo_id) ?? [];
    arr.push({
      data: p.data_referencia,
      custoUnitario: fracao(BigInt(p.preco_centavos), BigInt(p.conteudo_milesimos)),
    });
    repoLista.set(p.insumo_id, arr);
  }
  const reposicao = new Map<string, Valor<Fracao>>();
  for (const [id, lista] of repoLista) reposicao.set(id, custoDeReposicao(lista));

  const limite = param?.limite_alerta_pb ?? 500;
  const despesas: DespesaFixa[] = (() => {
    try {
      const arr = JSON.parse(param?.despesas_fixas ?? '[]') as {
        id: string;
        valorMensalCentavos: number;
        criterioRateio?: TipoCriterioRateio | null;
        jaContadaNoCusto?: boolean;
      }[];
      const criterios = new Set<TipoCriterioRateio>([
        'por_unidade',
        'por_hora',
        'percentual_receita',
      ]);
      return arr.map((d) => ({
        id: d.id,
        valorMensalCentavos: d.valorMensalCentavos,
        criterioRateio:
          d.criterioRateio && criterios.has(d.criterioRateio)
            ? d.criterioRateio
            : (param?.criterio_rateio ?? undefined),
        jaContadaNoCusto: d.jaContadaNoCusto === true,
      }));
    } catch {
      return [];
    }
  })();
  const temDespesas = despesas.length > 0;

  const taxaPb: Valor<number> =
    param?.taxa_percentual_pb != null
      ? conhecido(param.taxa_percentual_pb)
      : desconhecido('taxa de venda não configurada');
  const tarifa: Valor<number> =
    param?.tarifa_fixa_centavos != null
      ? conhecido(param.tarifa_fixa_centavos)
      : desconhecido('tarifa fixa não configurada');
  const imposto: Valor<number> =
    param?.imposto_pb != null
      ? conhecido(param.imposto_pb)
      : desconhecido('imposto não configurado');

  const itensPorVersao = new Map<string, LinhaItem[]>();
  for (const i of linhasItem) {
    const arr = itensPorVersao.get(i.versao_id) ?? [];
    arr.push(i);
    itensPorVersao.set(i.versao_id, arr);
  }

  const mostrar = (m: {
    disponibilidade: string;
    centavos?: number | null;
    pb?: number | null;
    faltantes: string[];
  }): MedidaSaida => m;

  const produtosSaida = linhasProduto.map((p) => {
    const comps = p.componentes ? (JSON.parse(p.componentes) as Record<string, string>) : null;
    const rend = p.rend && p.rend > 0 ? BigInt(p.rend) : null;
    const porUn = (k: string): Valor<Fracao> => {
      const f = comps ? frac(comps[k]) : null;
      if (!f || rend === null)
        return desconhecido(
          p.ficha_status === null ? 'ficha técnica ainda não calculada' : 'ficha incompleta',
        );
      return conhecido(dividir(f, fracao(rend)), p.contem_estimativa ? 'estimado' : 'confirmado');
    };
    const ingredientes: Valor<Fracao> = (() => {
      const a = porUn('ingredientes');
      const b = porUn('perdas');
      return a.conhecido && b.conhecido ? conhecido(somar(a.valor, b.valor), a.qualidade) : a;
    })();
    const outros: Valor<Fracao> = (() => {
      const a = porUn('energia');
      const b = porUn('outros');
      return a.conhecido && b.conhecido ? conhecido(somar(a.valor, b.valor), a.qualidade) : a;
    })();
    const preco = p.preco ?? null;

    // despesas fixas por unidade
    let porUnidadeFixas: Valor<Fracao> = desconhecido('despesas fixas não configuradas');
    let excluidas: string[] = [];
    let rateioDetalhado: ReturnType<typeof ratearDespesasFixasPorDespesa> | null = null;
    if (temDespesas && preco !== null) {
      rateioDetalhado = ratearDespesasFixasPorDespesa(despesas, {
        unidadesNoMes:
          param?.unidades_mes != null
            ? conhecido(param.unidades_mes)
            : desconhecido('unidades do mês não configuradas'),
        horasProdutivasNoMes:
          param?.horas_mes != null
            ? conhecido(param.horas_mes)
            : desconhecido('horas produtivas do mês não configuradas'),
        receitaDoMesCentavos:
          receita30d > 0
            ? conhecido(receita30d, 'estimado')
            : desconhecido('sem faturamento reconhecido nos últimos 30 dias'),
        minutosDoProduto: p.minutos != null && p.rend ? p.minutos / p.rend : null,
        precoUnitarioCentavos: preco,
      });
      porUnidadeFixas = rateioDetalhado.porUnidade;
      excluidas = rateioDetalhado.excluidasPorDuplicidade;
    } else if (temDespesas) {
      porUnidadeFixas = desconhecido(
        preco === null ? 'preço de venda indisponível' : 'critério de rateio não configurado',
      );
    }

    // mão de obra: quando o rateio é por hora, o tempo do produto vem do valor da hora da ficha
    const maoDeObra = porUn('maoDeObra');

    const resultado =
      preco !== null && preco > 0
        ? calcularLucroUnitario(
            {
              precoCentavos: preco,
              ingredientes,
              embalagens: porUn('embalagem'),
              maoDeObra,
              outrosDiretos: outros,
              taxaPercentualPb: taxaPb,
              tarifaFixaCentavos: tarifa,
              impostoPercentualPb: imposto,
              despesasFixasPorUnidade: porUnidadeFixas,
            },
            POLITICA_PROVISORIA,
          )
        : null;

    // ponto de equilíbrio HIPOTÉTICO (se só este produto fosse vendido). Critério produto × mix
    // pendente da proprietária; bloqueado sem preço, custo, taxas ou despesas fixas.
    const equilibrio = (() => {
      const base = [ingredientes, porUn('embalagem'), maoDeObra, outros];
      if (preco === null || preco <= 0)
        return { disponivel: false, motivo: 'preço de venda indisponível' };
      if (!base.every((v) => v.conhecido))
        return { disponivel: false, motivo: 'custo do produto incompleto' };
      if (!taxaPb.conhecido || !tarifa.conhecido || !imposto.conhecido)
        return { disponivel: false, motivo: 'taxa, tarifa ou imposto não configurados' };
      const fixas: Valor<number> = temDespesas
        ? conhecido(
            despesas
              .filter((d) => !d.jaContadaNoCusto)
              .reduce((a, d) => a + d.valorMensalCentavos, 0),
          )
        : desconhecido('despesas fixas não configuradas');
      const eq = pontoDeEquilibrio({
        precoCentavos: preco,
        parametros: {
          custoUnitario: somarTodas(base.map((v) => (v as { valor: Fracao }).valor)),
          taxaPercentualPb: taxaPb.valor + imposto.valor,
          tarifaFixaCentavos: tarifa.valor,
        },
        despesasFixasMensaisCentavos: fixas,
      });
      if (!eq.ok) return { disponivel: false, motivo: eq.detalhe ?? eq.erro };
      if (!eq.valor.conhecido) return { disponivel: false, motivo: eq.valor.motivo };
      return {
        disponivel: true,
        unidades: eq.valor.valor.unidades,
        faturamento_centavos: eq.valor.valor.faturamentoCentavos,
        hipotetico_so_este_produto: true,
        contribuicao_unitaria_exata: `${eq.valor.valor.contribuicaoUnitaria.n}/${eq.valor.valor.contribuicaoUnitaria.d}`,
      };
    })();

    // custo de produção a preço de REPOSIÇÃO (referência complementar)
    const itensV = itensPorVersao.get(p.versao_id) ?? [];
    let deltaTotal: Fracao | null = ZERO;
    const semReposicao: string[] = [];
    for (const it of itensV) {
      const rep = reposicao.get(it.insumo_id);
      const med = medio.get(it.insumo_id);
      if (!rep || !rep.conhecido) {
        semReposicao.push(it.nome);
        deltaTotal = null;
        continue;
      }
      if (deltaTotal === null) continue;
      const usado = med && med.conhecido ? med.valor : rep.valor; // mesmo critério da ficha
      let d = multiplicar(subtrair(rep.valor, usado), fracao(it.qtd));
      if (it.tipo === 'ingrediente' && p.perda_pb)
        d = multiplicar(d, somar(fracao(1), fracao(p.perda_pb, 10_000)));
      deltaTotal = somar(deltaTotal, d);
    }
    const custoProdMedio = resultado?.custoProducao.centavos ?? null;
    let custoProdReposicao: number | null = null;
    if (
      rend !== null &&
      deltaTotal !== null &&
      resultado?.custoProducao.disponibilidade !== 'indisponivel'
    ) {
      const base = [ingredientes, porUn('embalagem'), maoDeObra, outros];
      if (base.every((v) => v.conhecido))
        custoProdReposicao = centavos(
          somar(
            somarTodas(base.map((v) => (v as { valor: Fracao }).valor)),
            dividir(deltaTotal, fracao(rend)),
          ),
        );
    }
    return {
      produto_id: p.produto_id,
      nome: p.nome,
      preco_venda_centavos: preco,
      ficha: p.ficha_id ? { id: p.ficha_id, status: p.ficha_status } : null,
      componentes_por_unidade_centavos: {
        ingredientes: ingredientes.conhecido ? centavos(ingredientes.valor) : null,
        embalagens: porUn('embalagem').conhecido
          ? centavos((porUn('embalagem') as { valor: Fracao }).valor)
          : null,
        mao_de_obra: maoDeObra.conhecido ? centavos(maoDeObra.valor) : null,
        gas_energia_outros: outros.conhecido ? centavos(outros.valor) : null,
        despesas_fixas_rateadas: porUnidadeFixas.conhecido ? centavos(porUnidadeFixas.valor) : null,
      },
      custo_producao_medio: resultado ? mostrar(resultado.custoProducao) : null,
      ponto_equilibrio: equilibrio,
      custo_producao_reposicao_centavos: custoProdReposicao,
      variacao_reposicao_sobre_medio_pb:
        custoProdMedio && custoProdMedio > 0 && custoProdReposicao !== null
          ? Math.round(((custoProdReposicao - custoProdMedio) * 10_000) / custoProdMedio)
          : null,
      margem_contribuicao: resultado ? mostrar(resultado.margemContribuicao) : null,
      margem_contribuicao_pb: resultado ? mostrar(resultado.margemContribuicaoPb) : null,
      lucro_estimado: resultado ? mostrar(resultado.lucroEstimado) : null,
      margem_lucro_estimada_pb: resultado ? mostrar(resultado.margemLucroEstimadaPb) : null,
      markup_pb: resultado ? mostrar(resultado.markupPb) : null,
      pendencias: [
        ...(preco === null ? ['preço de venda não definido'] : []),
        ...(semReposicao.length ? [`sem preço de reposição: ${semReposicao.join(', ')}`] : []),
      ],
      despesas_excluidas_por_duplicidade: excluidas,
      rateio_despesas_fixas: rateioDetalhado
        ? rateioDetalhado.itens.map((i) => ({
            id: i.id,
            criterio_rateio: i.criterioRateio,
            excluida_por_duplicidade: i.excluidaPorDuplicidade,
            por_unidade_centavos:
              i.porUnidade?.conhecido === true ? centavos(i.porUnidade.valor) : null,
            motivo: i.porUnidade && !i.porUnidade.conhecido ? i.porUnidade.motivo : null,
          }))
        : null,
    };
  });

  // alertas de aumento de custo por insumo (reposição × médio)
  const nomesInsumo = new Map(linhasItem.map((i) => [i.insumo_id, i.nome]));
  const alertas = [...medio.entries()]
    .map(([id, m]) => {
      const rep = reposicao.get(id) ?? desconhecido('sem compra registrada');
      const v = variacaoReposicaoPb(m, rep);
      return {
        insumo_id: id,
        nome: nomesInsumo.get(id) ?? id,
        variacao_pb: v,
        acima_do_limite: precisaRevisarPreco(m, rep, limite),
        custo_medio_por_unidade_base: m.conhecido ? centavosPorUnidadeBase(m.valor) : null,
        custo_reposicao_por_unidade_base: rep.conhecido ? centavosPorUnidadeBase(rep.valor) : null,
      };
    })
    .filter((a) => a.acima_do_limite)
    .sort((a, b) => (b.variacao_pb ?? 0) - (a.variacao_pb ?? 0));

  return {
    referencia: 'custo médio ponderado do estoque (reposição como complemento)',
    limite_alerta_pb: limite,
    parametros_provisorios: param ? param.provisorio === 1 : null,
    parametros_numero: param?.numero ?? null,
    despesas_fixas_total_mensal_centavos: temDespesas
      ? despesas.filter((d) => !d.jaContadaNoCusto).reduce((s, d) => s + d.valorMensalCentavos, 0)
      : null,
    // D15.5: o que já foi configurado (sem valores) e o que ainda falta; nada é preenchido por padrão.
    parametros_situacao: [
      {
        id: 'valor_hora',
        rotulo: 'Valor da hora de trabalho',
        configurado: param?.valor_hora_centavos != null,
      },
      { id: 'taxa', rotulo: 'Taxa de pagamento', configurado: param?.taxa_percentual_pb != null },
      {
        id: 'tarifa',
        rotulo: 'Tarifa fixa por venda',
        configurado: param?.tarifa_fixa_centavos != null,
      },
      { id: 'imposto', rotulo: 'Imposto sobre a venda', configurado: param?.imposto_pb != null },
      { id: 'despesas_fixas', rotulo: 'Despesas fixas mensais', configurado: temDespesas },
      {
        id: 'unidades_mes',
        rotulo: 'Unidades produzidas por mês (base do rateio por unidade)',
        configurado: param?.unidades_mes != null,
      },
      {
        id: 'horas_mes',
        rotulo: 'Horas trabalhadas por mês (base do rateio por hora)',
        configurado: param?.horas_mes != null,
      },
      {
        id: 'criterio_rateio',
        rotulo: 'Critério de rateio de cada despesa',
        configurado:
          temDespesas &&
          despesas.every((d) => d.jaContadaNoCusto || d.criterioRateio !== undefined),
      },
    ],
    produtos: produtosSaida,
    alertas_aumento_de_custo: alertas,
    ranking_rentabilidade: incluirRanking
      ? await rankingRentabilidadeHistorica(
          db,
          empresaId,
          periodo,
          { taxaPb, impostoPb: imposto, tarifaCentavos: tarifa },
          new Map(
            produtosSaida.map((p) => [
              p.produto_id,
              p.custo_producao_medio?.disponibilidade === 'indisponivel'
                ? null
                : (p.custo_producao_medio?.centavos ?? null),
            ]),
          ),
        )
      : null,
  };
}

/** Custo por unidade-base (g, mL ou un): centavos com 4 casas, para exibição. */
function centavosPorUnidadeBase(porMilesimo: Fracao): number {
  const porUnidade = multiplicar(porMilesimo, fracao(1000));
  return Number((porUnidade.n * 10_000n) / porUnidade.d) / 10_000;
}
