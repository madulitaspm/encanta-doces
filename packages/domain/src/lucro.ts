import { arredondarNumero, type PoliticaArredondamento } from './arredondamento';
import {
  comparar,
  dividir,
  fracao,
  multiplicar,
  somar,
  somarTodas,
  subtrair,
  ZERO,
  type Fracao,
} from './fracao';
import { conhecido, desconhecido, type Valor } from './valor';

/**
 * Decisão Q7 (aprovada em 02/12/2026): custo médio ponderado do estoque como referência
 * principal, custo de reposição como complemento, custos históricos preservados nas vendas.
 * Ingredientes, embalagens, mão de obra, taxas, impostos e despesas fixas ficam SEPARADOS.
 *
 *   custo de produção     = ingredientes + embalagens + mão de obra + gás/energia/outros diretos
 *   margem de contribuição = preço − ingredientes − embalagens − gás/energia − taxas − impostos
 *   lucro estimado        = margem de contribuição − mão de obra − despesas fixas rateadas
 *   margem de lucro est.  = lucro estimado / preço        (sobre a venda)
 *   markup                = (preço − custo de produção) / custo de produção (sobre o custo)
 *
 * Parâmetro desconhecido NUNCA vira zero: o resultado que depende dele fica "indisponível".
 * Faturamento, caixa, margem, markup e lucro são grandezas distintas.
 */

const PB = 10_000;

// ---------- custo médio ponderado e custo de reposição ----------

export interface LoteCusto {
  /** Quantidade restante na unidade-base (milésimos), > 0. */
  quantidade: bigint;
  /** Custo por unidade-base, exato. */
  custoUnitario: Fracao;
}

/** Custo médio ponderado pelas quantidades restantes. Sem lote com saldo → desconhecido. */
export function custoMedioPonderado(lotes: readonly LoteCusto[]): Valor<Fracao> {
  const validos = lotes.filter((l) => l.quantidade > 0n);
  if (validos.length === 0) return desconhecido('sem estoque com custo conhecido');
  let total = ZERO;
  let qtd = 0n;
  for (const l of validos) {
    if (comparar(l.custoUnitario, ZERO) < 0) return desconhecido('custo negativo em lote');
    total = somar(total, multiplicar(l.custoUnitario, fracao(l.quantidade)));
    qtd += l.quantidade;
  }
  return conhecido(dividir(total, fracao(qtd)));
}

export interface CompraCusto {
  /** ISO 8601 (data efetiva da compra). */
  data: string;
  custoUnitario: Fracao;
}

/** Custo de reposição = custo unitário da compra mais recente. */
export function custoDeReposicao(compras: readonly CompraCusto[]): Valor<Fracao> {
  if (compras.length === 0) return desconhecido('sem compra registrada');
  const ult = [...compras].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))[0]!;
  return conhecido(ult.custoUnitario);
}

/** Variação percentual (pontos-base) do custo de reposição sobre o médio. Nulo se indefinida. */
export function variacaoReposicaoPb(medio: Valor<Fracao>, reposicao: Valor<Fracao>): number | null {
  if (!medio.conhecido || !reposicao.conhecido) return null;
  if (comparar(medio.valor, ZERO) <= 0) return null;
  const v = dividir(subtrair(reposicao.valor, medio.valor), medio.valor);
  return arredondarNumero(multiplicar(v, fracao(PB)), 'meio_para_cima');
}

// ---------- despesas fixas e rateio ----------

export interface DespesaFixa {
  id: string;
  /** Valor mensal em centavos. */
  valorMensalCentavos: number;
  /** Critério exclusivo desta despesa; ausente = rateio indisponível. */
  criterioRateio?: TipoCriterioRateio | undefined;
  /** Já incluída no custo de produção (ex.: mão de obra, gás): é excluída do rateio. */
  jaContadaNoCusto?: boolean;
}

export type CriterioRateio =
  | { tipo: 'por_unidade'; unidadesNoMes: Valor<number> }
  | { tipo: 'por_hora'; horasProdutivasNoMes: Valor<number>; minutosDoProduto: number }
  | { tipo: 'percentual_receita'; receitaDoMesCentavos: Valor<number> };

export interface RateioDespesasFixas {
  totalMensalCentavos: number;
  excluidasPorDuplicidade: string[];
  /** Despesa fixa por unidade vendida, exata. */
  porUnidade: Valor<Fracao>;
}

export type TipoCriterioRateio = 'por_unidade' | 'por_hora' | 'percentual_receita';

export interface BasesRateioPorDespesa {
  unidadesNoMes: Valor<number>;
  horasProdutivasNoMes: Valor<number>;
  receitaDoMesCentavos: Valor<number>;
  /** Tempo de produção por unidade vendável; null = não informado. */
  minutosDoProduto: number | null;
  precoUnitarioCentavos: number | null;
}

