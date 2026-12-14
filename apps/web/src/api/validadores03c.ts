import type { Perfil } from '../sessao/permissoes';
import { veDadosDeCliente, vePrecoDeVenda, veTextoLivre } from '../seguranca';
import type { Pagina } from './useMaisPaginas';
import { inteiro, lista, metadadosDePagina, obj, texto, textoOuNulo } from './validadores';

/**
 * Validadores das telas da Fase 03C (Pedidos, Financeiro, Receitas, Produção e Estoque).
 * Cada um devolve um objeto NOVO só com os campos que a interface usa. Campos protegidos (cliente,
 * contato, observações, preço de venda, textos livres) só entram para os perfis autorizados — para os
 * demais NUNCA são copiados. Isto é REDUÇÃO DE EXPOSIÇÃO no navegador, não proteção (ver
 * `seguranca.ts`); o servidor ainda envia esses campos.
 */
const ausente = (x: unknown): boolean => x === null || x === undefined;
const inteiroOpc = (x: unknown): number | null => (ausente(x) ? null : inteiro(x));
const bool = (x: unknown): boolean => x === 1 || x === true;
const textos = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : [];

// ============================ Pedidos ============================
export interface PedidoResumo {
  id: string;
  origem: string;
  estado: string;
  modalidade: string;
  dataPedido: string;
  dataEntregaPrevista: string;
  canal: string | null;
  /** Só para perfis com dados de cliente (D3/N1/N5). */
  clienteNome: string | null;
  clienteContato: string | null;
  observacoes: string | null;
}

function resumoPedido(perfil: Perfil, bruto: unknown): PedidoResumo {
  const o = obj(bruto);
  const cliente = veDadosDeCliente(perfil);
  return {
    id: texto(o.id),
    origem: texto(o.origem),
    estado: texto(o.estado),
    modalidade: texto(o.modalidade),
    dataPedido: texto(o.data_pedido),
    dataEntregaPrevista: texto(o.data_entrega_prevista),
    canal: textoOuNulo(o.canal),
    clienteNome: cliente ? textoOuNulo(o.cliente_nome) : null,
    clienteContato: cliente ? textoOuNulo(o.cliente_contato) : null,
    observacoes: cliente ? textoOuNulo(o.observacoes) : null,
  };
}

export const criarValidadorPaginaPedidos =
  (perfil: Perfil) =>
  (bruto: unknown): Pagina<PedidoResumo> => ({
    itens: lista(obj(bruto).pedidos).map((p) => resumoPedido(perfil, p)),
    ...metadadosDePagina(obj(bruto)),
  });

export const criarValidadorPedidos =
  (perfil: Perfil) =>
  (bruto: unknown): PedidoResumo[] =>
    lista(obj(bruto).pedidos).map((p) => resumoPedido(perfil, p));

export interface ItemPedido {
  id: string;
  ordem: number;
  produtoId: string;
  produtoNome: string;
  quantidade: number;
  entregue: number;
  cancelado: number;
  devolvido: number;
  /** Só existem para quem tem `pedidos:valores`; `null` quando o servidor não os enviou. */
  precoUnitarioCentavos: number | null;
  totalCentavos: number | null;
}
export interface EntregaPedido {
  id: string;
  dataEfetiva: string;
  evidencia: string | null; // texto livre (N6)
}
export interface ItemEntregue {
  id: string;
  entregaId: string;
  pedidoItemId: string;
  loteId: string | null;
  quantidade: number;
  valorCentavos: number | null;
}
export interface Devolucao {
  id: string;
  entregaItemId: string;
  quantidade: number;
  tipo: string;
  destinoFisico: string;
  dataEfetiva: string;
  motivo: string | null; // texto livre (N6)
  evidencia: string | null; // texto livre (N6)
}
export interface OcorrenciaEntrega {
  id: string;
  dataEfetiva: string;
  estado: string;
  valorRelatadoCentavos: number | null;
  motivo: string | null; // texto livre (N6)
  evidencia: string | null; // texto livre (N6)
}
export interface CompromissoDoPedido {
  id: string;
  tipo: string;
  responsavel: string;
  prazo: string | null;
  estado: string;
  descricao: string | null; // texto livre (N6)
}
export interface ReservaPedido {
  id: string;
  loteId: string;
  pedidoItemId: string;
  quantidadeMilesimos: number;
  restanteMilesimos: number;
  estado: string;
}
export interface PedidoDetalhe {
  pedido: PedidoResumo;
  situacaoEntrega: string;
  situacaoPagamento: string | null;
  excedenteCentavos: number | null;
  faturamentoLiquidoCentavos: number | null;
  itens: ItemPedido[];
  reservas: ReservaPedido[];
  entregas: EntregaPedido[];
  itensEntregues: ItemEntregue[];
  devolucoes: Devolucao[];
  ocorrencias: OcorrenciaEntrega[];
  compromissos: CompromissoDoPedido[];
}

