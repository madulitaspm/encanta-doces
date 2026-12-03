import {
  avaliarMovimento,
  distribuirAlocacao,
  EFEITO_FINANCEIRO,
  normalizarIdentificador,
  normalizarNome,
  parcelasValidas,
  type TipoMovimentoFinanceiro,
} from '@encanta/domain';
import type {
  AporteRetiradaEntrada,
  ConciliacaoEntrada,
  ContaFinanceiraEntrada,
  EstornoFinanceiroEntrada,
  PagamentoEntrada,
  ParcelamentoCompraEntrada,
  RecebimentoEntrada,
  ReembolsoEntrada,
  RenegociacaoEntrada,
  SaldoInicialEntrada,
  TaxaEntrada,
  TituloEntrada,
  TransferenciaEntrada,
} from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import type { ContextoGuardiao } from './contexto';
import { montarRascunho } from './rascunho';

/**
 * Guardião 2 — Financeiro e Caixa, Fase 02C-2 (B1: somente empresarial). Registra uma
 * ocorrência econômica uma vez (G-02-02), concilia pagamento com compras já lançadas sem
 * duplicar despesa (G-02-03), separa aporte/retirada (G-02-04), distingue previsão e fato
 * (G-02-05) e mostra saldo desconhecido sem base confirmada (G-02-06). Não acessa bancos
 * (G-02-07). Ferramentas inalteradas: ler_financeiro, ler_vendas_pedidos,
 * avaliar_duplicidade_compra, avaliar_duplicidade_venda, propor_lancamento_financeiro.
 */
type R = PropostaRascunho;
type Alocacao = { id: string; parcelaId: string; valor: number };

function rascunhoFinanceiro(
  ctx: ContextoGuardiao,
  chave: string,
  actionType: string,
  objetoTipo: R['objetoTipo'],
  objetoId: string,
  x: {
    antes?: unknown;
    depois: unknown;
    bloqueios: string[];
    premissas?: string[];
    efeitos: R['efeitos'];
    dependencias?: R['dependencias'];
    expectedVersion?: number;
    calculos?: Record<string, unknown>;
  },
): R {
  ctx.usar('ler_financeiro');
  ctx.usar('propor_lancamento_financeiro');
  return montarRascunho(ctx, {
    chave,
    actionType,
    objetoTipo,
    objetoId,
    expectedVersion: x.expectedVersion ?? 0,
    antes: x.antes ?? null,
    depois: x.depois,
    bloqueios: x.bloqueios,
    faltantes: [],
    efeitos: x.bloqueios.length ? [] : x.efeitos,
    dependencias: x.dependencias ?? [],
    ...(x.premissas ? { premissas: x.premissas } : {}),
    ...(x.calculos ? { calculos: x.calculos } : {}),
  });
}

async function contaValida(ctx: ContextoGuardiao, id: string, bloqueios: string[]) {
  const c = await ctx.memoria.contaFinanceira(id);
  if (!c || c.ativa !== 1)
    bloqueios.push(
      'Conta empresarial inexistente ou inativa nesta empresa (B1: não há contas pessoais).',
    );
  return c;
}

export async function proporContaFinanceira(
  ctx: ContextoGuardiao,
  e: ContaFinanceiraEntrada,
): Promise<R> {
  const nomeNormalizado = normalizarNome(e.nome);
  const bloqueios = (await ctx.memoria.contaPorNome(nomeNormalizado))
    ? ['Já existe conta com este nome.']
    : [];
  const id = crypto.randomUUID();
  return rascunhoFinanceiro(ctx, 'conta', 'conta.registrar', 'conta', id, {
    depois: { nome: e.nome, tipo: e.tipo_conta, natureza: 'empresarial' },
    bloqueios,
    efeitos: [
      {
        etapa: 1,
        tipo: 'conta.criar',
        obrigatorio: true,
        dados: { id, nome: e.nome, nomeNormalizado, tipo: e.tipo_conta },
      },
    ],
    premissas: ['Somente conta EMPRESARIAL (B1); saldo desconhecido até saldo inicial confirmado.'],
  });
}