export interface ItemRateioDespesaFixa {
  id: string;
  criterioRateio: TipoCriterioRateio | null;
  excluidaPorDuplicidade: boolean;
  /** null quando a despesa foi excluída por já estar no custo. */
  porUnidade: Valor<Fracao> | null;
}

export interface RateioDespesasFixasDetalhado {
  totalMensalCentavos: number;
  excluidasPorDuplicidade: string[];
  porUnidade: Valor<Fracao>;
  itens: ItemRateioDespesaFixa[];
}

function ratearDespesaPorUnidade(
  despesa: DespesaFixa,
  bases: BasesRateioPorDespesa,
): Valor<Fracao> {
  const valor = fracao(despesa.valorMensalCentavos);
  switch (despesa.criterioRateio) {
    case 'por_unidade': {
      const b = bases.unidadesNoMes;
      if (!b.conhecido) return desconhecido(`unidades do mês: ${b.motivo}`);
      if (b.valor <= 0) return desconhecido('unidades do mês deve ser > 0');
      return conhecido(dividir(valor, fracao(b.valor)), b.qualidade);
    }
    case 'por_hora': {
      const b = bases.horasProdutivasNoMes;
      if (!b.conhecido) return desconhecido(`horas produtivas: ${b.motivo}`);
      if (b.valor <= 0 || bases.minutosDoProduto === null || bases.minutosDoProduto < 0)
        return desconhecido('horas produtivas ou tempo do produto indisponível');
      const minutosMes = Math.round(b.valor * 60);
      if (!Number.isSafeInteger(minutosMes) || minutosMes <= 0)
        return desconhecido('base mensal de horas inválida');
      return conhecido(
        multiplicar(
          dividir(valor, fracao(minutosMes)),
          fracao(Math.round(bases.minutosDoProduto * 1000), 1000),
        ),
        b.qualidade,
      );
    }
    case 'percentual_receita': {
      const b = bases.receitaDoMesCentavos;
      if (!b.conhecido) return desconhecido(`receita do mês: ${b.motivo}`);
      if (b.valor <= 0 || bases.precoUnitarioCentavos === null || bases.precoUnitarioCentavos <= 0)
        return desconhecido('receita do mês ou preço unitário indisponível');
      return conhecido(
        multiplicar(dividir(valor, fracao(b.valor)), fracao(bases.precoUnitarioCentavos)),
        b.qualidade,
      );
    }
    default:
      return desconhecido('critério de rateio não configurado para a despesa');
  }
}

/**
 * Rateia cada despesa fixa pelo seu próprio critério. Uma despesa usa exatamente um método;
 * ausência de critério/base deixa apenas aquela parcela indisponível, sem redistribuição.
 * Despesas já incluídas no custo são excluídas para impedir dupla contagem.
 */
export function ratearDespesasFixasPorDespesa(
  despesas: readonly DespesaFixa[],
  bases: BasesRateioPorDespesa,
): RateioDespesasFixasDetalhado {
  const itens = despesas.map((d): ItemRateioDespesaFixa => {
    if (!Number.isSafeInteger(d.valorMensalCentavos) || d.valorMensalCentavos < 0)
      throw new RangeError(`Despesa fixa inválida: ${d.id}`);
    if (d.jaContadaNoCusto)
      return {
        id: d.id,
        criterioRateio: d.criterioRateio ?? null,
        excluidaPorDuplicidade: true,
        porUnidade: null,
      };
    return {
      id: d.id,
      criterioRateio: d.criterioRateio ?? null,
      excluidaPorDuplicidade: false,
      porUnidade: ratearDespesaPorUnidade(d, bases),
    };
  });
  const excluidas = itens.filter((i) => i.excluidaPorDuplicidade).map((i) => i.id);
  const elegiveis = despesas.filter((d) => !d.jaContadaNoCusto);
  const total = elegiveis.reduce((s, d) => s + d.valorMensalCentavos, 0);
  if (!Number.isSafeInteger(total)) throw new RangeError('Total de despesas fixas fora do limite');
  const resultados = itens
    .filter((i) => !i.excluidaPorDuplicidade)
    .map((i) => i.porUnidade as Valor<Fracao>);
  const faltantes = itens
    .filter((i) => !i.excluidaPorDuplicidade && i.porUnidade && !i.porUnidade.conhecido)
    .map(
      (i) => `${i.id}: ${(i.porUnidade as Extract<Valor<Fracao>, { conhecido: false }>).motivo}`,
    );
  let porUnidade: Valor<Fracao>;
  if (faltantes.length) porUnidade = desconhecido(faltantes.join('; '));
  else {
    const conhecidos = resultados.filter(
      (v): v is Extract<Valor<Fracao>, { conhecido: true }> => v.conhecido,
    );
    porUnidade = conhecido(
      somarTodas(conhecidos.map((v) => v.valor)),
      conhecidos.some((v) => v.qualidade === 'estimado') ? 'estimado' : 'confirmado',
    );
  }
  return {
    totalMensalCentavos: total,
    excluidasPorDuplicidade: excluidas,
    porUnidade,
    itens,
  };
}

