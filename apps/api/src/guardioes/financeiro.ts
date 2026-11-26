import { chaveNFeValida } from '@encanta/domain';
import type { CompraEntrada } from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import { candidatosCompra, numeroNormalizado } from '../memoria/identidade-compra';
import type { ContextoGuardiao } from './contexto';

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