export async function proporSaldoInicial(
  ctx: ContextoGuardiao,
  e: SaldoInicialEntrada,
): Promise<R> {
  const bloqueios: string[] = [];
  await contaValida(ctx, e.conta_id, bloqueios);
  const vigente = await ctx.memoria.saldoInicialVigente(e.conta_id);
  // Auditoria 013: mesma data de referência → CORREÇÃO retroativa (substitui a linha ativa);
  // outra data → NOVA REFERÊNCIA (as anteriores continuam valendo para os períodos delas).
  const ativa = await ctx.memoria.saldoInicialAtivoNaReferencia(e.conta_id, e.data_referencia);
  const numero = (await ctx.memoria.ultimoNumeroSaldo(e.conta_id)) + 1;
  const ehVigente = !vigente || e.data_referencia >= vigente.data_referencia;
  const id = crypto.randomUUID();
  return rascunhoFinanceiro(ctx, 'saldo_inicial', 'lancamento.registrar', 'conta', e.conta_id, {
    antes: ativa ?? vigente,
    depois: {
      fronteira: e.data_referencia,
      valor_centavos: e.valor_centavos,
      numero,
      modo: ativa ? 'correcao' : 'nova_referencia',
    },
    bloqueios,
    efeitos: [
      {
        etapa: 1,
        tipo: 'saldo_inicial.definir',
        obrigatorio: true,
        dados: {
          id,
          contaId: e.conta_id,
          numero,
          dataReferencia: e.data_referencia,
          valor: e.valor_centavos,
          evidencia: e.evidencia,
          substituiId: ativa?.id ?? null,
          vigenteEsperadoId: vigente?.id ?? null,
          vigente: ehVigente,
        },
      },
    ],
    premissas: [
      `Fronteira: fim do dia ${e.data_referencia}. Movimentos até essa data já estão no saldo informado e NÃO são somados de novo.`,
      ativa
        ? `CORREÇÃO retroativa do saldo da referência ${e.data_referencia} (nº ${ativa.numero}); histórico preservado e períodos afetados revisados.`
        : `NOVA REFERÊNCIA de saldo em ${e.data_referencia}; referências anteriores continuam valendo para os períodos delas.`,
    ],
  });
}

/** Identidade (mesma regra da guarda): forte por identificador na conta; fraca por tipo + data + valor. */
async function identidade(
  ctx: ContextoGuardiao,
  tipo: string,
  contaId: string,
  data: string,
  valor: number,
  identificador: string | null,
  conhecidos: string[],
  bloqueios: string[],
) {
  ctx.usar(tipo === 'pagamento' ? 'avaliar_duplicidade_compra' : 'avaliar_duplicidade_venda');
  const existentes = await ctx.memoria.movimentosParaIdentidade(
    contaId,
    identificador,
    tipo,
    data,
    valor,
  );
  const av = avaliarMovimento(
    { contaId, tipo, dataCaixa: data, valorCentavos: valor, identificador },
    existentes.map((x) => ({
      id: x.id,
      contaId: x.conta_id,
      tipo: x.tipo,
      dataCaixa: x.data_caixa,
      valorCentavos: x.valor_centavos,
      identificador: x.identificador_externo,
    })),
  );
  if (av.resultado === 'duplicata_confirmada')
    bloqueios.push(
      `DUPLICATA: mesmo identificador já registrado nesta conta (${av.referencias.join(', ')}).`,
    );
  else if (av.resultado === 'candidata_duplicata') {
    const novos = av.referencias.filter((r) => !conhecidos.includes(r));
    if (novos.length)
      bloqueios.push(
        `MOVIMENTO_A_CONFIRMAR: semelhante a ${novos.join(', ')}. Se for distinto, corrija com identidade { tipo: "distinta", movimentos_conhecidos }.`,
      );
  }
  return av;
}

