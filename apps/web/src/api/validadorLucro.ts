import { inteiro, inteiroOuNulo, lista, obj, texto } from './validadores';

/** Q7 — validador da resposta de GET /api/precificacao/lucro (só campos usados pela tela). */
export interface MedidaLucro {
  disponibilidade: 'completo' | 'estimado' | 'indisponivel';
  valor: number | null;
  faltantes: string[];
}
export interface ProdutoLucro {
  id: string;
  nome: string;
  precoCentavos: number | null;
  custoProducao: MedidaLucro;
  custoReposicaoCentavos: number | null;
  margemContribuicao: MedidaLucro;
  margemContribuicaoPb: MedidaLucro;
  lucroEstimado: MedidaLucro;
  margemLucroPb: MedidaLucro;
  markupPb: MedidaLucro;
  pendencias: string[];
  /** Equilíbrio hipotético ("se só este produto fosse vendido"); indisponível explica o motivo. */
  equilibrio:
    | { disponivel: true; unidades: number; faturamentoCentavos: number }
    | { disponivel: false; motivo: string };
}
export interface LinhaRanking {
  produtoId: string;
  nome: string;
  quantidade: number;
  receitaCentavos: number | null;
  custoCentavos: number | null;
  lucroBrutoCentavos: number | null;
  margemBrutaPb: number | null;
  margemContribuicaoCentavos: number | null;
  margemContribuicaoFaltantes: string[];
  variacaoCustoPb: number | null;
  semInformacao: string | null;
}
export interface SituacaoParametro {
  id: string;
  rotulo: string;
  configurado: boolean;
}
export interface AlertaCusto {
  insumoId: string;
  nome: string;
  variacaoPb: number;
}
export interface Lucro {
  limiteAlertaPb: number;
  parametrosNumero: number | null;
  produtos: ProdutoLucro[];
  alertas: AlertaCusto[];
  parametros: SituacaoParametro[];
  ranking: LinhaRanking[];
  periodo: { inicio: string | null; fim: string | null };
}

const textoOuNuloSeguro = (x: unknown): string | null => (typeof x === 'string' ? x : null);
const textos = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : [];

function medida(bruto: unknown, campo: 'centavos' | 'pb'): MedidaLucro {
  if (bruto === null || bruto === undefined)
    return { disponibilidade: 'indisponivel', valor: null, faltantes: [] };
  const o = obj(bruto);
  const d = texto(o.disponibilidade);
  if (d !== 'completo' && d !== 'estimado' && d !== 'indisponivel')
    throw new Error('forma inesperada');
  const v = o[campo] === null || o[campo] === undefined ? null : inteiro(o[campo]);
  // Desconhecido nunca vira número: se o servidor disse "indisponível", o valor é descartado.
  return {
    disponibilidade: d,
    valor: d === 'indisponivel' ? null : v,
    faltantes: textos(o.faltantes),
  };
}

