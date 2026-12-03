import {
  estadoAposFatos,
  valorItem,
  type EstadoPedido,
  type QuantidadesItem,
} from '@encanta/domain';
import type { CancelamentoPedidoEntrada, DevolucaoEntrada } from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import type { PedidoItemMemoria, PedidoMemoria } from '../memoria/memoria';
import type { ContextoGuardiao } from './contexto';
import type { AlocacaoEntrega } from './estoque-pedidos';
import { montarRascunho } from './rascunho';

/**
 * Guardião 4 — Atendimento (Fase 02C-1). Registra pedido, entrega, ocorrência divergente,
 * cancelamento e devolução como PROPOSTAS (G-04-03, G-04-11, G-04-12; p.21). Não inventa
 * cliente, Pix, prazo nem desconto (G-04-07); desconto/troca/reembolso exigem decisão da
 * proprietária (G-04-06). Não envia mensagens. Ferramentas inalteradas:
 * ler_cardapio, ler_estoque_lotes, ler_vendas_pedidos, avaliar_lote, avaliar_duplicidade_venda,
 * propor_pedido_venda, propor_prazo.
 */
type R = PropostaRascunho;

export interface ItemPedidoResolvido {
  id: string;
  ordem: number;
  produtoId: string;
  produtoNome: string;
  q: number;
  preco: number;
  produtoVersao: number | null;
  precoAcordadoId: string | null;
  excecaoChave: string | null;
  precoVigente: number | null;
}

/** Resolve produto e preço: vigente (snapshot da versão) ou exceção para decisão individual. */
export async function resolverItensPedido(
  ctx: ContextoGuardiao,
  itens: readonly {
    produto: string;
    produto_id?: string | undefined;
    quantidade: number;
    preco_acordado_centavos?: number | undefined;
    motivo_preco?: string | undefined;
  }[],
) {
  ctx.usar('ler_cardapio');
  const bloqueios: string[] = [];
  const resolvidos: (ItemPedidoResolvido & { motivo?: string | undefined })[] = [];
  for (const [n, i] of itens.entries()) {
    const base = i.produto_id
      ? await ctx.memoria.produtoPorId(i.produto_id)
      : await ctx.memoria.produtoPorNome(i.produto);
    const prod = base ? await ctx.memoria.produtoDetalhe(base.id) : null;
    if (!prod || prod.ativo !== 1) {
      bloqueios.push(`Produto "${i.produto}" inexistente ou inativo no cardápio desta empresa.`);
      continue;
    }
    const vigente = await ctx.memoria.precoVigenteProduto(prod.id);
    const excecao =
      i.preco_acordado_centavos !== undefined && i.preco_acordado_centavos !== vigente;
    if (!excecao && vigente === null) {
      bloqueios.push(
        `"${prod.nome}" sem preço vigente aprovado: informe preço acordado com motivo (decisão individual).`,
      );
      continue;
    }
    const preco = excecao ? i.preco_acordado_centavos! : vigente!;
    try {
      valorItem(i.quantidade, preco);
    } catch {
      bloqueios.push(`"${prod.nome}": valor fora do limite seguro.`);
      continue;
    }
    resolvidos.push({
      id: crypto.randomUUID(),
      ordem: n + 1,
      produtoId: prod.id,
      produtoNome: prod.nome,
      q: i.quantidade,
      preco,
      produtoVersao: excecao ? null : prod.versao,
      precoAcordadoId: excecao ? crypto.randomUUID() : null,
      excecaoChave: excecao ? `preco_excecao_${n + 1}` : null,
      precoVigente: vigente,
      motivo: i.motivo_preco,
    });
  }
  return { itens: resolvidos, bloqueios };
}