/** Alocações explícitas: natureza compatível, título aberto, sem exceder o aberto da parcela. */
async function validarAlocacoes(
  ctx: ContextoGuardiao,
  tipo: TipoMovimentoFinanceiro,
  pedidas: readonly { parcela_id: string; valor_centavos: number }[],
  bloqueios: string[],
): Promise<Alocacao[]> {
  const natureza = EFEITO_FINANCEIRO[tipo].naturezaAlocavel;
  const r: Alocacao[] = [];
  for (const a of pedidas) {
    const p = await ctx.memoria.parcelaDetalhe(a.parcela_id);
    if (!p) bloqueios.push(`Parcela ${a.parcela_id} inexistente nesta empresa.`);
    else if (p.natureza !== natureza)
      bloqueios.push(`Parcela ${p.id} é a ${p.natureza}: incompatível com ${tipo}.`);
    else if (p.titulo_estado !== 'aberto')
      bloqueios.push(`Título da parcela ${p.id} não está aberto.`);
    else if (a.valor_centavos > p.liquido_centavos - p.alocado_centavos)
      bloqueios.push(
        `Parcela ${p.id}: valor acima do aberto (${p.liquido_centavos - p.alocado_centavos}); excedente exige decisão.`,
      );
    else r.push({ id: crypto.randomUUID(), parcelaId: p.id, valor: a.valor_centavos });
  }
  return r;
}

async function alocarNoTitulo(ctx: ContextoGuardiao, tituloId: string, valor: number) {
  const parcelas = await ctx.memoria.parcelasDoTitulo(tituloId);
  const d = distribuirAlocacao(
    parcelas.map((p) => ({ id: p.id, abertoCentavos: p.liquido_centavos - p.alocado_centavos })),
    valor,
  );
  return {
    alocacoes: d.alocacoes.map((a) => ({
      id: crypto.randomUUID(),
      parcelaId: a.parcelaId,
      valor: a.valorCentavos,
    })),
    naoAlocado: d.naoAlocado,
  };
}

type EntradaMovimento =
  | RecebimentoEntrada
  | PagamentoEntrada
  | AporteRetiradaEntrada
  | TaxaEntrada
  | ReembolsoEntrada;