/**
 *
 * Rateia as despesas fixas por unidade conforme o critério configurado.
 * `precoUnitarioCentavos` só é necessário no critério `percentual_receita`.
 */
export function ratearDespesasFixas(
  despesas: readonly DespesaFixa[],
  criterio: CriterioRateio,
  precoUnitarioCentavos?: number,
): RateioDespesasFixas {
  const excluidas = despesas.filter((d) => d.jaContadaNoCusto).map((d) => d.id);
  const total = despesas
    .filter((d) => !d.jaContadaNoCusto)
    .reduce((s, d) => {
      if (!Number.isSafeInteger(d.valorMensalCentavos) || d.valorMensalCentavos < 0)
        throw new RangeError(`Despesa fixa inválida: ${d.id}`);
      return s + d.valorMensalCentavos;
    }, 0);
  const base = { totalMensalCentavos: total, excluidasPorDuplicidade: excluidas };
  const T = fracao(total);
  switch (criterio.tipo) {
    case 'por_unidade': {
      const u = criterio.unidadesNoMes;
      if (!u.conhecido)
        return { ...base, porUnidade: desconhecido(`unidades do mês: ${u.motivo}`) };
      if (u.valor <= 0)
        return { ...base, porUnidade: desconhecido('unidades do mês deve ser > 0') };
      return { ...base, porUnidade: conhecido(dividir(T, fracao(u.valor)), u.qualidade) };
    }
    case 'por_hora': {
      const h = criterio.horasProdutivasNoMes;
      if (!h.conhecido)
        return { ...base, porUnidade: desconhecido(`horas produtivas: ${h.motivo}`) };
      if (h.valor <= 0 || criterio.minutosDoProduto < 0)
        return { ...base, porUnidade: desconhecido('horas produtivas deve ser > 0') };
      const porMinuto = dividir(T, fracao(Math.round(h.valor * 60)));
      return {
        ...base,
        porUnidade: conhecido(
          multiplicar(porMinuto, fracao(Math.round(criterio.minutosDoProduto * 1000), 1000)),
          h.qualidade,
        ),
      };
    }
    case 'percentual_receita': {
      const r = criterio.receitaDoMesCentavos;
      if (!r.conhecido) return { ...base, porUnidade: desconhecido(`receita do mês: ${r.motivo}`) };
      if (r.valor <= 0 || precoUnitarioCentavos === undefined)
        return { ...base, porUnidade: desconhecido('receita do mês ou preço indisponível') };
      return {
        ...base,
        porUnidade: conhecido(
          multiplicar(dividir(T, fracao(r.valor)), fracao(precoUnitarioCentavos)),
          r.qualidade,
        ),
      };
    }
  }
}

// ---------- resultado unitário ----------

export interface EntradaLucro {
  precoCentavos: number;
  /** Cada componente por unidade vendida, em centavos (exato). */
  ingredientes: Valor<Fracao>;
  embalagens: Valor<Fracao>;
  maoDeObra: Valor<Fracao>;
  /** Gás, energia da receita e outros custos diretos de produção (por unidade). */
  outrosDiretos: Valor<Fracao>;
  /** Taxa percentual de recebimento/plataforma (pontos-base) e tarifa fixa por venda (centavos). */
  taxaPercentualPb: Valor<number>;
  tarifaFixaCentavos: Valor<number>;
  /** Imposto percentual sobre a venda (pontos-base). Desconhecido não vira 0. */
  impostoPercentualPb: Valor<number>;
  /** Despesas fixas por unidade (ver ratearDespesasFixas). */
  despesasFixasPorUnidade: Valor<Fracao>;
}

export type Disponibilidade = 'completo' | 'estimado' | 'indisponivel';

export interface MedidaCentavos {
  disponibilidade: Disponibilidade;
  centavos: number | null;
  faltantes: string[];
}
export interface MedidaPb {
  disponibilidade: Disponibilidade;
  pb: number | null;
  faltantes: string[];
}

export interface ResultadoLucro {
  precoCentavos: number;
  custoProducao: MedidaCentavos;
  margemContribuicao: MedidaCentavos;
  margemContribuicaoPb: MedidaPb;
  lucroEstimado: MedidaCentavos;
  margemLucroEstimadaPb: MedidaPb;
  markupPb: MedidaPb;
}

type Parte = { nome: string; v: Valor<Fracao> };