export function proporPedido(
  ctx: ContextoGuardiao,
  p: {
    id: string;
    origem: 'pedido' | 'balcao';
    /** D05: cliente cadastrado (identificador único); já validado por quem chama. */
    clienteId?: string | undefined;
    clienteNome?: string | undefined;
    clienteContato?: string | undefined;
    canal?: string | undefined;
    dataPedido: string;
    dataEntregaPrevista: string;
    modalidade: 'retirada' | 'entrega';
    observacoes?: string | undefined;
  },
  itens: readonly ItemPedidoResolvido[],
  bloqueios: string[],
): R {
  ctx.usar('ler_vendas_pedidos');
  ctx.usar('avaliar_duplicidade_venda');
  ctx.usar('propor_pedido_venda');
  ctx.usar('propor_prazo');
  const total = itens.reduce((t, i) => t + i.q * i.preco, 0);
  const dados = {
    id: p.id,
    origem: p.origem,
    clienteId: p.clienteId ?? null,
    clienteNome: p.clienteNome ?? null,
    clienteContato: p.clienteContato ?? null,
    canal: p.canal ?? null,
    dataPedido: p.dataPedido,
    dataEntregaPrevista: p.dataEntregaPrevista,
    modalidade: p.modalidade,
    observacoes: p.observacoes ?? null,
    entradaId: ctx.meta.entradaId,
    compromissoId: crypto.randomUUID(),
    itens: itens.map((i) => ({
      id: i.id,
      ordem: i.ordem,
      produtoId: i.produtoId,
      q: i.q,
      preco: i.preco,
      produtoVersao: i.produtoVersao,
      precoAcordadoId: i.precoAcordadoId,
    })),
  };
  return montarRascunho(ctx, {
    chave: 'pedido',
    actionType: 'pedido.registrar',
    objetoTipo: 'pedido',
    objetoId: p.id,
    expectedVersion: 0,
    antes: null,
    depois: { ...dados, total_centavos: total, faturamento_reconhecido: false },
    bloqueios,
    faltantes: [],
    efeitos: [{ etapa: 1, tipo: 'pedido.criar', obrigatorio: true, dados }],
    dependencias: itens
      .filter((i) => i.excecaoChave)
      .map((i) => ({ chave: i.excecaoChave!, inseparavel: false })),
    premissas: [
      'Pedido NÃO é faturamento (Q9): reconhecimento só na entrega confirmada.',
      'Entrega prevista registrada como compromisso persistente; nenhuma mensagem é enviada.',
      ...(p.clienteNome ? [] : ['Cliente não informado: nada é inventado (G-04-07).']),
    ],
    calculos: { total_centavos: total },
  });
}

const quantidades = (
  itens: readonly PedidoItemMemoria[],
  extra: (i: PedidoItemMemoria) => Partial<QuantidadesItem> = () => ({}),
): QuantidadesItem[] =>
  itens.map((i) => ({
    quantidade: i.quantidade,
    entregue: i.entregue,
    cancelado: i.cancelado,
    devolvido: i.devolvido,
    ...extra(i),
  }));

