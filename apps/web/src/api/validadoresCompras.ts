import { inteiro, lista, obj, texto, textoOuNulo } from './validadores';

export interface CompraResumo {
  id: string;
  fornecedorId: string;
  numero: string | null;
  dataCompra: string;
  totalCentavos: number;
}
export const validarCompras = (bruto: unknown): CompraResumo[] =>
  lista(obj(bruto).compras).map((c) => {
    const x = obj(c);
    return {
      id: texto(x.id),
      fornecedorId: texto(x.fornecedor_id),
      numero: textoOuNulo(x.numero_normalizado ?? null),
      dataCompra: texto(x.data_compra),
      totalCentavos: inteiro(x.total_centavos),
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
