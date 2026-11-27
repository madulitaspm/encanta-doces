import { avaliarLote } from '@encanta/domain';
import type { PropostaRascunho } from '../central/tipos';
import type { LoteMemoria, PedidoItemMemoria, ReservaPedidoMemoria } from '../memoria/memoria';
import type { ContextoGuardiao } from './contexto';
import { loteDominio } from './estoque';
import { montarRascunho } from './rascunho';

/**
 * Guardião 3 — Produção e Estoque, Fase 02C-1: disponibilidade, reservas de pedido e baixa na
 * entrega. Reserva NÃO é baixa; o saldo reservado é o MESMO da 02B (produção e pedidos
 * compartilham `lotes.reservado_milesimos`): nunca se consome a reserva de outro destino.
 * Lotes só quando liberados na data EFETIVA (validade, conservação, "não aplicável" vigente).
 */
export interface SolicitacaoEntrega {
  pedidoItemId: string;
  quantidade: number;
  lotes?: { lote_id: string; quantidade: number }[] | undefined;
}

export interface Consumo {
  movimentoId: string;
  entregaItemId: string;
  fatoId: string;
  loteId: string;
  loteVersao: number;
  q: number; // milésimos
  reservaPedidoId: string | null;
  pedidoItemId: string;
  preco: number;
}

export interface AlocacaoEntrega {
  consumos: Consumo[];
  reservas: {
    reservaId: string;
    loteId: string;
    restante: number;
    versao: number;
    consumido: number;
    liberar: number;
    liberacaoMovId: string;
  }[];
  problemas: string[];
  sugestoes: string[];
}

/** Aloca a entrega: reservas PRÓPRIAS do item primeiro, depois lotes livres pela validade. */
export async function alocarEntrega(
  ctx: ContextoGuardiao,
  itens: readonly PedidoItemMemoria[],
  reservas: readonly ReservaPedidoMemoria[],
  pedidos: readonly SolicitacaoEntrega[],
  dataEfetiva: string,
): Promise<AlocacaoEntrega> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('avaliar_lote');
  ctx.usar('selecionar_lotes_baixa');
  const problemas: string[] = [];
  const sugestoes: string[] = [];
  const consumos: Consumo[] = [];
  const restanteReserva = new Map(reservas.map((r) => [r.id, r.restante_milesimos]));
  const usadoLivre = new Map<string, number>();
  for (const s of pedidos) {
    const item = itens.find((i) => i.id === s.pedidoItemId);
    if (!item) {
      problemas.push(`Item ${s.pedidoItemId} não pertence a este pedido.`);
      continue;
    }
    if (s.quantidade > item.quantidade - item.entregue - item.cancelado) {
      problemas.push(`${item.produto_nome}: quantidade acima do saldo a entregar do pedido.`);
      continue;
    }
    const lotes = await ctx.memoria.lotesDoProduto(item.produto_id);
    const proprias = reservas.filter(
      (r) => r.pedido_item_id === item.id && (restanteReserva.get(r.id) ?? 0) > 0,
    );
    const proprioNoLote = (loteId: string) =>
      proprias
        .filter((r) => r.lote_id === loteId)
        .reduce((t, r) => t + (restanteReserva.get(r.id) ?? 0), 0);
    const livre = (l: LoteMemoria) =>
      l.saldo_milesimos - l.reservado_milesimos - (usadoLivre.get(l.id) ?? 0);
    const usavel = (l: LoteMemoria) => livre(l) + proprioNoLote(l.id);
    const liberado = (l: LoteMemoria) =>
      (!l.fabricado_em || l.fabricado_em <= dataEfetiva) &&
      avaliarLote(loteDominio(l, usavel(l)), dataEfetiva).podeOfertar;
    let plano: { lote: LoteMemoria; un: number }[] = [];
    if (s.lotes?.length) {
      for (const x of s.lotes) {
        const l = lotes.find((y) => y.id === x.lote_id);
        if (!l)
          problemas.push(
            `${item.produto_nome}: lote ${x.lote_id} não é deste produto ou não tem saldo.`,
          );
        else if (!liberado(l))
          problemas.push(
            `${item.produto_nome}: lote ${l.id} não liberado em ${dataEfetiva} (validade/conservação).`,
          );
        else if (x.quantidade * 1000 > usavel(l))
          problemas.push(
            `${item.produto_nome}: lote ${l.id} sem saldo disponível para ${x.quantidade} un.`,
          );
        else plano.push({ lote: l, un: x.quantidade });
      }
      if (plano.reduce((t, a) => t + a.un, 0) !== s.quantidade && !problemas.length)
        problemas.push(`${item.produto_nome}: soma dos lotes ≠ quantidade entregue.`);
    } else {
      let resta = s.quantidade;
      const ordem = [...lotes].sort(
        (a, b) => (proprioNoLote(b.id) > 0 ? 1 : 0) - (proprioNoLote(a.id) > 0 ? 1 : 0),
      );
      for (const l of ordem) {
        if (resta <= 0) break;
        if (!liberado(l)) continue;
        const un = Math.min(resta, Math.floor(usavel(l) / 1000));
        if (un > 0) plano.push({ lote: l, un });
        resta -= un;
      }
      if (resta > 0) {
        problemas.push(
          `${item.produto_nome}: estoque liberado insuficiente em ${dataEfetiva} (faltam ${resta} un); nenhum lote é inventado.`,
        );
        plano = [];
      } else
        sugestoes.push(
          `${item.produto_nome}: lotes SUGERIDOS (${plano.map((a) => a.lote.id).join(', ')}) — aprovar confirma que foram os entregues.`,
        );
    }
    for (const a of plano) {
      let un = a.un;
      for (const r of proprias.filter((x) => x.lote_id === a.lote.id)) {
        const disp = Math.floor((restanteReserva.get(r.id) ?? 0) / 1000);
        const take = Math.min(un, disp);
        if (take <= 0) continue;
        consumos.push({
          movimentoId: crypto.randomUUID(),
          entregaItemId: crypto.randomUUID(),
          fatoId: crypto.randomUUID(),
          loteId: a.lote.id,
          loteVersao: a.lote.versao,
          q: take * 1000,
          reservaPedidoId: r.id,
          pedidoItemId: item.id,
          preco: item.preco_unitario_centavos,
        });
        restanteReserva.set(r.id, (restanteReserva.get(r.id) ?? 0) - take * 1000);
        un -= take;
      }
      if (un > 0) {
        consumos.push({
          movimentoId: crypto.randomUUID(),
          entregaItemId: crypto.randomUUID(),
          fatoId: crypto.randomUUID(),
          loteId: a.lote.id,
          loteVersao: a.lote.versao,
          q: un * 1000,
          reservaPedidoId: null,
          pedidoItemId: item.id,
          preco: item.preco_unitario_centavos,
        });
        usadoLivre.set(a.lote.id, (usadoLivre.get(a.lote.id) ?? 0) + un * 1000);
      }
    }
  }
  // Item concluído com esta entrega: a sobra das reservas próprias é liberada no mesmo lote.
  const concluidos = new Set(
    itens
      .filter((i) => {
        const agora = consumos
          .filter((k) => k.pedidoItemId === i.id)
          .reduce((t, k) => t + k.q / 1000, 0);
        return agora > 0 && i.entregue + i.cancelado + agora >= i.quantidade;
      })
      .map((i) => i.id),
  );
  const tocadas = reservas.filter(
    (r) => consumos.some((k) => k.reservaPedidoId === r.id) || concluidos.has(r.pedido_item_id),
  );
  return {
    consumos: problemas.length ? [] : consumos,
    reservas: problemas.length
      ? []
      : tocadas.map((r) => {
          const consumido = consumos
            .filter((k) => k.reservaPedidoId === r.id)
            .reduce((t, k) => t + k.q, 0);
          const sobra = r.restante_milesimos - consumido;
          return {
            reservaId: r.id,
            loteId: r.lote_id,
            restante: r.restante_milesimos,
            versao: r.versao,
            consumido,
            liberar: concluidos.has(r.pedido_item_id) ? sobra : 0,
            liberacaoMovId: crypto.randomUUID(),
          };
        }),
    problemas,
    sugestoes,
  };
}