export const criarValidadorPedido =
  (perfil: Perfil) =>
  (bruto: unknown): PedidoDetalhe => {
    const o = obj(bruto);
    const livre = veTextoLivre(perfil);
    return {
      pedido: resumoPedido(perfil, o.pedido),
      situacaoEntrega: texto(o.situacao_entrega),
      situacaoPagamento: textoOuNulo(o.situacao_pagamento),
      excedenteCentavos: inteiroOpc(o.excedente_centavos),
      faturamentoLiquidoCentavos: inteiroOpc(o.faturamento_liquido_centavos),
      itens: lista(o.itens).map((i) => {
        const x = obj(i);
        return {
          id: texto(x.id),
          ordem: inteiro(x.ordem),
          produtoId: texto(x.produto_id),
          produtoNome: texto(x.produto_nome),
          quantidade: inteiro(x.quantidade),
          entregue: inteiro(x.entregue),
          cancelado: inteiro(x.cancelado),
          devolvido: inteiro(x.devolvido),
          precoUnitarioCentavos: inteiroOpc(x.preco_unitario_centavos),
          totalCentavos: inteiroOpc(x.total_centavos),
        };
      }),
      reservas: lista(o.reservas).map((r) => {
        const x = obj(r);
        return {
          id: texto(x.id),
          loteId: texto(x.lote_id),
          pedidoItemId: texto(x.pedido_item_id),
          quantidadeMilesimos: inteiro(x.quantidade_milesimos),
          restanteMilesimos: inteiro(x.restante_milesimos),
          estado: texto(x.estado),
        };
      }),
      entregas: lista(o.entregas).map((e) => {
        const x = obj(e);
        return {
          id: texto(x.id),
          dataEfetiva: texto(x.data_efetiva),
          evidencia: livre ? textoOuNulo(x.evidencia) : null,
        };
      }),
      itensEntregues: lista(o.entrega_itens).map((e) => {
        const x = obj(e);
        return {
          id: texto(x.id),
          entregaId: texto(x.entrega_id),
          pedidoItemId: texto(x.pedido_item_id),
          loteId: textoOuNulo(x.lote_id),
          quantidade: inteiro(x.quantidade),
          valorCentavos: inteiroOpc(x.valor_centavos),
        };
      }),
      devolucoes: lista(o.devolucoes).map((d) => {
        const x = obj(d);
        return {
          id: texto(x.id),
          entregaItemId: texto(x.entrega_item_id),
          quantidade: inteiro(x.quantidade),
          tipo: texto(x.tipo),
          destinoFisico: texto(x.destino_fisico),
          dataEfetiva: texto(x.data_efetiva),
          motivo: livre ? textoOuNulo(x.motivo) : null,
          evidencia: livre ? textoOuNulo(x.evidencia) : null,
        };
      }),
      ocorrencias: lista(o.ocorrencias).map((c) => {
        const x = obj(c);
        return {
          id: texto(x.id),
          dataEfetiva: texto(x.data_efetiva),
          estado: texto(x.estado),
          valorRelatadoCentavos: inteiroOpc(x.valor_relatado_centavos),
          motivo: livre ? textoOuNulo(x.motivo) : null,
          evidencia: livre ? textoOuNulo(x.evidencia) : null,
        };
      }),
      compromissos: lista(o.compromissos).map((c) => {
        const x = obj(c);
        return {
          id: texto(x.id),
          tipo: texto(x.tipo),
          responsavel: texto(x.responsavel),
          prazo: textoOuNulo(x.prazo),
          estado: texto(x.estado),
          descricao: livre ? textoOuNulo(x.descricao) : null,
        };
      }),
    };
  };