export async function proporMovimento(ctx: ContextoGuardiao, e: EntradaMovimento): Promise<R> {
  ctx.usar('ler_vendas_pedidos');
  const tipo = e.tipo as TipoMovimentoFinanceiro;
  const bloqueios: string[] = [];
  const premissas: string[] = [];
  await contaValida(ctx, e.conta_id, bloqueios);
  const identificador = normalizarIdentificador(e.identificador);
  const conhecidos = e.identidade?.movimentos_conhecidos ?? [];
  await identidade(
    ctx,
    tipo,
    e.conta_id,
    e.data,
    e.valor_centavos,
    identificador,
    conhecidos,
    bloqueios,
  );
  let alocacoes: Alocacao[] = [];
  let contraparte: string | null = null;
  let referenciaMovimentoId: string | null = null;
  let pedidoReembolso: string | null = null;
  let naoAlocado = 0;
  if (e.tipo === 'recebimento' || e.tipo === 'pagamento') {
    contraparte = e.contraparte ?? (e.tipo === 'recebimento' ? 'cliente' : 'fornecedor');
    if (e.alocar) alocacoes = await validarAlocacoes(ctx, tipo, e.alocar, bloqueios);
    if (e.tipo === 'recebimento' && e.pedido_id) {
      const t = await ctx.memoria.tituloDaOrigem('pedido', e.pedido_id, 'receber');
      if (!t || t.estado !== 'aberto')
        bloqueios.push('Pedido sem compromisso a receber aberto nesta empresa.');
      else {
        const r = await alocarNoTitulo(ctx, t.id, e.valor_centavos);
        alocacoes = r.alocacoes;
        naoAlocado = r.naoAlocado;
      }
    }
    if (e.tipo === 'pagamento' && e.compras) {
      for (const cp of e.compras) {
        const t = await ctx.memoria.tituloDaOrigem('compra', cp.compra_id, 'pagar');
        if (!t || t.estado !== 'aberto') {
          bloqueios.push(
            `Compra ${cp.compra_id} sem título a pagar aberto: registre o parcelamento da compra (nenhuma despesa nova é criada).`,
          );
          continue;
        }
        const r = await alocarNoTitulo(ctx, t.id, cp.valor_centavos);
        if (r.naoAlocado)
          bloqueios.push(`Compra ${cp.compra_id}: valor acima do aberto do título.`);
        alocacoes.push(...r.alocacoes);
      }
      if (e.compras.reduce((t, x) => t + x.valor_centavos, 0) > e.valor_centavos)
        bloqueios.push('Soma das compras acima do valor do pagamento.');
    }
    const alocado = alocacoes.reduce((t, a) => t + a.valor, 0);
    if (alocado > e.valor_centavos) bloqueios.push('Alocações acima do valor do movimento.');
    naoAlocado = Math.max(naoAlocado, e.valor_centavos - alocado);
    if (naoAlocado > 0)
      premissas.push(
        e.tipo === 'recebimento'
          ? `Valor NÃO alocado de ${naoAlocado} centavos: adiantamento sem compromisso ou EXCEDENTE — crédito/reembolso exige decisão.`
          : `Valor NÃO alocado de ${naoAlocado} centavos: concilie com títulos (nenhuma despesa é presumida).`,
      );
  } else if (e.tipo === 'aporte' || e.tipo === 'retirada') {
    contraparte = 'proprietaria';
    premissas.push(
      `${e.tipo === 'aporte' ? 'Aporte' : 'Retirada'} da proprietária: fora de faturamento e de despesa operacional (B1; G-02-04).`,
    );
  } else if (e.tipo === 'taxa') {
    contraparte = 'terceiro';
    if (e.movimento_id) {
      const ref = await ctx.memoria.movimentoFinanceiro(e.movimento_id);
      if (!ref) bloqueios.push('Movimento de referência da taxa inexistente.');
      else referenciaMovimentoId = ref.id;
    }
    premissas.push('Taxa registrada como INFORMADA; nenhuma taxa é presumida.');
  } else if (e.tipo === 'reembolso') {
    contraparte = 'cliente';
    // Reembolso só com excedente apurado (recebido acima do devido após devolução/cancelamento).
    const t = await ctx.memoria.tituloDaOrigem('pedido', e.pedido_id, 'receber');
    const parcelas = t ? await ctx.memoria.parcelasDoTitulo(t.id) : [];
    const jaReembolsado = await ctx.memoria.totalReembolsadoDoPedido(e.pedido_id);
    pedidoReembolso = e.pedido_id;
    const excedente =
      parcelas.reduce((s, p) => s + p.alocado_centavos - p.liquido_centavos, 0) - jaReembolsado;
    if (!t) bloqueios.push('Pedido sem compromisso a receber nesta empresa.');
    else if (excedente < e.valor_centavos)
      bloqueios.push(
        `Reembolso acima do excedente apurado do pedido (${Math.max(0, excedente)} centavos, já descontados ${jaReembolsado} reembolsados).`,
      );
    premissas.push(
      'Reembolso por decisão explícita da proprietária; o faturamento já foi compensado pela devolução.',
    );
  }
  const id = crypto.randomUUID();
  const dados = {
    id,
    contaId: e.conta_id,
    tipo,
    dataCaixa: e.data,
    valor: e.valor_centavos,
    meio: e.meio ?? null,
    identificador,
    contraparte,
    descricao: e.descricao ?? null,
    referenciaMovimentoId,
    evidencia: e.evidencia,
    entradaId: ctx.meta.entradaId,
    conhecidos,
    alocacoes,
    pedidoReembolso,
  };
  return rascunhoFinanceiro(ctx, 'movimento', `lancamento.${tipo}`, 'movimento_financeiro', id, {
    depois: {
      tipo,
      valor_centavos: e.valor_centavos,
      data_caixa: e.data,
      alocado_centavos: alocacoes.reduce((t, a) => t + a.valor, 0),
      nao_alocado_centavos: naoAlocado,
      afeta_resultado: EFEITO_FINANCEIRO[tipo].afetaResultado,
    },
    bloqueios,
    premissas: ['Fato de caixa CONFIRMADO com evidência; não é faturamento (Q9).', ...premissas],
    efeitos: [{ etapa: 1, tipo: 'movimento_financeiro.registrar', obrigatorio: true, dados }],
  });
}