/** Baixa física da venda (Produção). Inseparável da entrega confirmada. */
export function proporBaixaVenda(
  ctx: ContextoGuardiao,
  pedidoId: string,
  entregaId: string,
  dataEfetiva: string,
  a: AlocacaoEntrega,
): PropostaRascunho {
  ctx.usar('aplicar_movimento_estoque');
  ctx.usar('propor_movimento_estoque');
  return montarRascunho(ctx, {
    chave: 'baixa_venda',
    actionType: 'estoque.baixa_venda',
    objetoTipo: 'entrega',
    objetoId: entregaId,
    expectedVersion: 0,
    antes: null,
    depois: {
      lotes: a.consumos.map((k) => ({
        lote: k.loteId,
        quantidade_milesimos: k.q,
        da_reserva: Boolean(k.reservaPedidoId),
      })),
      data_efetiva: dataEfetiva,
    },
    bloqueios: [],
    faltantes: [],
    efeitos: [
      {
        etapa: 1,
        tipo: 'venda.baixar',
        obrigatorio: true,
        dados: { pedidoId, entregaId, dataEfetiva, consumos: a.consumos, reservas: a.reservas },
      },
    ],
    dependencias: [],
    premissas: [
      'Baixa única por entrega; reserva própria consumida primeiro; reservas de outros destinos intocadas.',
      ...a.sugestoes,
    ],
  });
}

