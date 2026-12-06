import { dividir, fracao, multiplicar, somar, somarTodas, ZERO, type Fracao } from './fracao';
import { arredondarNumero, type PoliticaArredondamento } from './arredondamento';
import type { Dimensao } from './unidades';
import type { Qualidade, Valor } from './valor';

/**
 * Custo de receita e custo unitário (p.6, p.10, BUSINESS_RULES.md).
 * Qualquer componente desconhecido torna o custo DESCONHECIDO, com a lista do que falta.
 * Componente legitimamente nulo deve ser informado como conhecido = 0.
 */
export interface PrecoInsumo {
  insumoId: string;
  /** Preço pago pela embalagem de compra, em centavos. */
  precoCentavos: number;
  /** Conteúdo da embalagem de compra em milésimos da unidade-base. */
  conteudoMilesimos: bigint;
  dimensao: Dimensao;
  qualidade: Qualidade;
  /** Data e fornecedor do custo (p.10 "manter data e fornecedor"). */
  data: string;
  fornecedorId?: string;
}

export interface ItemReceita {
  insumoId: string;
  dimensao: Dimensao;
  quantidadeMilesimos: bigint;
}

export interface EntradaCustoReceita {
  itens: ItemReceita[];
  precos: ReadonlyMap<string, Valor<PrecoInsumo>>;
  /** Unidades vendáveis produzidas pela receita. */
  rendimentoUnidades: Valor<number>;
  /** Perda sobre ingredientes, em pontos-base. */
  perdaIngredientesPb: Valor<number>;
  /** Embalagem por unidade vendável (pote, tampa, colher), em centavos. */
  embalagemPorUnidadeCentavos: Valor<number>;
  /**
   * Embalagens descritas como itens da receita (quantidade por receita). Somam-se ao
   * componente de embalagem e NÃO sofrem o percentual de perda dos ingredientes.
   */
  itensEmbalagem?: ItemReceita[];
  /** Gás e energia por receita, em centavos. */
  energiaPorReceitaCentavos: Valor<number>;
  /** Mão de obra por receita. */
  maoDeObra: Valor<{ minutos: number; valorHoraCentavos: number }>;
  /** Outros custos por receita (taxas fixas, rateios aprovados), em centavos. */
  outrosPorReceitaCentavos?: Valor<number>;
  /**
   * Custo exato das sub-receitas usadas (preparos-base) por lote desta receita. Desconhecido
   * (sub-receita sem custo) torna o custo desconhecido; ausente = receita sem sub-receitas.
   * Entra no componente `outros` para fluir por todos os consumidores da ficha.
   */
  subReceitasPorReceita?: Valor<Fracao>;
}

export interface ComponentesCusto {
  ingredientes: Fracao;
  perdas: Fracao;
  embalagem: Fracao;
  energia: Fracao;
  maoDeObra: Fracao;
  outros: Fracao;
}

export type CustoReceita =
  | {
      status: 'conhecido';
      total: Fracao;
      unitario: Fracao;
      componentes: ComponentesCusto;
      /** Verdadeiro se algum valor usado for estimado (p.9; p.54). */
      contemEstimativa: boolean;
      totalCentavos: number;
      unitarioCentavos: number;
    }
  | { status: 'desconhecido'; faltantes: string[]; inconsistencias: string[] };

export function calcularCustoReceita(
  e: EntradaCustoReceita,
  politica: PoliticaArredondamento,
): CustoReceita {
  const faltantes: string[] = [];
  const inconsistencias: string[] = [];
  let contemEstimativa = false;
  const usar = <T>(v: Valor<T> | undefined, nome: string): T | undefined => {
    if (v === undefined) return undefined;
    if (!v.conhecido) {
      faltantes.push(nome);
      return undefined;
    }
    if (v.qualidade === 'estimado') contemEstimativa = true;
    return v.valor;
  };

  if (e.itens.length === 0) faltantes.push('itens da receita');
  const custoItem = (item: ItemReceita): Fracao | undefined => {
    const preco = usar(
      e.precos.get(item.insumoId) ?? { conhecido: false, motivo: '' },
      `custo do insumo ${item.insumoId}`,
    );
    if (!preco) return undefined;
    if (preco.dimensao !== item.dimensao) {
      inconsistencias.push(`unidade incompatível no insumo ${item.insumoId}`);
      return undefined;
    }
    if (preco.conteudoMilesimos <= 0n || item.quantidadeMilesimos <= 0n) {
      inconsistencias.push(`quantidade não positiva no insumo ${item.insumoId}`);
      return undefined;
    }
    return dividir(
      multiplicar(fracao(item.quantidadeMilesimos), fracao(preco.precoCentavos)),
      fracao(preco.conteudoMilesimos),
    );
  };
  const custosItens = e.itens.map(custoItem).filter((c): c is Fracao => c !== undefined);
  const custosEmbalagens = (e.itensEmbalagem ?? [])
    .map(custoItem)
    .filter((c): c is Fracao => c !== undefined);

  const rendimento = usar(e.rendimentoUnidades, 'rendimento');
  const perdaPb = usar(e.perdaIngredientesPb, 'percentual de perdas');
  const embalagem = usar(e.embalagemPorUnidadeCentavos, 'custo de embalagem');
  const energia = usar(e.energiaPorReceitaCentavos, 'gás e energia');
  const mao = usar(e.maoDeObra, 'tempo e valor da hora');
  const outros = usar(e.outrosPorReceitaCentavos, 'outros custos') ?? 0;
  const subReceitas = e.subReceitasPorReceita
    ? usar(e.subReceitasPorReceita, 'custo das sub-receitas')
    : ZERO;

  if (rendimento !== undefined && (!Number.isSafeInteger(rendimento) || rendimento <= 0))
    inconsistencias.push('rendimento deve ser inteiro positivo');
  if (perdaPb !== undefined && (perdaPb < 0 || perdaPb >= 10_000))
    inconsistencias.push('perda fora do intervalo');

  if (
    faltantes.length > 0 ||
    inconsistencias.length > 0 ||
    rendimento === undefined ||
    perdaPb === undefined ||
    embalagem === undefined ||
    energia === undefined ||
    mao === undefined ||
    subReceitas === undefined
  ) {
    return { status: 'desconhecido', faltantes, inconsistencias };
  }

  const ingredientes = somarTodas(custosItens);
  const componentes: ComponentesCusto = {
    ingredientes,
    perdas: multiplicar(ingredientes, fracao(perdaPb, 10_000)),
    embalagem: somar(
      multiplicar(fracao(embalagem), fracao(rendimento)),
      somarTodas(custosEmbalagens),
    ),
    energia: fracao(energia),
    maoDeObra: fracao(BigInt(mao.minutos) * BigInt(mao.valorHoraCentavos), 60n),
    outros: somar(fracao(outros), subReceitas),
  };
  const total = Object.values(componentes).reduce(somar, ZERO);
  const unitario = dividir(total, fracao(rendimento));
  return {
    status: 'conhecido',
    total,
    unitario,
    componentes,
    contemEstimativa,
    totalCentavos: arredondarNumero(total, politica.monetario),
    unitarioCentavos: arredondarNumero(unitario, politica.monetario),
  };
}