export async function proporTransferencia(
  ctx: ContextoGuardiao,
  e: TransferenciaEntrada,
): Promise<R> {
  const bloqueios: string[] = [];
  await contaValida(ctx, e.conta_origem_id, bloqueios);
  await contaValida(ctx, e.conta_destino_id, bloqueios);
  const identificador = normalizarIdentificador(e.identificador);
  await identidade(
    ctx,
    'transferencia_saida',
    e.conta_origem_id,
    e.data,
    e.valor_centavos,
    identificador,
    [],
    bloqueios,
  );
  const saidaId = crypto.randomUUID();
  return rascunhoFinanceiro(
    ctx,
    'transferencia',
    'lancamento.transferencia',
    'movimento_financeiro',
    saidaId,
    {
      depois: {
        de: e.conta_origem_id,
        para: e.conta_destino_id,
        valor_centavos: e.valor_centavos,
        resultado: 'neutro',
      },
      bloqueios,
      premissas: [
        'Transferência entre contas PRÓPRIAS: dois lados atômicos, sem receita nem despesa.',
      ],
      efeitos: [
        {
          etapa: 1,
          tipo: 'transferencia.registrar',
          obrigatorio: true,
          dados: {
            saidaId,
            entradaMovId: crypto.randomUUID(),
            contaOrigem: e.conta_origem_id,
            contaDestino: e.conta_destino_id,
            dataCaixa: e.data,
            valor: e.valor_centavos,
            evidencia: e.evidencia,
            descricao: e.descricao ?? null,
            identificador,
            entradaId: ctx.meta.entradaId,
            conhecidos: [],
          },
        },
      ],
    },
  );
}

export async function proporConciliacao(ctx: ContextoGuardiao, e: ConciliacaoEntrada): Promise<R> {
  const bloqueios: string[] = [];
  const mv = await ctx.memoria.movimentoFinanceiro(e.movimento_id);
  let alocacoes: Alocacao[] = [];
  if (!mv) bloqueios.push('Movimento inexistente nesta empresa.');
  else if (mv.estornado) bloqueios.push('Movimento estornado não pode ser conciliado.');
  else if (!['recebimento', 'pagamento'].includes(mv.tipo))
    bloqueios.push(`Movimento "${mv.tipo}" não é alocável a títulos.`);
  else {
    alocacoes = await validarAlocacoes(
      ctx,
      mv.tipo as TipoMovimentoFinanceiro,
      e.alocar,
      bloqueios,
    );
    if (alocacoes.reduce((t, a) => t + a.valor, 0) > mv.valor_centavos - mv.alocado_centavos)
      bloqueios.push('Alocação acima do saldo não alocado do movimento (sem dupla utilização).');
  }
  return rascunhoFinanceiro(
    ctx,
    'conciliacao',
    'conciliacao.registrar',
    'movimento_financeiro',
    e.movimento_id,
    {
      antes: mv ? { alocado_centavos: mv.alocado_centavos } : null,
      depois: {
        alocacoes: alocacoes.length,
        valor_centavos: alocacoes.reduce((t, a) => t + a.valor, 0),
      },
      bloqueios,
      efeitos: [
        {
          etapa: 1,
          tipo: 'alocacao.registrar',
          obrigatorio: true,
          dados: { movimentoId: e.movimento_id, alocacoes },
        },
      ],
    },
  );
}