// ============================ Financeiro ============================
export interface SaldoConta {
  conhecido: boolean;
  /** Só quando `conhecido`; saldo desconhecido NUNCA vira zero. */
  saldoCentavos: number | null;
  fronteira: string | null;
  movimentosSomados: number | null;
  anterioresIgnorados: number | null;
}
const saldo = (bruto: unknown): SaldoConta => {
  const s = obj(bruto);
  const conhecido = s.conhecido === true;
  return {
    conhecido,
    saldoCentavos: conhecido ? inteiroOpc(s.saldoCentavos) : null,
    fronteira: textoOuNulo(s.fronteira),
    movimentosSomados: inteiroOpc(s.movimentosSomados),
    anterioresIgnorados: inteiroOpc(s.anterioresIgnorados),
  };
};

export interface Conta {
  id: string;
  nome: string;
  tipo: string;
  natureza: string;
  ativa: boolean;
  dataAbertura: string | null;
  saldo: SaldoConta;
}
export const validarContas = (bruto: unknown): Conta[] =>
  lista(obj(bruto).contas).map((c) => {
    const x = obj(c);
    return {
      id: texto(x.id),
      nome: texto(x.nome),
      tipo: texto(x.tipo),
      natureza: texto(x.natureza),
      ativa: bool(x.ativa),
      dataAbertura: textoOuNulo(x.data_abertura),
      saldo: saldo(x.saldo),
    };
  });

export interface MovimentoConta {
  id: string;
  tipo: string;
  dataCaixa: string;
  valorCentavos: number;
  deltaCentavos: number;
  estornoDe: string | null;
  incluidoNoSaldoInicial: boolean;
}
export interface SaldoInicial {
  id: string;
  numero: number;
  dataReferencia: string;
  valorCentavos: number;
  vigente: boolean;
  evidencia: string;
}
export interface ContaDetalhe {
  conta: Conta;
  saldo: SaldoConta;
  saldoInicial: SaldoInicial | null;
  saldosIniciais: SaldoInicial[];
  movimentos: MovimentoConta[];
}
const saldoInicial = (bruto: unknown): SaldoInicial => {
  const x = obj(bruto);
  return {
    id: texto(x.id),
    numero: inteiro(x.numero),
    dataReferencia: texto(x.data_referencia),
    valorCentavos: inteiro(x.valor_centavos),
    vigente: bool(x.vigente),
    evidencia: texto(x.evidencia),
  };
};
export function validarContaDetalhe(bruto: unknown): ContaDetalhe {
  const o = obj(bruto);
  return {
    conta: { ...validarContas({ contas: [{ ...obj(o.conta), saldo: o.saldo }] })[0]! },
    saldo: saldo(o.saldo),
    saldoInicial: ausente(o.saldo_inicial) ? null : saldoInicial(o.saldo_inicial),
    saldosIniciais: lista(o.saldos_iniciais).map(saldoInicial),
    movimentos: lista(o.movimentos).map((m) => {
      const x = obj(m);
      return {
        id: texto(x.id),
        tipo: texto(x.tipo),
        dataCaixa: texto(x.data_caixa),
        valorCentavos: inteiro(x.valor_centavos),
        deltaCentavos: inteiro(x.delta_centavos),
        estornoDe: textoOuNulo(x.estorno_de),
        incluidoNoSaldoInicial: x.incluido_no_saldo_inicial === true,
      };
    }),
  };
}