/** Reserva de produto acabado para pedido: lotes liberados até a data prevista da entrega. */
export async function proporReservaPedido(
  ctx: ContextoGuardiao,
  pedido: { id: string; data_entrega_prevista: string; estado?: string },
  itens: readonly PedidoItemMemoria[],
  pedidos: readonly {
    pedidoItemId: string;
    lotes?: { lote_id: string; quantidade: number }[] | undefined;
  }[],
  reservasExistentes: readonly ReservaPedidoMemoria[],
  hoje: string,
  dependeDe: string | null,
): Promise<PropostaRascunho> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('avaliar_lote');
  ctx.usar('selecionar_lotes_baixa');
  ctx.usar('propor_movimento_estoque');
  const bloqueios: string[] = [];
  const faltantes: string[] = [];
  const efeitos: PropostaRascunho['efeitos'] = [];
  const referencia = pedido.data_entrega_prevista > hoje ? pedido.data_entrega_prevista : hoje;
  const usados = new Set<string>(); // um efeito por lote (guarda de versão)
  if (pedido.estado && !['confirmado', 'em_producao', 'pronto'].includes(pedido.estado))
    bloqueios.push('Reserva só para pedido confirmado e ainda não entregue.');
  for (const s of pedidos) {
    const item = itens.find((i) => i.id === s.pedidoItemId);
    if (!item) {
      bloqueios.push(`Item ${s.pedidoItemId} não pertence ao pedido.`);
      continue;
    }
    const jaReservado = reservasExistentes
      .filter((r) => r.pedido_item_id === item.id)
      .reduce((t, r) => t + r.restante_milesimos, 0);
    let resta = (item.quantidade - item.entregue - item.cancelado) * 1000 - jaReservado;
    if (resta <= 0) continue;
    const lotes = await ctx.memoria.lotesDoProduto(item.produto_id);
    const livre = (l: LoteMemoria) => l.saldo_milesimos - l.reservado_milesimos;
    const candidatos = s.lotes?.length
      ? s.lotes.map((x) => ({ l: lotes.find((y) => y.id === x.lote_id), max: x.quantidade * 1000 }))
      : lotes.map((l) => ({ l, max: Number.MAX_SAFE_INTEGER }));
    for (const { l, max } of candidatos) {
      if (resta <= 0) break;
      if (!l) {
        bloqueios.push(`${item.produto_nome}: lote informado não é deste produto.`);
        continue;
      }
      if (usados.has(l.id) || !avaliarLote(loteDominio(l, livre(l)), referencia).podeReservar)
        continue;
      const q = Math.min(resta, max, Math.floor(livre(l) / 1000) * 1000);
      if (q <= 0) continue;
      usados.add(l.id);
      efeitos.push({
        etapa: 1,
        tipo: 'reserva_pedido.criar',
        obrigatorio: true,
        dados: {
          id: crypto.randomUUID(),
          loteId: l.id,
          pedidoId: pedido.id,
          pedidoItemId: item.id,
          q,
          versaoEsperada: l.versao,
          movimentoId: crypto.randomUUID(),
          dataEntrega: pedido.data_entrega_prevista,
        },
      });
      resta -= q;
    }
    if (resta > 0)
      faltantes.push(
        `${item.produto_nome}: faltam ${resta / 1000} un liberadas até ${referencia} (produção necessária; nada é reservado além do saldo).`,
      );
  }
  if (!efeitos.length && !bloqueios.length)
    bloqueios.push('Nenhum lote liberado disponível para reservar.');
  return montarRascunho(ctx, {
    chave: 'reserva_pedido',
    actionType: 'estoque.reserva_pedido',
    objetoTipo: 'pedido',
    objetoId: pedido.id,
    expectedVersion: 0,
    antes: null,
    depois: {
      reservas: efeitos.map((e) => ({
        lote: e.dados.loteId,
        item: e.dados.pedidoItemId,
        quantidade_milesimos: e.dados.q,
      })),
    },
    bloqueios,
    faltantes,
    efeitos,
    dependencias: dependeDe ? [{ chave: dependeDe, inseparavel: false }] : [],
    premissas: ['Reserva não é baixa: o estoque físico só muda na entrega confirmada.'],
  });
}

export async function proporLiberacaoReservaPedido(
  ctx: ContextoGuardiao,
  reservaId: string,
  motivo: string,
): Promise<PropostaRascunho> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('propor_movimento_estoque');
  const r = await ctx.memoria.reservaPedido(reservaId);
  const ativa = r?.estado === 'ativa';
  return montarRascunho(ctx, {
    chave: 'liberacao_reserva_pedido',
    actionType: 'estoque.liberacao_reserva_pedido',
    objetoTipo: 'reserva',
    objetoId: reservaId,
    expectedVersion: r?.versao ?? 0,
    antes: r,
    depois: { liberar_milesimos: r?.restante_milesimos ?? 0, motivo },
    bloqueios: ativa ? [] : ['Reserva de pedido inexistente ou não ativa nesta empresa.'],
    faltantes: [],
    efeitos: ativa
      ? [
          {
            etapa: 1,
            tipo: 'reserva_pedido.liberar',
            obrigatorio: true,
            dados: {
              reservaId: r.id,
              loteId: r.lote_id,
              restante: r.restante_milesimos,
              versaoEsperada: r.versao,
              movimentoId: crypto.randomUUID(),
              motivo,
            },
          },
        ]
      : [],
    dependencias: [],
  });
}