/** Estorno compensatório: movimento (e seu par de transferência) + alocações vivas, atômicos. */
export async function proporEstornoFinanceiro(
  ctx: ContextoGuardiao,
  e: EstornoFinanceiroEntrada,
  hoje: string,
): Promise<R> {
  const bloqueios: string[] = [];
  const mv = await ctx.memoria.movimentoFinanceiro(e.movimento_id);
  if (!mv) bloqueios.push('Movimento inexistente nesta empresa.');
  else if (mv.tipo === 'estorno') bloqueios.push('Um estorno não pode ser estornado.');
  else if (mv.estornado) bloqueios.push('Movimento já estornado.');
  const par = mv?.transferencia_par_id
    ? await ctx.memoria.movimentoFinanceiro(mv.transferencia_par_id)
    : null;
  if (par?.estornado) bloqueios.push('O outro lado da transferência já foi estornado.');
  if (mv && (e.data ?? hoje) < mv.data_caixa)
    bloqueios.push('Estorno não pode ser anterior ao movimento original.');
  if ((e.data ?? hoje) > hoje) bloqueios.push('Data de estorno futura.');
  const originais = [mv, par].filter((x): x is NonNullable<typeof x> => Boolean(x));
  const estornos = originais.map((o) => ({
    id: crypto.randomUUID(),
    originalId: o.id,
    contaId: o.conta_id,
    valor: o.valor_centavos,
    delta: o.delta_centavos,
    dataCaixa: e.data ?? hoje,
    alocadoEsperado: o.alocado_centavos,
  }));
  const alocacoesEstorno = [];
  for (const o of originais)
    for (const a of await ctx.memoria.alocacoesVivasDoMovimento(o.id))
      alocacoesEstorno.push({
        id: crypto.randomUUID(),
        alocacaoId: a.id,
        movimentoId: o.id,
        parcelaId: a.parcela_id,
        valor: a.valor_centavos,
      });
  return rascunhoFinanceiro(
    ctx,
    'estorno_financeiro',
    'estorno.registrar',
    'movimento_financeiro',
    e.movimento_id,
    {
      antes: mv,
      depois: {
        movimentos_estornados: estornos.length,
        alocacoes_compensadas: alocacoesEstorno.length,
        saldo_devido_reaberto_centavos: alocacoesEstorno.reduce((t, a) => t + a.valor, 0),
      },
      bloqueios,
      premissas: [
        'Estorno por fato compensatório: o original permanece; o saldo devido das parcelas é reaberto.',
      ],
      efeitos: [
        {
          etapa: 1,
          tipo: 'movimento_financeiro.estornar',
          obrigatorio: true,
          dados: {
            estornos,
            alocacoesEstorno,
            evidencia: e.evidencia,
            motivo: e.motivo,
            entradaId: ctx.meta.entradaId,
          },
        },
      ],
    },
  );
}

function parcelasDados(
  parcelas: readonly { vencimento: string; valor_centavos: number }[],
  inicio = 1,
) {
  return parcelas.map((p, k) => ({
    id: crypto.randomUUID(),
    numero: inicio + k,
    vencimento: p.vencimento,
    valor: p.valor_centavos,
  }));
}

export async function proporTitulo(ctx: ContextoGuardiao, e: TituloEntrada): Promise<R> {
  const total = e.parcelas.reduce((t, p) => t + p.valor_centavos, 0);
  const id = crypto.randomUUID();
  const dados = {
    id,
    natureza: e.natureza,
    origemTipo: e.natureza === 'pagar' ? 'despesa' : 'outro',
    origemId: id,
    competencia: e.competencia,
    descricao: e.descricao,
    categoria: e.categoria ?? 'a_classificar',
    contraparte: e.contraparte ?? null,
    valor: total,
    parcelas: parcelasDados(e.parcelas),
  };
  return rascunhoFinanceiro(ctx, 'titulo', 'parcela.registrar', 'titulo', id, {
    depois: { ...dados, caixa: false },
    bloqueios: Number.isSafeInteger(total) ? [] : ['Total fora do limite seguro.'],
    premissas: [
      'Compromisso (previsão), não fato de caixa: só pagamento/recebimento confirmado movimenta o caixa (G-02-05).',
    ],
    efeitos: [{ etapa: 1, tipo: 'titulo.criar', obrigatorio: true, dados }],
  });
}