export interface Titulo {
  id: string;
  natureza: string;
  origemTipo: string;
  origemId: string;
  competencia: string;
  descricao: string;
  categoria: string | null;
  contraparte: string | null;
  valorOriginalCentavos: number;
  estado: string;
  devidoCentavos: number | null;
  alocadoCentavos: number | null;
}
const titulo = (bruto: unknown): Titulo => {
  const x = obj(bruto);
  return {
    id: texto(x.id),
    natureza: texto(x.natureza),
    origemTipo: texto(x.origem_tipo),
    origemId: texto(x.origem_id),
    competencia: texto(x.competencia),
    descricao: texto(x.descricao),
    categoria: textoOuNulo(x.categoria),
    contraparte: textoOuNulo(x.contraparte),
    valorOriginalCentavos: inteiro(x.valor_original_centavos),
    estado: texto(x.estado),
    devidoCentavos: inteiroOpc(x.devido_centavos),
    alocadoCentavos: inteiroOpc(x.alocado_centavos),
  };
};
export const validarTitulos = (bruto: unknown): Titulo[] => lista(obj(bruto).titulos).map(titulo);

export interface Parcela {
  id: string;
  numero: number;
  vencimento: string;
  valorCentavos: number;
  liquidoCentavos: number | null;
  alocadoCentavos: number | null;
}
export interface Alocacao {
  id: string;
  movimentoId: string;
  parcelaId: string;
  valorCentavos: number;
  estornoDe: string | null;
  dataEfetiva: string | null;
}
export interface TituloDetalhe {
  titulo: Titulo;
  parcelas: Parcela[];
  ajustes: number;
  alocacoes: Alocacao[];
}
export function validarTituloDetalhe(bruto: unknown): TituloDetalhe {
  const o = obj(bruto);
  return {
    titulo: titulo(o.titulo),
    parcelas: lista(o.parcelas).map((p) => {
      const x = obj(p);
      return {
        id: texto(x.id),
        numero: inteiro(x.numero),
        vencimento: texto(x.vencimento),
        valorCentavos: inteiro(x.valor_centavos),
        liquidoCentavos: inteiroOpc(x.liquido_centavos),
        alocadoCentavos: inteiroOpc(x.alocado_centavos),
      };
    }),
    ajustes: lista(o.ajustes).length,
    alocacoes: lista(o.alocacoes).map((a) => {
      const x = obj(a);
      return {
        id: texto(x.id),
        movimentoId: texto(x.movimento_id),
        parcelaId: texto(x.parcela_id),
        valorCentavos: inteiro(x.valor_centavos),
        estornoDe: textoOuNulo(x.estorno_de),
        dataEfetiva: textoOuNulo(x.data_efetiva),
      };
    }),
  };
}

export interface MovimentoFinanceiro {
  id: string;
  contaId: string;
  tipo: string;
  dataCaixa: string;
  valorCentavos: number;
  deltaCentavos: number;
  meio: string | null;
  contraparte: string | null;
  descricao: string | null;
  estornoDe: string | null;
}
export const validarMovimentosFinanceiros = (bruto: unknown): MovimentoFinanceiro[] =>
  lista(obj(bruto).movimentos).map((m) => {
    const x = obj(m);
    return {
      id: texto(x.id),
      contaId: texto(x.conta_id),
      tipo: texto(x.tipo),
      dataCaixa: texto(x.data_caixa),
      valorCentavos: inteiro(x.valor_centavos),
      deltaCentavos: inteiro(x.delta_centavos),
      meio: textoOuNulo(x.meio),
      contraparte: textoOuNulo(x.contraparte),
      descricao: textoOuNulo(x.descricao),
      estornoDe: textoOuNulo(x.estorno_de),
    };
  });

