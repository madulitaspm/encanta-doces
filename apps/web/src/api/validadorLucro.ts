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
}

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
      };
    }),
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