export function validarLucro(bruto: unknown): Lucro {
  const o = obj(bruto);
  return {
    limiteAlertaPb: inteiro(o.limite_alerta_pb),
    parametrosNumero: inteiroOuNulo(o.parametros_numero ?? null),
    produtos: lista(o.produtos).map((p) => {
      const x = obj(p);
      return {
        id: texto(x.produto_id),
        nome: texto(x.nome),
        precoCentavos: inteiroOuNulo(x.preco_venda_centavos ?? null),
        custoProducao: medida(x.custo_producao_medio, 'centavos'),
        custoReposicaoCentavos: inteiroOuNulo(x.custo_producao_reposicao_centavos ?? null),
        margemContribuicao: medida(x.margem_contribuicao, 'centavos'),
        margemContribuicaoPb: medida(x.margem_contribuicao_pb, 'pb'),
        lucroEstimado: medida(x.lucro_estimado, 'centavos'),
        margemLucroPb: medida(x.margem_lucro_estimada_pb, 'pb'),
        markupPb: medida(x.markup_pb, 'pb'),
        pendencias: textos(x.pendencias),
        equilibrio: (() => {
          const e = x.ponto_equilibrio === undefined ? null : obj(x.ponto_equilibrio);
          if (e && e.disponivel === true)
            return {
              disponivel: true as const,
              unidades: inteiro(e.unidades),
              faturamentoCentavos: inteiro(e.faturamento_centavos),
            };
          return {
            disponivel: false as const,
            motivo: e && typeof e.motivo === 'string' ? e.motivo : 'não calculado',
          };
        })(),
      };
    }),
    parametros: Array.isArray(o.parametros_situacao)
      ? o.parametros_situacao.map((p) => {
          const x = obj(p);
          return { id: texto(x.id), rotulo: texto(x.rotulo), configurado: x.configurado === true };
        })
      : [],
    periodo: (() => {
      const r = o.ranking_rentabilidade ? obj(o.ranking_rentabilidade) : null;
      const p = r && r.periodo ? obj(r.periodo) : null;
      return {
        inicio: p ? textoOuNuloSeguro(p.inicio) : null,
        fim: p ? textoOuNuloSeguro(p.fim) : null,
      };
    })(),
    ranking: (() => {
      const r = o.ranking_rentabilidade ? obj(o.ranking_rentabilidade) : null;
      if (!r) return [];
      const base = (x: Record<string, unknown>) => ({
        produtoId: texto(x.produto_id),
        nome: texto(x.nome),
        quantidade: inteiro(x.quantidade_vendida ?? 0),
      });
      return [
        ...lista(r.ranking).map((l) => {
          const x = obj(l);
          return {
            ...base(x),
            receitaCentavos: inteiroOuNulo(x.receita_centavos ?? null),
            custoCentavos: inteiroOuNulo(x.custo_centavos ?? null),
            lucroBrutoCentavos: inteiroOuNulo(x.lucro_bruto_centavos ?? null),
            margemBrutaPb: inteiroOuNulo(x.margem_bruta_pb ?? null),
            margemContribuicaoCentavos: inteiroOuNulo(x.margem_contribuicao_centavos ?? null),
            margemContribuicaoFaltantes: textos(x.margem_contribuicao_faltantes),
            variacaoCustoPb: inteiroOuNulo(x.variacao_custo_atual_sobre_historico_pb ?? null),
            semInformacao: null,
          };
        }),
        ...lista(r.sem_informacao).map((l) => {
          const x = obj(l);
          return {
            ...base(x),
            receitaCentavos: null,
            custoCentavos: null,
            lucroBrutoCentavos: null,
            margemBrutaPb: null,
            margemContribuicaoCentavos: null,
            margemContribuicaoFaltantes: [],
            variacaoCustoPb: null,
            semInformacao: texto(x.motivo),
          };
        }),
      ];
    })(),
    alertas: lista(o.alertas_aumento_de_custo).map((a) => {
      const x = obj(a);
      return {
        insumoId: texto(x.insumo_id),
        nome: texto(x.nome),
        variacaoPb: inteiro(x.variacao_pb),
      };
    }),
  };
}

export interface ResultadoMix {
  disponivel: boolean;
  motivos: string[];
  unidadesTotais: number | null;
  faturamentoCentavos: number | null;
  despesasFixasCentavos: number | null;
  porProduto: {
    produtoId: string;
    nome: string;
    peso: number;
    unidades: number;
    faturamentoCentavos: number;
  }[];
}
export function validarMix(bruto: unknown): ResultadoMix {
  const o = obj(bruto);
  if (o.disponivel !== true)
    return {
      disponivel: false,
      motivos: textos(o.motivos),
      unidadesTotais: null,
      faturamentoCentavos: null,
      despesasFixasCentavos: null,
      porProduto: [],
    };
  return {
    disponivel: true,
    motivos: [],
    unidadesTotais: inteiro(o.unidades_totais),
    faturamentoCentavos: inteiro(o.faturamento_centavos),
    despesasFixasCentavos: inteiroOuNulo(o.despesas_fixas_centavos ?? null),
    porProduto: lista(o.por_produto).map((p) => {
      const x = obj(p);
      return {
        produtoId: texto(x.produto_id),
        nome: texto(x.nome),
        peso: inteiro(x.peso),
        unidades: inteiro(x.unidades),
        faturamentoCentavos: inteiro(x.faturamento_centavos),
      };
    }),
  };
}
