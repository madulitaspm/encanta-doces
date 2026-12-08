import { inteiro, lista, obj, texto, textoOuNulo } from './validadores';

const totalOuNulo = (v: unknown): number | null =>
  v === null || v === undefined ? null : inteiro(v);

export interface CompraResumo {
  id: string;
  fornecedorId: string;
  numero: string | null;
  dataCompra: string;
  /** `null`: total não informado na compra (nunca vira zero). */
  totalCentavos: number | null;
}
export const validarCompras = (bruto: unknown): CompraResumo[] =>
  lista(obj(bruto).compras).map((c) => {
    const x = obj(c);
    return {
      id: texto(x.id),
      fornecedorId: texto(x.fornecedor_id),
      numero: textoOuNulo(x.numero_normalizado ?? null),
      dataCompra: texto(x.data_compra),
      totalCentavos: totalOuNulo(x.total_centavos),
    };
  });

export interface FornecedorFicha {
  id: string;
  nome: string;
  contato: string | null;
  condicoes: string | null;
}
/** Contato e condições são do FORNECEDOR (não de cliente), mas só aparecem a perfis com texto livre. */
export const validarFornecedoresFicha = (bruto: unknown): FornecedorFicha[] =>
  lista(obj(bruto).fornecedores).map((f) => {
    const x = obj(f);
    return {
      id: texto(x.id),
      nome: texto(x.nome),
      contato: textoOuNulo(x.contato_oficial ?? null),
      condicoes: textoOuNulo(x.condicoes ?? null),
    };
  });

export interface OcorrenciaPendente {
  id: string;
  pedidoId: string;
  dataEfetiva: string;
  motivo: string | null;
}
/** Ocorrências de entrega pendentes. O motivo é texto livre: só para quem pode ver texto livre. */
export const criarValidadorOcorrencias =
  (livre: boolean) =>
  (bruto: unknown): OcorrenciaPendente[] =>
    lista(obj(bruto).ocorrencias).map((o) => {
      const x = obj(o);
      return {
        id: texto(x.id),
        pedidoId: texto(x.pedido_id),
        dataEfetiva: texto(x.data_efetiva),
        motivo: livre ? textoOuNulo(x.motivo ?? null) : null,
      };
    });

export interface ProdutoCardapio {
  id: string;
  nome: string;
}
/** Cardápio para divulgação: só identificador e nome (o preço de venda não entra nesta tela). */
export const validarCardapio = (bruto: unknown): ProdutoCardapio[] =>
  lista(obj(bruto).produtos).map((p) => {
    const x = obj(p);
    return { id: texto(x.id), nome: texto(x.nome) };
  });

export interface ItemDeCompra {
  id: string;
  insumoId: string;
  ordem: number;
  quantidadeMilesimos: number;
  precoTotalCentavos: number;
  loteFornecedor: string | null;
  loteId: string | null;
}
export interface CompraDetalhe {
  id: string;
  fornecedorId: string;
  numero: string | null;
  serie: string | null;
  dataCompra: string;
  totalCentavos: number | null;
  itens: ItemDeCompra[];
}
export const validarCompraDetalhe = (bruto: unknown): CompraDetalhe => {
  const o = obj(bruto);
  const c = obj(o.compra);
  return {
    id: texto(c.id),
    fornecedorId: texto(c.fornecedor_id),
    numero: textoOuNulo(c.numero_normalizado ?? null),
    serie: textoOuNulo(c.serie_normalizada ?? null),
    dataCompra: texto(c.data_compra),
    totalCentavos: totalOuNulo(c.total_centavos),
    itens: lista(o.itens).map((i) => {
      const x = obj(i);
      return {
        id: texto(x.id),
        insumoId: texto(x.insumo_id),
        ordem: inteiro(x.ordem),
        quantidadeMilesimos: inteiro(x.quantidade_milesimos),
        precoTotalCentavos: inteiro(x.preco_total_centavos),
        loteFornecedor: textoOuNulo(x.lote_fornecedor ?? null),
        loteId: textoOuNulo(x.lote_id ?? null),
      };
    }),
  };
};
