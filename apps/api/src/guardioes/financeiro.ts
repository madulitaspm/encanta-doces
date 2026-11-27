import { chaveNFeValida, distribuirReducao, parcelasValidas } from '@encanta/domain';
import type { CompraEntrada } from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import { candidatosCompra, numeroNormalizado } from '../memoria/identidade-compra';
import type { ContextoGuardiao } from './contexto';
import { montarRascunho } from './rascunho';

/**
 * Guardião 2 — Financeiro e Caixa (Protetor do Tesouro), Fase 02B.
 * Interpreta a compra como DOCUMENTO (G-02-02, p.19 passo 02): verifica duplicidade
 * (G-02-03, G-02-09) e total; registra o pagamento apenas como INFORMADO — nunca presumido
 * pago (G-02-01/G-02-06); contas a pagar e conciliação ficam para a 02C.
 * Ferramentas: ler_financeiro, avaliar_duplicidade_compra, propor_compra (Auditoria 008).
 */
export interface ItemCompraResolvido {
  compraItemId: string;
  insumoId: string;
  ordem: number;
  q: number;
  dimensao: 'massa' | 'volume' | 'unidade';
  preco: number;
  loteFornecedor: string | null;
}

export async function proporCompra(
  ctx: ContextoGuardiao,
  c: CompraEntrada,
  fornecedor: { id: string; chave: string | null },
  itens: ItemCompraResolvido[],
  compraId: string,
  /** Bloqueios já apurados por Produção (fornecedor, itens): entram ANTES da saída p.28. */
  bloqueiosExternos: readonly string[] = [],
): Promise<PropostaRascunho> {
  ctx.usar('ler_financeiro');
  ctx.usar('avaliar_duplicidade_compra');
  ctx.usar('propor_compra');
  const bloqueios: string[] = [...bloqueiosExternos];
  if (c.chave_nfe && !chaveNFeValida(c.chave_nfe))
    bloqueios.push('Chave NF-e inválida (dígito verificador).');
  const numero = numeroNormalizado(c.numero);
  const serie = numeroNormalizado(c.serie);
  const conhecidas = c.identidade?.compras_conhecidas ?? [];
  const av = await candidatosCompra(ctx.memoria, {
    id: compraId,
    fornecedorId: fornecedor.id,
    chaveNfe: c.chave_nfe,
    numero: numero ?? undefined,
    serie: serie ?? undefined,
    dataCompra: c.data_compra,
    totalCentavos: c.total_centavos,
    hash: ctx.meta.hash,
  });
  if (av.resultado === 'duplicata_confirmada')
    bloqueios.push(
      `DUPLICATA: mesma nota já registrada (${av.referencias.join(', ')}). Não é possível registrar novamente.`,
    );
  else if (av.resultado !== 'nova') {
    const novos = av.referencias.filter((r) => !conhecidas.includes(r));
    if (novos.length)
      bloqueios.push(
        `COMPRA_A_CONFIRMAR (${av.resultado}): semelhante a ${novos.join(', ')}. ` +
          'Se for ocorrência distinta, corrija informando identidade { tipo: "distinta", compras_conhecidas }.',
      );
  }
  const soma = itens.reduce((t, i) => t + i.preco, 0);
  if (c.total_centavos !== undefined && c.total_centavos !== soma)
    bloqueios.push(
      `TOTAL_DIVERGENTE: soma dos itens ${soma} ≠ total informado ${c.total_centavos} (centavos).`,
    );
  const pagamento = c.pagamento ?? null;
  const dados = {
    id: compraId,
    fornecedorId: fornecedor.id,
    chaveNfe: c.chave_nfe ?? null,
    numero,
    serie,
    dataCompra: c.data_compra,
    totalCentavos: c.total_centavos ?? null,
    pagamento,
    hash: ctx.meta.hash,
    entradaId: ctx.meta.entradaId,
    conhecidas,
    itens: itens.map((i) => ({
      id: i.compraItemId,
      insumoId: i.insumoId,
      ordem: i.ordem,
      q: i.q,
      dimensao: i.dimensao,
      preco: i.preco,
      loteFornecedor: i.loteFornecedor,
    })),
  };
  const premissas = [
    'Pagamento apenas INFORMADO; status "não confirmado". Nenhuma conta a pagar é criada (Fase 02C).',
  ];
  return {
    chave: 'compra',
    agente: 'financeiro',
    actionType: 'compra.registrar',
    nivel: 'aprovacao',
    individual: false,
    objetoTipo: 'compra',
    objetoId: compraId,
    expectedVersion: 0,
    saida: ctx.saida({
      actionType: 'compra.registrar',
      objetoId: compraId,
      expectedVersion: 0,
      mudancas: [{ campo: 'compra', antes: null, depois: { ...dados, itens: itens.length } }],
      calculos: {
        soma_itens_centavos: soma,
        total_informado_centavos: c.total_centavos ?? null,
        identidade: av.resultado,
      },
      bloqueios,
      premissas,
    }),
    antes: null,
    depois: {
      fornecedor: c.fornecedor,
      data: c.data_compra,
      total_centavos: c.total_centavos ?? null,
      pagamento,
      status_pagamento: 'nao_confirmado',
      itens: itens.length,
    },
    bloqueios,
    faltantes: [],
    efeitos: [{ etapa: 1, tipo: 'compra.registrar', obrigatorio: true, dados }],
    dependencias: fornecedor.chave ? [{ chave: fornecedor.chave, inseparavel: true }] : [],
    ferramentas: ctx.ferramentas(),
  };
}