// ============================ Receitas ============================
export interface ReceitaResumo {
  id: string;
  nome: string;
  produtoId: string;
  versao: number;
  versaoVigenteId: string | null;
}
export const validarReceitas = (bruto: unknown): ReceitaResumo[] =>
  lista(obj(bruto).receitas).map((r) => {
    const x = obj(r);
    return {
      id: texto(x.id),
      nome: texto(x.nome),
      produtoId: texto(x.produto_id),
      versao: inteiro(x.versao),
      versaoVigenteId: textoOuNulo(x.versao_vigente_id),
    };
  });

export interface ItemReceita {
  insumoId: string;
  ordem: number;
  insumoNome: string;
  insumoTipo: string;
  dimensao: string;
  quantidadeMilesimos: number;
}
export interface FichaTecnica {
  id: string;
  status: string;
  /** `null` quando a ficha está incompleta: custo desconhecido NUNCA vira zero. */
  totalCentavos: number | null;
  unitarioCentavos: number | null;
  faltantes: string[];
  premissas: string[];
  contemEstimativa: boolean;
}
export interface VersaoReceita {
  id: string;
  numero: number;
  status: string;
  preparo: string | null;
  rendimentoUnidades: number | null;
  tempoMinutos: number | null;
  perdaPb: number | null;
  energiaCentavos: number | null;
  qualidades: {
    preparo: string;
    rendimento: string;
    tempo: string;
    perda: string;
    energia: string;
  };
  itens: ItemReceita[];
  fichas: FichaTecnica[];
}
export interface ReceitaDetalhe {
  receita: ReceitaResumo;
  /** Só para quem vê preço de venda (D5/N2); `null` para os demais. */
  precoVigenteCentavos: number | null;
  versoes: VersaoReceita[];
}
const qual = (x: unknown): string => (typeof x === 'string' ? x : '');
export const criarValidadorReceita =
  (perfil: Perfil) =>
  (bruto: unknown): ReceitaDetalhe => {
    const o = obj(bruto);
    return {
      receita: validarReceitas({ receitas: [o.receita] })[0]!,
      precoVigenteCentavos: vePrecoDeVenda(perfil) ? inteiroOpc(o.preco_vigente_centavos) : null,
      versoes: lista(o.versoes).map((v) => {
        const x = obj(v);
        return {
          id: texto(x.id),
          numero: inteiro(x.numero),
          status: texto(x.status),
          preparo: textoOuNulo(x.preparo),
          rendimentoUnidades: inteiroOpc(x.rendimento_unidades),
          tempoMinutos: inteiroOpc(x.tempo_minutos),
          perdaPb: inteiroOpc(x.perda_pb),
          energiaCentavos: inteiroOpc(x.energia_centavos),
          qualidades: {
            preparo: qual(x.preparo_qualidade),
            rendimento: qual(x.rendimento_qualidade),
            tempo: qual(x.tempo_qualidade),
            perda: qual(x.perda_qualidade),
            energia: qual(x.energia_qualidade),
          },
          itens: lista(x.itens).map((i) => {
            const y = obj(i);
            return {
              insumoId: texto(y.insumo_id),
              ordem: inteiro(y.ordem),
              insumoNome: texto(y.insumo_nome),
              insumoTipo: texto(y.insumo_tipo),
              dimensao: texto(y.dimensao),
              quantidadeMilesimos: inteiro(y.quantidade_milesimos),
            };
          }),
          fichas: lista(x.fichas).map((f) => {
            const y = obj(f);
            return {
              id: texto(y.id),
              status: texto(y.status),
              totalCentavos: inteiroOpc(y.total_centavos),
              unitarioCentavos: inteiroOpc(y.unitario_centavos),
              faltantes: textos(y.faltantes),
              premissas: textos(y.premissas),
              contemEstimativa: bool(y.contem_estimativa),
            };
          }),
        };
      }),
    };
  };

export interface Insumo {
  id: string;
  nome: string;
  tipo: string;
  dimensao: string;
}
export const validarInsumos = (bruto: unknown): Insumo[] =>
  lista(obj(bruto).insumos).map((i) => {
    const x = obj(i);
    return {
      id: texto(x.id),
      nome: texto(x.nome),
      tipo: texto(x.tipo),
      dimensao: texto(x.dimensao),
    };
  });

