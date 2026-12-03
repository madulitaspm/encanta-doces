import { paraBase } from '@encanta/domain';
import type {
  InventarioAberturaEntrada,
  InventarioContagemEntrada,
  InventarioEncerramentoEntrada,
} from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import { apurarDivergencias } from '../inventario/calculo';
import type { ContextoGuardiao } from './contexto';
import { dimensaoDoLote, proporMovimentoLote, rascunho } from './estoque';

/**
 * D11 — inventário físico guiado (Produção/Estoque). SÓ PROPÕE. Contagem não altera estoque; a
 * diferença vira proposta de movimento (ajuste/perda/descarte) com justificativa e evidência,
 * decidida pela proprietária na Central. Nenhuma tolerância é inventada.
 */
type R = PropostaRascunho;
const DIM_UNIDADES: Record<string, string> = {
  kg: 'massa',
  g: 'massa',
  mg: 'massa',
  L: 'volume',
  mL: 'volume',
  un: 'unidade',
  dz: 'unidade',
};

/** Converte "0,5" kg para milésimos; aceita ZERO (lote encontrado vazio). */
export function milesimosContados(quantidade: string, unidade: string) {
  const texto = quantidade.replace(',', '.');
  if (/^0+(\.0+)?$/.test(texto) && unidade in DIM_UNIDADES)
    return { ok: true as const, milesimos: 0, dimensao: DIM_UNIDADES[unidade]! };
  const q = paraBase(texto, unidade);
  return q.ok
    ? {
        ok: true as const,
        milesimos: Number(q.valor.milesimos),
        dimensao: q.valor.dimensao as string,
      }
    : { ok: false as const };
}

export async function proporInventarioAbertura(
  ctx: ContextoGuardiao,
  e: InventarioAberturaEntrada,
): Promise<R> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('propor_movimento_estoque');
  const aberto = await ctx.memoria.inventarioAberto();
  const bloqueios = aberto
    ? ['Já existe um inventário aberto: encerre-o antes de abrir outro.']
    : [];
  const id = crypto.randomUUID();
  const dados = { id, observacao: e.observacao ?? null };
  return rascunho(ctx, {
    chave: 'inventario_abertura',
    actionType: 'inventario.abrir',
    objetoTipo: 'inventario',
    objetoId: id,
    expectedVersion: 0,
    antes: null,
    depois: { observacao: e.observacao ?? null },
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'inventario.abrir', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      'Abrir o inventário só guarda um retrato do estoque atual; nenhum saldo é alterado.',
      'Ordem sugerida de contagem: lotes que vencem primeiro (FEFO), depois os sem validade.',
    ],
  });
}

export async function proporInventarioContagem(
  ctx: ContextoGuardiao,
  e: InventarioContagemEntrada,
): Promise<R> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('propor_movimento_estoque');
  const invId = e.inventario_id ?? (await ctx.memoria.inventarioAberto())?.id ?? '';
  const inv = await ctx.memoria.inventario(invId);
  const bloqueios: string[] = [];
  if (!inv) bloqueios.push('Inventário inexistente nesta empresa (abra um antes de contar).');
  else if (inv.estado !== 'aberto') bloqueios.push('Inventário já encerrado: abra um novo.');
  const base = inv ? await ctx.memoria.baseDoInventario(inv.id) : [];
  const noBase = new Set(base.map((b) => b.lote_id));
  const itens: Record<string, unknown>[] = [];
  for (const i of e.itens) {
    const lote = await ctx.memoria.lote(i.lote_id);
    const q = milesimosContados(i.quantidade, i.unidade);
    if (!lote || !noBase.has(i.lote_id)) {
      bloqueios.push(`Lote ${i.lote_id}: não consta no retrato do inventário.`);
      continue;
    }
    if (!q.ok) {
      bloqueios.push(`Lote ${i.lote_id}: quantidade/unidade inválida.`);
      continue;
    }
    const dimensao = await dimensaoDoLote(ctx, lote);
    if (q.dimensao !== dimensao) {
      bloqueios.push(
        `Lote ${i.lote_id}: unidade ${i.unidade} (${q.dimensao}) incompatível com o item (${dimensao ?? 'desconhecida'}); sem conversão implícita.`,
      );
      continue;
    }
    itens.push({
      id: crypto.randomUUID(),
      loteId: i.lote_id,
      milesimos: q.milesimos,
      saldoReferencia: lote.saldo_milesimos,
      versaoLoteReferencia: lote.versao,
      justificativa: i.justificativa ?? null,
      evidencia: i.evidencia ?? null,
      destino: i.destino ?? null,
    });
  }
  const dados = { inventarioId: invId, itens };
  return rascunho(ctx, {
    chave: 'inventario_contagem',
    actionType: 'inventario.contar',
    objetoTipo: 'inventario',
    objetoId: invId,
    expectedVersion: 0,
    antes: null,
    depois: { lotes_contados: itens.length },
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'inventario.contar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: ['Contagem registrada; o estoque só muda por movimento aprovado.'],
  });
}