/** Entrega confirmada (Q9): inseparável da baixa física. */
export function proporEntrega(
  ctx: ContextoGuardiao,
  pedido: Pick<PedidoMemoria, 'id' | 'versao' | 'estado'>,
  itens: readonly PedidoItemMemoria[],
  entregaId: string,
  dataEfetiva: string,
  evidencia: string,
  a: AlocacaoEntrega,
  opcoes: {
    baixaChave: string;
    pedidoChave?: string | undefined;
    ocorrencia?: { id: string; versao: number } | undefined;
  },
): R {
  ctx.usar('ler_vendas_pedidos');
  ctx.usar('avaliar_lote');
  ctx.usar('propor_pedido_venda');
  const porItem = (id: string) =>
    a.consumos.filter((k) => k.pedidoItemId === id).reduce((t, k) => t + k.q / 1000, 0);
  const depois = quantidades(itens, (i) => ({ entregue: i.entregue + porItem(i.id) }));
  const novoEstado = estadoAposFatos(pedido.estado as EstadoPedido, depois);
  const valor = a.consumos.reduce((t, k) => t + (k.q / 1000) * k.preco, 0);
  const completo = depois.every((i) => i.entregue + i.cancelado >= i.quantidade);
  const dados = {
    id: entregaId,
    pedidoId: pedido.id,
    pedidoVersao: pedido.versao,
    pedidoNovo: Boolean(opcoes.pedidoChave),
    dataEfetiva,
    evidencia,
    ocorrenciaId: opcoes.ocorrencia?.id ?? null,
    ocorrenciaVersao: opcoes.ocorrencia?.versao ?? null,
    itens: a.consumos.map((k) => ({
      id: k.entregaItemId,
      pedidoItemId: k.pedidoItemId,
      loteId: k.loteId,
      q: k.q / 1000,
      movimentoId: k.movimentoId,
      reservaPedidoId: k.reservaPedidoId,
      preco: k.preco,
      fatoId: k.fatoId,
    })),
    novoEstado,
    concluirCompromisso: completo,
  };
  return montarRascunho(ctx, {
    chave: 'entrega',
    actionType: 'venda.registrar',
    objetoTipo: 'entrega',
    objetoId: entregaId,
    expectedVersion: pedido.versao,
    antes: { estado: pedido.estado },
    depois: {
      data_efetiva: dataEfetiva,
      faturamento_centavos: valor,
      estado: novoEstado,
      regulariza: dados.ocorrenciaId,
    },
    bloqueios: [],
    faltantes: [],
    efeitos: [{ etapa: 1, tipo: 'entrega.registrar', obrigatorio: true, dados }],
    dependencias: [
      { chave: opcoes.baixaChave, inseparavel: true },
      ...(opcoes.pedidoChave ? [{ chave: opcoes.pedidoChave, inseparavel: true }] : []),
    ],
    premissas: [
      `Faturamento gerencial reconhecido na entrega (Q9), competência ${dataEfetiva}; não é regra fiscal.`,
      'A entrega não prova recebimento: pagamento é registrado à parte, só quando confirmado.',
    ],
    calculos: { faturamento_centavos: valor },
  });
}

/** B3: relato REAL de entrega que não pode ser baixada sem inventar lote/saldo. */
export async function proporOcorrencia(
  ctx: ContextoGuardiao,
  pedidoId: string,
  itens: readonly { pedidoItemId: string; produtoNome: string; q: number; preco: number }[],
  dataEfetiva: string,
  evidencia: string,
  problemas: readonly string[],
  pedidoChave: string | null,
): Promise<R> {
  ctx.usar('ler_vendas_pedidos');
  ctx.usar('avaliar_duplicidade_venda');
  ctx.usar('propor_pedido_venda');
  const chaveNegocio = `${pedidoId}|${dataEfetiva}|${[...itens]
    .map((i) => `${i.pedidoItemId}:${i.q}`)
    .sort()
    .join(',')}`;
  const existente = pedidoChave ? null : await ctx.memoria.ocorrenciaPorChave(chaveNegocio);
  const valor = itens.reduce((t, i) => t + i.q * i.preco, 0);
  const id = crypto.randomUUID();
  return montarRascunho(ctx, {
    chave: 'ocorrencia',
    actionType: 'venda.ocorrencia_divergente',
    objetoTipo: 'entrega',
    objetoId: id,
    expectedVersion: 0,
    antes: null,
    depois: {
      data_efetiva: dataEfetiva,
      valor_relatado_centavos: valor,
      motivo: problemas,
      faturamento_confirmado: false,
    },
    bloqueios: existente
      ? [
          `Ocorrência já registrada para esta entrega (${existente.id}); regularize-a em vez de duplicar.`,
        ]
      : [],
    faltantes: ['regularização: lote real, ajuste com evidência ou decisão da proprietária'],
    efeitos: [
      {
        etapa: 1,
        tipo: 'ocorrencia_entrega.registrar',
        obrigatorio: true,
        dados: {
          id,
          pedidoId,
          chaveNegocio,
          dataEfetiva,
          evidencia,
          itens,
          valorRelatado: valor,
          motivo: problemas.join(' | '),
          entradaId: ctx.meta.entradaId,
        },
      },
    ],
    dependencias: pedidoChave ? [{ chave: pedidoChave, inseparavel: true }] : [],
    premissas: [
      'Entrega relatada com divergência de estoque: registrada como OCORRÊNCIA, sem lote inventado, sem baixa e sem faturamento confirmado (B3).',
      'Indicadores e fechamento ficam INCOMPLETOS enquanto a ocorrência estiver pendente.',
    ],
    calculos: { valor_relatado_centavos: valor },
  });
}