// ================= Fase 02C-1: compromisso a receber (B2) e ajuste da obrigação =================

/**
 * B2: o compromisso a receber nasce na CONFIRMAÇÃO do pedido, inseparável dele (sem pedido
 * confirmado sem obrigação), e NÃO é faturamento. Ferramenta: propor_lancamento_financeiro.
 */
export function proporTituloReceber(
  ctx: ContextoGuardiao,
  pedidoChave: string,
  pedidoId: string,
  totalCentavos: number,
  competencia: string,
  parcelasInformadas: readonly { vencimento: string; valor_centavos: number }[] | undefined,
  vencimentoPadrao: string,
  contraparte: string | null,
): PropostaRascunho {
  ctx.usar('ler_financeiro');
  ctx.usar('propor_lancamento_financeiro');
  const bloqueios: string[] = [];
  const informadas = parcelasInformadas?.length
    ? parcelasInformadas
    : totalCentavos > 0
      ? [{ vencimento: vencimentoPadrao, valor_centavos: totalCentavos }]
      : [];
  if (
    !parcelasValidas(
      informadas.map((p) => ({ vencimento: p.vencimento, valorCentavos: p.valor_centavos })),
      totalCentavos,
    ) &&
    totalCentavos > 0
  )
    bloqueios.push(`Parcelas não somam o total do pedido (${totalCentavos} centavos).`);
  const id = crypto.randomUUID();
  const dados = {
    id,
    natureza: 'receber',
    origemTipo: 'pedido',
    origemId: pedidoId,
    competencia,
    descricao: `Compromisso a receber do pedido ${pedidoId}`,
    categoria: 'venda',
    contraparte,
    valor: totalCentavos,
    parcelas: informadas.map((p, k) => ({
      id: crypto.randomUUID(),
      numero: k + 1,
      vencimento: p.vencimento,
      valor: p.valor_centavos,
    })),
  };
  return montarRascunho(ctx, {
    chave: 'titulo_receber',
    actionType: 'parcela.registrar',
    objetoTipo: 'titulo',
    objetoId: id,
    expectedVersion: 0,
    antes: null,
    depois: { ...dados, faturamento: false, caixa: false },
    bloqueios,
    faltantes: [],
    efeitos: [{ etapa: 1, tipo: 'titulo.criar', obrigatorio: true, dados }],
    dependencias: [{ chave: pedidoChave, inseparavel: true }],
    premissas: ['Compromisso a receber (B2): não é faturamento nem dinheiro recebido.'],
  });
}

/** Redução auditável da obrigação (cancelamento do saldo, devolução): última parcela primeiro. */
export async function proporAjusteTitulo(
  ctx: ContextoGuardiao,
  origem: { tipo: 'pedido'; id: string },
  reducaoCentavos: number,
  motivo: 'cancelamento' | 'devolucao',
  referencia: { tipo: string; id: string },
  dependeDe: string,
  /** Data EFETIVA do fato que reduz a obrigação (cancelamento/devolução), não a do registro. */
  dataEfetiva: string,
): Promise<PropostaRascunho | null> {
  ctx.usar('ler_financeiro');
  ctx.usar('propor_lancamento_financeiro');
  if (reducaoCentavos <= 0) return null;
  const titulo = await ctx.memoria.tituloDaOrigem(origem.tipo, origem.id, 'receber');
  const bloqueios: string[] = [];
  if (!titulo || titulo.estado !== 'aberto')
    bloqueios.push('Compromisso a receber do pedido inexistente ou não aberto.');
  const parcelas = titulo ? await ctx.memoria.parcelasDoTitulo(titulo.id) : [];
  const r = distribuirReducao(
    parcelas.map((p) => ({ id: p.id, liquidoCentavos: p.liquido_centavos })),
    reducaoCentavos,
  );
  const premissas = [
    'Ajuste por fato compensatório; parcelas e histórico preservados; caixa não é estornado.',
  ];
  if (r.naoAplicado > 0)
    premissas.push(
      `Redução de ${r.naoAplicado} centavos excede o saldo das parcelas: decidir crédito/reembolso.`,
    );
  const dados = {
    tituloId: titulo?.id ?? null,
    motivo,
    referenciaTipo: referencia.tipo,
    referenciaId: referencia.id,
    reducao: reducaoCentavos,
    naoAplicado: r.naoAplicado,
    dataEfetiva,
    ajustes: r.ajustes.map((a) => ({
      id: crypto.randomUUID(),
      parcelaId: a.parcelaId,
      valor: a.valorCentavos,
      liquidoEsperado: parcelas.find((p) => p.id === a.parcelaId)!.liquido_centavos,
    })),
  };
  return montarRascunho(ctx, {
    chave: `ajuste_titulo_${motivo}`,
    actionType: 'parcela.ajustar',
    objetoTipo: 'titulo',
    objetoId: titulo?.id ?? origem.id,
    expectedVersion: titulo?.versao ?? 0,
    antes: {
      parcelas: parcelas.map((p) => ({ numero: p.numero, liquido_centavos: p.liquido_centavos })),
    },
    depois: {
      reducao_centavos: reducaoCentavos,
      ajustes: dados.ajustes.length,
      nao_aplicado_centavos: r.naoAplicado,
    },
    bloqueios,
    faltantes: [],
    efeitos:
      titulo && dados.ajustes.length
        ? [{ etapa: 1, tipo: 'titulo.ajustar', obrigatorio: true, dados }]
        : [],
    dependencias: [{ chave: dependeDe, inseparavel: true }],
    premissas,
  });
}