// ============================ Produção ============================
export interface Producao {
  id: string;
  receitaVersaoId: string;
  produtoId: string;
  estado: string;
  unidadesPlanejadas: number | null;
  dataPlanejada: string | null;
  unidadesProduzidas: number | null;
  perdasUnidades: number | null;
  evidencia: string | null;
  loteProdutoId: string | null;
  realizadaEm: number | null;
}
const producao = (bruto: unknown): Producao => {
  const x = obj(bruto);
  return {
    id: texto(x.id),
    receitaVersaoId: texto(x.receita_versao_id),
    produtoId: texto(x.produto_id),
    estado: texto(x.estado),
    unidadesPlanejadas: inteiroOpc(x.unidades_planejadas),
    dataPlanejada: textoOuNulo(x.data_planejada),
    unidadesProduzidas: inteiroOpc(x.unidades_produzidas),
    perdasUnidades: inteiroOpc(x.perdas_unidades),
    evidencia: textoOuNulo(x.evidencia),
    loteProdutoId: textoOuNulo(x.lote_produto_id),
    realizadaEm: inteiroOpc(x.realizada_em),
  };
};
export const validarProducoes = (bruto: unknown): Producao[] =>
  lista(obj(bruto).producoes).map(producao);

export interface ConsumoProducao {
  id: string;
  insumoId: string;
  loteId: string;
  quantidadeMilesimos: number;
}
export interface ProducaoDetalhe {
  producao: Producao;
  consumos: ConsumoProducao[];
  reservas: number;
}
export function validarProducaoDetalhe(bruto: unknown): ProducaoDetalhe {
  const o = obj(bruto);
  return {
    producao: producao(o.producao),
    consumos: lista(o.consumos).map((c) => {
      const x = obj(c);
      return {
        id: texto(x.id),
        insumoId: texto(x.insumo_id),
        loteId: texto(x.lote_id),
        quantidadeMilesimos: inteiro(x.quantidade_milesimos),
      };
    }),
    reservas: lista(o.reservas).length,
  };
}

// ============================ Estoque ============================
export interface SaldoEstoque {
  itemTipo: string;
  itemId: string;
  fisicoMilesimos: number;
  reservadoMilesimos: number;
  liberadoMilesimos: number;
  bloqueadoMilesimos: number;
  /** Confirmado no checklist de produções ainda sem consumo aprovado (derivado; não é baixa nem reserva de lote). */
  comprometidoMilesimos: number;
  /** Liberado menos o comprometido: o que ainda pode ser usado em novas produções. */
  disponivelMilesimos: number;
}
export interface Saldos {
  hoje: string;
  itens: SaldoEstoque[];
}
export function validarSaldos(bruto: unknown): Saldos {
  const o = obj(bruto);
  return {
    hoje: texto(o.hoje),
    itens: lista(o.itens).map((i) => {
      const x = obj(i);
      return {
        itemTipo: texto(x.item_tipo),
        itemId: texto(x.item_id),
        fisicoMilesimos: inteiro(x.fisico_milesimos),
        reservadoMilesimos: inteiro(x.reservado_milesimos),
        liberadoMilesimos: inteiro(x.liberado_milesimos),
        bloqueadoMilesimos: inteiro(x.bloqueado_milesimos),
        comprometidoMilesimos:
          x.comprometido_milesimos === undefined ? 0 : inteiro(x.comprometido_milesimos),
        disponivelMilesimos:
          x.disponivel_milesimos === undefined
            ? inteiro(x.liberado_milesimos)
            : inteiro(x.disponivel_milesimos),
      };
    }),
  };
}