export function proporCancelamento(
  ctx: ContextoGuardiao,
  pedido: PedidoMemoria,
  itens: readonly PedidoItemMemoria[],
  e: CancelamentoPedidoEntrada,
  reservas: readonly {
    id: string;
    lote_id: string;
    pedido_item_id: string;
    restante_milesimos: number;
    versao: number;
  }[],
  dataEfetiva: string,
): { rascunho: R; reducao: number } {
  ctx.usar('ler_vendas_pedidos');
  ctx.usar('propor_pedido_venda');
  const bloqueios: string[] = [];
  if (!['confirmado', 'em_producao', 'pronto'].includes(pedido.estado))
    bloqueios.push(`Pedido "${pedido.estado}": não há saldo cancelável.`);
  const pedidos =
    e.itens ??
    itens
      .map((i) => ({ pedido_item_id: i.id, quantidade: i.quantidade - i.entregue - i.cancelado }))
      .filter((x) => x.quantidade > 0);
  const cancelados: { cancelamentoId: string; pedidoItemId: string; q: number }[] = [];
  let reducao = 0;
  for (const c of pedidos) {
    const i = itens.find((x) => x.id === c.pedido_item_id);
    if (!i) bloqueios.push(`Item ${c.pedido_item_id} não pertence ao pedido.`);
    else if (c.quantidade > i.quantidade - i.entregue - i.cancelado)
      bloqueios.push(`${i.produto_nome}: só o saldo NÃO entregue pode ser cancelado.`);
    else {
      cancelados.push({ cancelamentoId: crypto.randomUUID(), pedidoItemId: i.id, q: c.quantidade });
      reducao += c.quantidade * i.preco_unitario_centavos;
    }
  }
  if (!cancelados.length && !bloqueios.length)
    bloqueios.push('Nada a cancelar: todo o pedido já foi entregue ou cancelado.');
  const depois = quantidades(itens, (i) => ({
    cancelado:
      i.cancelado + cancelados.filter((c) => c.pedidoItemId === i.id).reduce((t, c) => t + c.q, 0),
  }));
  const semSaldo = new Set(
    depois
      .map((d, k) => (d.entregue + d.cancelado >= d.quantidade ? itens[k]!.id : ''))
      .filter(Boolean),
  );
  const liberacoes = reservas
    .filter((r) => semSaldo.has(r.pedido_item_id))
    .map((r) => ({
      reservaId: r.id,
      loteId: r.lote_id,
      restante: r.restante_milesimos,
      versao: r.versao,
      movimentoId: crypto.randomUUID(),
    }));
  const novoEstado = estadoAposFatos(pedido.estado as EstadoPedido, depois);
  const rascunho = montarRascunho(ctx, {
    chave: 'cancelamento',
    actionType: 'pedido.cancelar_saldo',
    objetoTipo: 'pedido',
    objetoId: pedido.id,
    expectedVersion: pedido.versao,
    antes: { estado: pedido.estado },
    depois: {
      cancelados,
      estado: novoEstado,
      reducao_centavos: reducao,
      reservas_liberadas: liberacoes.length,
    },
    bloqueios,
    faltantes: [],
    efeitos: [
      {
        etapa: 1,
        tipo: 'pedido.cancelar',
        obrigatorio: true,
        dados: {
          pedidoId: pedido.id,
          pedidoVersao: pedido.versao,
          itens: cancelados,
          motivo: e.motivo,
          dataEfetiva,
          novoEstado,
          liberacoes,
          encerrarCompromisso: depois.every((d) => d.entregue + d.cancelado >= d.quantidade),
        },
      },
    ],
    dependencias: [],
    premissas: [
      'Somente o saldo não entregue é cancelado; entregas, faturamento e recebimentos legítimos são preservados.',
      'Nenhum caixa é estornado automaticamente; reembolso/crédito exige decisão.',
    ],
  });
  return { rascunho, reducao };
}