function combinar(
  partes: Parte[],
  fn: (valores: Fracao[]) => Fracao,
): { f: Fracao | null; disp: Disponibilidade; faltantes: string[] } {
  const faltantes = partes.filter((p) => !p.v.conhecido).map((p) => p.nome);
  if (faltantes.length) return { f: null, disp: 'indisponivel', faltantes };
  const conhecidos = partes.map((p) => p.v as Extract<Valor<Fracao>, { conhecido: true }>);
  const estimado = conhecidos.some((c) => c.qualidade === 'estimado');
  return {
    f: fn(conhecidos.map((c) => c.valor)),
    disp: estimado ? 'estimado' : 'completo',
    faltantes: [],
  };
}

const pbParaFracao = (v: Valor<number>): Valor<Fracao> =>
  v.conhecido ? conhecido(fracao(v.valor, PB), v.qualidade) : v;
const numParaFracao = (v: Valor<number>): Valor<Fracao> =>
  v.conhecido ? conhecido(fracao(v.valor), v.qualidade) : v;

export function calcularLucroUnitario(
  e: EntradaLucro,
  politica: PoliticaArredondamento,
): ResultadoLucro {
  if (!Number.isSafeInteger(e.precoCentavos) || e.precoCentavos <= 0)
    throw new RangeError('Preço deve ser positivo');
  const preco = fracao(e.precoCentavos);
  const cents = (r: ReturnType<typeof combinar>): MedidaCentavos => ({
    disponibilidade: r.disp,
    centavos: r.f ? arredondarNumero(r.f, politica.monetario) : null,
    faltantes: r.faltantes,
  });
  const emPb = (r: ReturnType<typeof combinar>): MedidaPb => ({
    disponibilidade: r.disp,
    pb: r.f ? arredondarNumero(multiplicar(r.f, fracao(PB)), politica.percentual) : null,
    faltantes: r.faltantes,
  });

  const ing: Parte = { nome: 'ingredientes', v: e.ingredientes };
  const emb: Parte = { nome: 'embalagens', v: e.embalagens };
  const mao: Parte = { nome: 'mão de obra', v: e.maoDeObra };
  const out: Parte = { nome: 'gás, energia e outros custos diretos', v: e.outrosDiretos };
  const taxa: Parte = { nome: 'taxa percentual', v: pbParaFracao(e.taxaPercentualPb) };
  const tarifa: Parte = { nome: 'tarifa fixa', v: numParaFracao(e.tarifaFixaCentavos) };
  const imp: Parte = { nome: 'imposto', v: pbParaFracao(e.impostoPercentualPb) };
  const fixas: Parte = { nome: 'despesas fixas', v: e.despesasFixasPorUnidade };

  const custoProd = combinar([ing, emb, mao, out], (v) => somarTodas(v));
  const receitaLiquida = (t: Fracao, tf: Fracao, im: Fracao) =>
    subtrair(subtrair(preco, somar(multiplicar(preco, t), tf)), multiplicar(preco, im));
  const contrib = combinar([ing, emb, out, taxa, tarifa, imp], ([i, m, o, t, tf, im]) =>
    subtrair(receitaLiquida(t!, tf!, im!), somarTodas([i!, m!, o!])),
  );
  const lucro = combinar(
    [ing, emb, out, taxa, tarifa, imp, mao, fixas],
    ([i, m, o, t, tf, im, mo, fx]) =>
      subtrair(subtrair(receitaLiquida(t!, tf!, im!), somarTodas([i!, m!, o!])), somar(mo!, fx!)),
  );
  const sobrePreco = (r: ReturnType<typeof combinar>) =>
    r.f ? { ...r, f: dividir(r.f, preco) } : r;
  const mk =
    custoProd.f && comparar(custoProd.f, ZERO) > 0
      ? { ...custoProd, f: dividir(subtrair(preco, custoProd.f), custoProd.f) }
      : {
          f: null,
          disp: 'indisponivel' as Disponibilidade,
          faltantes: custoProd.faltantes.length
            ? custoProd.faltantes
            : ['custo de produção positivo'],
        };

  return {
    precoCentavos: e.precoCentavos,
    custoProducao: cents(custoProd),
    margemContribuicao: cents(contrib),
    margemContribuicaoPb: emPb(sobrePreco(contrib)),
    lucroEstimado: cents(lucro),
    margemLucroEstimadaPb: emPb(sobrePreco(lucro)),
    markupPb: emPb(mk),
  };
}

/** Variação de custo que justifica revisar o preço (usada pelo Alquimista para propor revisão). */
export function precisaRevisarPreco(
  medio: Valor<Fracao>,
  reposicao: Valor<Fracao>,
  limitePb = 500,
): boolean {
  const v = variacaoReposicaoPb(medio, reposicao);
  return v !== null && v >= limitePb;
}