export interface Lote {
  id: string;
  itemTipo: string;
  insumoId: string | null;
  produtoId: string | null;
  origemTipo: string;
  fabricadoEm: string | null;
  validade: string | null;
  validadeStatus: string;
  conservacaoStatus: string;
  estado: string;
  saldoMilesimos: number;
  reservadoMilesimos: number;
  alergenicos: {
    declarados: string[];
    incertos: string[];
    contaminacaoCruzada: string;
    ausenciaComprovada: boolean;
  };
}
const alergenicos = (bruto: unknown) => {
  const a =
    typeof bruto === 'object' && bruto !== null && !Array.isArray(bruto)
      ? (bruto as Record<string, unknown>)
      : {};
  return {
    declarados: textos(a.declarados),
    incertos: textos(a.incertos),
    contaminacaoCruzada:
      typeof a.contaminacaoCruzada === 'string' ? a.contaminacaoCruzada : 'nao_avaliada',
    ausenciaComprovada: a.ausenciaComprovada === true,
  };
};

const lote = (bruto: unknown): Lote => {
  const x = obj(bruto);
  return {
    id: texto(x.id),
    itemTipo: texto(x.item_tipo),
    insumoId: textoOuNulo(x.insumo_id),
    produtoId: textoOuNulo(x.produto_id),
    origemTipo: texto(x.origem_tipo),
    fabricadoEm: textoOuNulo(x.fabricado_em),
    validade: textoOuNulo(x.validade),
    validadeStatus: texto(x.validade_status),
    conservacaoStatus: texto(x.conservacao_status),
    estado: texto(x.estado),
    saldoMilesimos: inteiro(x.saldo_milesimos),
    reservadoMilesimos: inteiro(x.reservado_milesimos),
    alergenicos: alergenicos(x.alergenicos),
  };
};
export interface Lotes {
  hoje: string;
  lotes: Lote[];
}
export function validarLotes(bruto: unknown): Lotes {
  const o = obj(bruto);
  return { hoje: texto(o.hoje), lotes: lista(o.lotes).map(lote) };
}

export interface MovimentoEstoque {
  id: string;
  loteId: string;
  tipo: string;
  quantidadeMilesimos: number;
  deltaFisico: number;
  deltaReservado: number;
  referenciaTipo: string | null;
  referenciaId: string | null;
  motivo: string | null;
  estornoDe: string | null;
  criadoEm: number;
}
const movimentoEstoque = (bruto: unknown): MovimentoEstoque => {
  const x = obj(bruto);
  return {
    id: texto(x.id),
    loteId: texto(x.lote_id),
    tipo: texto(x.tipo),
    quantidadeMilesimos: inteiro(x.quantidade_milesimos),
    deltaFisico: inteiro(x.delta_fisico),
    deltaReservado: inteiro(x.delta_reservado),
    referenciaTipo: textoOuNulo(x.referencia_tipo),
    referenciaId: textoOuNulo(x.referencia_id),
    motivo: textoOuNulo(x.motivo),
    estornoDe: textoOuNulo(x.estorno_de),
    criadoEm: inteiro(x.criado_em),
  };
};
export const validarMovimentosEstoque = (bruto: unknown): MovimentoEstoque[] =>
  lista(obj(bruto).movimentos).map(movimentoEstoque);

export interface LoteDetalhe {
  lote: Lote;
  movimentos: MovimentoEstoque[];
  consumosDeOrigem: ConsumoProducao[];
  confirmacoes: number;
  consumidoEm: number;
}
export function validarLoteDetalhe(bruto: unknown): LoteDetalhe {
  const o = obj(bruto);
  return {
    lote: lote(o.lote),
    movimentos: lista(o.movimentos).map(movimentoEstoque),
    consumosDeOrigem: lista(o.consumos_de_origem).map((c) => {
      const x = obj(c);
      return {
        id: texto(x.id),
        insumoId: texto(x.insumo_id),
        loteId: texto(x.lote_id),
        quantidadeMilesimos: inteiro(x.quantidade_milesimos),
      };
    }),
    confirmacoes: lista(o.confirmacoes).length,
    consumidoEm: lista(o.consumido_em).length,
  };
}