export async function proporDevolucao(
  ctx: ContextoGuardiao,
  e: DevolucaoEntrada,
  hoje: string,
): Promise<{ rascunho: R; reducao: number; pedidoId: string | null; devolucaoId: string }> {
  ctx.usar('ler_vendas_pedidos');
  ctx.usar('propor_pedido_venda');
  const ei = await ctx.memoria.entregaItem(e.entrega_item_id);
  const pedido = ei ? await ctx.memoria.pedido(ei.pedido_id) : null;
  const itens = pedido ? await ctx.memoria.itensDoPedido(pedido.id) : [];
  const bloqueios: string[] = [];
  if (!ei || !pedido) bloqueios.push('Item de entrega inexistente nesta empresa.');
  else if (e.quantidade > ei.quantidade - ei.devolvido)
    bloqueios.push('Quantidade acima do entregue ainda não devolvido.');
  if (e.data_efetiva > hoje) bloqueios.push('Data efetiva futura.');
  if (ei && e.data_efetiva < ei.data_efetiva) bloqueios.push('Devolução anterior à entrega.');
  if (e.devolucao === 'comercial' && e.destino_fisico !== 'nao_retornou')
    bloqueios.push('Devolução comercial não tem retorno físico.');
  const valor = ei ? e.quantidade * ei.preco_unitario_centavos : 0;
  const depois = quantidades(itens, (i) => ({
    devolvido: i.devolvido + (ei && i.id === ei.pedido_item_id ? e.quantidade : 0),
  }));
  const novoEstado = pedido ? estadoAposFatos(pedido.estado as EstadoPedido, depois) : 'entregue';
  const id = crypto.randomUUID();
  const rascunho = montarRascunho(ctx, {
    chave: 'devolucao',
    actionType: 'pedido.devolucao',
    objetoTipo: 'pedido',
    objetoId: pedido?.id ?? e.entrega_item_id,
    expectedVersion: pedido?.versao ?? 0,
    antes: ei,
    depois: {
      quantidade: e.quantidade,
      tipo: e.devolucao,
      destino_fisico: e.destino_fisico,
      valor_centavos: valor,
      retorno_ao_estoque: false,
    },
    bloqueios,
    faltantes: [],
    efeitos: [
      {
        etapa: 1,
        tipo: 'devolucao.registrar',
        obrigatorio: true,
        dados: {
          id,
          entregaItemId: e.entrega_item_id,
          pedidoId: pedido?.id ?? null,
          pedidoVersao: pedido?.versao ?? 0,
          q: e.quantidade,
          tipoDevolucao: e.devolucao,
          destinoFisico: e.destino_fisico,
          dataEfetiva: e.data_efetiva,
          motivo: e.motivo,
          evidencia: e.evidencia,
          fatoId: crypto.randomUUID(),
          valor,
          novoEstado,
        },
      },
    ],
    dependencias: [],
    premissas: [
      'Alimento devolvido NUNCA volta ao estoque vendável (p.21).',
      'Fato compensatório de faturamento na data da devolução; reembolso só por decisão explícita.',
    ],
  });
  return { rascunho, reducao: valor, pedidoId: pedido?.id ?? null, devolucaoId: id };
}