export async function proporInventarioEncerramento(
  ctx: ContextoGuardiao,
  e: InventarioEncerramentoEntrada,
): Promise<R[]> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('propor_movimento_estoque');
  const invId = e.inventario_id ?? (await ctx.memoria.inventarioAberto())?.id ?? '';
  const inv = await ctx.memoria.inventario(invId);
  const bloqueios: string[] = [];
  if (!inv) bloqueios.push('Inventário inexistente nesta empresa.');
  else if (inv.estado !== 'aberto') bloqueios.push('Inventário já encerrado.');
  const base = inv ? await ctx.memoria.baseDoInventario(inv.id) : [];
  const contagens = inv ? await ctx.memoria.ultimasContagens(inv.id) : [];
  const saldos = new Map<string, { saldo: number; versao: number }>();
  for (const b of base) {
    const lote = await ctx.memoria.lote(b.lote_id);
    if (lote) saldos.set(b.lote_id, { saldo: lote.saldo_milesimos, versao: lote.versao });
  }
  const ap = apurarDivergencias(base, contagens, saldos);
  for (const d of ap.divergencias)
    if (!d.justificativa || !d.evidencia)
      bloqueios.push(
        `Lote ${d.loteId}: divergência sem justificativa e evidência; recontar informando as duas.`,
      );
  const movimentos: R[] = [];
  const dadosDiv: Record<string, unknown>[] = [];
  if (!bloqueios.length) {
    for (const d of ap.divergencias) {
      const lote = await ctx.memoria.lote(d.loteId);
      const dimensao = lote ? await dimensaoDoLote(ctx, lote) : null;
      const un = dimensao === 'volume' ? 'mL' : dimensao === 'unidade' ? 'un' : 'g';
      const quantidade = (Math.abs(d.diferenca) / 1000).toString(); // milésimos → g, mL ou un
      const mov = await proporMovimentoLote(
        ctx,
        {
          tipo: d.destino,
          lote_id: d.loteId,
          quantidade,
          unidade: un,
          evidencia: d.evidencia!,
          motivo: `Inventário ${invId}: ${d.justificativa!}`,
        },
        { inventarioId: invId, contagemId: d.contagemId, versaoLote: d.versaoLote },
      );
      movimentos.push(mov);
      const movId = (mov.efeitos[0]?.dados as { id?: string } | undefined)?.id ?? '';
      dadosDiv.push({ ...d, movimentoId: movId });
    }
  }
  const movimentosPorLote = new Map(dadosDiv.map((d) => [d.loteId, d.movimentoId]));
  const referenciasConferidas = [...ap.semDivergencia, ...ap.divergencias.map((d) => d.loteId)].map(
    (loteId) => ({
      loteId,
      versao: saldos.get(loteId)!.versao,
      movimentoId: movimentosPorLote.get(loteId) ?? null,
    }),
  );
  const dados = {
    inventarioId: invId,
    divergencias: dadosDiv,
    contagensConferidas: contagens.map((k) => k.id),
    referenciasConferidas,
  };
  const fechamento = rascunho(ctx, {
    chave: 'inventario_encerramento',
    actionType: 'inventario.encerrar',
    objetoTipo: 'inventario',
    objetoId: invId,
    expectedVersion: 0,
    antes: null,
    depois: {
      divergencias: ap.divergencias.length,
      sem_divergencia: ap.semDivergencia.length,
      nao_contados: ap.naoContados.length,
      movimentados_apos_abertura: ap.movimentadosAposAbertura.length,
    },
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'inventario.encerrar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      `${ap.naoContados.length} lote(s) não contados permanecem como registrados (nunca viram zero).`,
      ...(ap.movimentadosAposAbertura.length
        ? [
            `${ap.movimentadosAposAbertura.length} lote(s) com contagem desatualizada: recontar antes de ajustar.`,
          ]
        : []),
      'Cada divergência vira uma proposta de movimento própria; o estoque só muda após a sua aprovação.',
    ],
  });
  return [...movimentos, fechamento];
}