/** T-04: a compra (02B) vira UM título a pagar; fatura/Pix são alocações, nunca despesa nova. */
export async function proporParcelamentoCompra(
  ctx: ContextoGuardiao,
  e: ParcelamentoCompraEntrada,
): Promise<R> {
  const bloqueios: string[] = [];
  const compra = await ctx.memoria.compraTotal(e.compra_id);
  if (!compra) bloqueios.push('Compra inexistente nesta empresa.');
  else if (await ctx.memoria.tituloDaOrigem('compra', compra.id, 'pagar'))
    bloqueios.push('Compra já tem título a pagar: não duplicar a obrigação (T-04).');
  else if (
    !parcelasValidas(
      e.parcelas.map((p) => ({ vencimento: p.vencimento, valorCentavos: p.valor_centavos })),
      compra.total_centavos,
    )
  )
    bloqueios.push(`Parcelas não somam o total da compra (${compra.total_centavos} centavos).`);
  const id = crypto.randomUUID();
  const dados = {
    id,
    natureza: 'pagar',
    origemTipo: 'compra',
    origemId: e.compra_id,
    competencia: compra?.data_compra ?? '0000-00-00',
    descricao: `Compra ${e.compra_id}`,
    categoria: 'compra_estoque',
    contraparte: null,
    valor: compra?.total_centavos ?? 0,
    parcelas: parcelasDados(e.parcelas),
  };
  return rascunhoFinanceiro(ctx, 'titulo_compra', 'parcela.registrar', 'titulo', id, {
    depois: { ...dados, despesa_nova: false },
    bloqueios,
    premissas: [
      'Compra de estoque não é automaticamente custo dos produtos vendidos (Q7 pendente).',
    ],
    efeitos: [{ etapa: 1, tipo: 'titulo.criar', obrigatorio: true, dados }],
  });
}

/** Renegociação: parcelas em aberto reduzidas ao já alocado e novo cronograma; total preservado. */
export async function proporRenegociacao(
  ctx: ContextoGuardiao,
  e: RenegociacaoEntrada,
  hoje: string,
): Promise<R> {
  const bloqueios: string[] = [];
  const t = await ctx.memoria.titulo(e.titulo_id);
  if (!t || t.estado !== 'aberto')
    bloqueios.push('Título inexistente ou não aberto nesta empresa.');
  const parcelas = t ? await ctx.memoria.parcelasDoTitulo(t.id) : [];
  const aberto = parcelas.reduce((s, p) => s + p.liquido_centavos - p.alocado_centavos, 0);
  const novoTotal = e.parcelas.reduce((s, p) => s + p.valor_centavos, 0);
  if (t && novoTotal !== aberto)
    bloqueios.push(
      `Novo cronograma (${novoTotal}) ≠ saldo em aberto (${aberto}): renegociar não cria nem perdoa dívida (desconto exige decisão própria).`,
    );
  const ajustes = parcelas
    .filter((p) => p.liquido_centavos - p.alocado_centavos > 0)
    .map((p) => ({
      id: crypto.randomUUID(),
      parcelaId: p.id,
      valor: -(p.liquido_centavos - p.alocado_centavos),
      liquidoEsperado: p.liquido_centavos,
    }));
  const totalEsperado = parcelas.reduce((s, p) => s + p.liquido_centavos, 0);
  const inicio = parcelas.reduce((m, p) => Math.max(m, p.numero), 0) + 1;
  return rascunhoFinanceiro(ctx, 'renegociacao', 'parcela.renegociar', 'titulo', e.titulo_id, {
    antes: {
      parcelas: parcelas.map((p) => ({
        numero: p.numero,
        liquido: p.liquido_centavos,
        alocado: p.alocado_centavos,
      })),
    },
    depois: { novas: e.parcelas, motivo: e.motivo },
    bloqueios,
    expectedVersion: t?.versao ?? 0,
    premissas: ['Histórico preservado: parcelas antigas permanecem com ajuste compensatório.'],
    efeitos: [
      {
        etapa: 1,
        tipo: 'titulo.renegociar',
        obrigatorio: true,
        dados: {
          tituloId: e.titulo_id,
          dataEfetiva: hoje,
          ajustes,
          novas: parcelasDados(e.parcelas, inicio),
          motivo: e.motivo,
          totalEsperado,
        },
      },
    ],
  });
}
