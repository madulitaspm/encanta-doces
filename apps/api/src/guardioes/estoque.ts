import {
  avaliarLote,
  conhecido,
  derivarAlergenicos,
  desconhecido,
  normalizarNome,
  paraBase,
  selecionarLotesParaBaixa,
  type Lote,
} from '@encanta/domain';
import type {
  CompraEntrada,
  ConfirmacaoLoteEntrada,
  EstoqueInicialEntrada,
  EstornoEntrada,
  FornecedorEntrada,
  InsumoParametrosEntrada,
  LiberacaoReservaEntrada,
  MovimentoLoteEntrada,
  ProducaoPlanejadaEntrada,
  ProducaoRealizadaEntrada,
  ReservaEntrada,
} from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import type { InsumoDetalhe, LoteMemoria } from '../memoria/memoria';
import type { ContextoGuardiao } from './contexto';
import type { ItemCompraResolvido } from './financeiro';

/**
 * Guardião 3 — Produção e Estoque (Mestre das Receitas), Fase 02B.
 * Regras: G-03-03 (separar matéria-prima, embalagem, acabado, reservado, disponível, vencido,
 * descartado), G-03-04/G-03-11 (planejado não movimenta; só produção REAL baixa insumos e cria
 * lote), G-03-06 (validade comprovada, conservação, alergênicos; nada inventado), G-03-07
 * (perdas/descartes/ajustes; sem estoque negativo), G-03-12 (baixa uma única vez).
 * Ferramentas (inalteradas, + propor_fornecedor autorizada na Auditoria 008).
 */
type R = PropostaRascunho;

export function rascunho(
  ctx: ContextoGuardiao,
  base: Omit<R, 'saida' | 'agente' | 'ferramentas' | 'nivel' | 'individual'> & {
    premissas?: string[];
  },
): R {
  const { premissas, ...resto } = base;
  return {
    ...resto,
    agente: ctx.id,
    nivel: 'aprovacao',
    individual: false,
    saida: ctx.saida({
      actionType: base.actionType,
      objetoId: base.objetoId,
      expectedVersion: base.expectedVersion,
      mudancas: [
        { campo: base.objetoTipo, antes: base.antes ?? null, depois: base.depois ?? null },
      ],
      faltantes: base.faltantes,
      bloqueios: base.bloqueios,
      premissas: premissas ?? [],
    }),
    ferramentas: ctx.ferramentas(),
  };
}

/** Lote do banco → modelo do domínio (validade aplicável/conservação explícitas). */
export function loteDominio(l: LoteMemoria, disponivelMilesimos: number): Lote {
  return {
    id: l.id,
    itemId: l.insumo_id ?? l.produto_id ?? '',
    estado:
      l.estado === 'disponivel'
        ? 'disponivel'
        : l.estado === 'descartado'
          ? 'descartado'
          : l.estado === 'esgotado'
            ? 'esgotado'
            : 'bloqueado',
    validade:
      l.validade_status === 'confirmada' && l.validade
        ? conhecido(l.validade)
        : desconhecido('a confirmar'),
    // "Não aplicável" só vale com a classificação VIGENTE (embalagem); revogada → a confirmar.
    validadeAplicavel: !(l.validade_status === 'nao_aplicavel' && l.nao_aplicavel_vigente === 1),
    conservacao:
      l.conservacao_status === 'nao_aplicavel' && l.nao_aplicavel_vigente !== 1
        ? 'a_confirmar'
        : l.conservacao_status,
    saldoMilesimos: BigInt(Math.max(0, disponivelMilesimos)),
  };
}

/** Estados de segurança de um lote novo (nunca inventa validade nem conservação). */
function segurancaNovoLote(
  insumo: Pick<InsumoDetalhe, 'validade_aplicavel' | 'tipo'> | null,
  validade?: string,
  conservacaoAdequada?: boolean,
  conservacao?: string,
) {
  // Auditoria 009: "não aplicável" dispensa só a VALIDADE e só de embalagem classificada;
  // a conservação continua obrigatória (sem confirmação → a confirmar → bloqueado).
  const naoAplicavel =
    insumo?.tipo === 'embalagem' && insumo.validade_aplicavel === 'nao_aplicavel';
  const validadeStatus = naoAplicavel ? 'nao_aplicavel' : validade ? 'confirmada' : 'a_confirmar';
  const conservacaoStatus =
    conservacaoAdequada === undefined
      ? 'a_confirmar'
      : conservacaoAdequada
        ? 'adequada'
        : 'inadequada';
  const liberado =
    ['confirmada', 'nao_aplicavel'].includes(validadeStatus) &&
    ['adequada', 'nao_aplicavel'].includes(conservacaoStatus);
  return {
    validade: validadeStatus === 'confirmada' ? validade! : null,
    validadeStatus,
    conservacao: conservacao ?? null,
    conservacaoStatus,
    estado: liberado ? 'disponivel' : 'bloqueado',
    pendencias: [
      ...(validadeStatus === 'a_confirmar'
        ? ['validade a confirmar (lote bloqueado; nada é inventado)']
        : []),
      ...(conservacaoStatus === 'a_confirmar' ? ['conservação a confirmar (lote bloqueado)'] : []),
      ...(conservacaoStatus === 'inadequada' ? ['conservação INADEQUADA (lote bloqueado)'] : []),
    ],
  };
}

const alergenicosInsumo = (i: InsumoDetalhe) => ({
  insumoId: i.id,
  nome: i.nome,
  alergenicos: i.alergenicos ? (JSON.parse(i.alergenicos) as string[]) : null,
  qualidade: i.alergenicos_qualidade,
});

// ---------------- fornecedor ----------------
export async function resolverFornecedor(
  ctx: ContextoGuardiao,
  e: Pick<FornecedorEntrada, 'nome' | 'contato_oficial' | 'condicoes' | 'novo_confirmado'> & {
    id?: string | undefined;
  },
): Promise<{ id: string; chave: string | null; rascunho: R | null; bloqueio: string | null }> {
  const m = ctx.memoria;
  if (e.id) {
    const f = await m.fornecedorPorId(e.id);
    return f
      ? { id: f.id, chave: null, rascunho: null, bloqueio: null }
      : {
          id: e.id,
          chave: null,
          rascunho: null,
          bloqueio: 'Fornecedor informado não existe nesta empresa.',
        };
  }
  const existente = await m.fornecedorPorNome(e.nome);
  if (existente) return { id: existente.id, chave: null, rascunho: null, bloqueio: null };
  const semelhantes = e.novo_confirmado ? [] : await m.fornecedoresSemelhantes(e.nome);
  const id = crypto.randomUUID();
  if (semelhantes.length)
    return {
      id,
      chave: null,
      rascunho: null,
      bloqueio: `Fornecedor "${e.nome}" pode ser: ${semelhantes.map((s) => `${s.nome} (${s.id})`).join(', ')}. Informe fornecedor_id ou confirme novo.`,
    };
  ctx.usar('propor_fornecedor');
  const dados = {
    id,
    nome: e.nome,
    nomeNormalizado: normalizarNome(e.nome),
    contato: e.contato_oficial ?? null,
    condicoes: e.condicoes ?? null,
  };
  return {
    id,
    chave: 'fornecedor',
    bloqueio: null,
    rascunho: rascunho(ctx, {
      chave: 'fornecedor',
      actionType: 'fornecedor.criar',
      objetoTipo: 'fornecedor',
      objetoId: id,
      expectedVersion: 0,
      antes: null,
      depois: dados,
      bloqueios: [],
      faltantes: e.contato_oficial ? [] : ['contato oficial'],
      efeitos: [{ etapa: 1, tipo: 'fornecedor.criar', obrigatorio: true, dados }],
      dependencias: [],
    }),
  };
}

// ---------------- compra: itens e lotes de entrada ----------------
export async function resolverItensCompra(ctx: ContextoGuardiao, c: CompraEntrada) {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('converter_unidades');
  const bloqueios: string[] = [];
  const itens: (ItemCompraResolvido & {
    insumo: InsumoDetalhe;
    entrada: CompraEntrada['itens'][number];
  })[] = [];
  for (const [i, item] of c.itens.entries()) {
    const q = paraBase(item.quantidade, item.unidade);
    if (!q.ok) {
      bloqueios.push(`Item "${item.insumo}": quantidade/unidade inválida (${q.erro}).`);
      continue;
    }
    const base = item.insumo_id
      ? await ctx.memoria.insumoPorId(item.insumo_id)
      : await ctx.memoria.insumoPorNomeOuAlias(item.insumo);
    const insumo = base ? await ctx.memoria.insumoDetalhe(base.id) : null;
    if (!insumo) {
      bloqueios.push(
        `Item "${item.insumo}": insumo não cadastrado nesta empresa (cadastre-o via receita ou custo com novo_confirmado).`,
      );
      continue;
    }
    if (insumo.dimensao !== q.valor.dimensao) {
      bloqueios.push(
        `Item "${item.insumo}": unidade ${item.unidade} incompatível com ${insumo.nome} (${insumo.dimensao}).`,
      );
      continue;
    }
    itens.push({
      compraItemId: crypto.randomUUID(),
      insumoId: insumo.id,
      ordem: i + 1,
      q: Number(q.valor.milesimos),
      dimensao: insumo.dimensao,
      preco: item.preco_total_centavos,
      loteFornecedor: item.lote_fornecedor ?? null,
      insumo,
      entrada: item,
    });
  }
  return { itens, bloqueios };
}

export function proporLotesCompra(
  ctx: ContextoGuardiao,
  itens: Awaited<ReturnType<typeof resolverItensCompra>>['itens'],
  compraChave: string,
  compraId: string,
): R {
  ctx.usar('propor_movimento_estoque');
  const pendencias: string[] = [];
  const efeitos = itens.map((i) => {
    const seg = segurancaNovoLote(
      i.insumo,
      i.entrada.validade,
      i.entrada.conservacao_adequada,
      i.entrada.conservacao,
    );
    pendencias.push(...seg.pendencias.map((p) => `${i.insumo.nome}: ${p}`));
    const loteId = crypto.randomUUID();
    return {
      etapa: 1,
      tipo: 'lote.criar' as const,
      obrigatorio: true,
      dados: {
        id: loteId,
        itemTipo: 'insumo',
        insumoId: i.insumoId,
        origem: 'compra',
        compraItemId: i.compraItemId,
        validade: seg.validade,
        validadeStatus: seg.validadeStatus,
        conservacao: seg.conservacao,
        conservacaoStatus: seg.conservacaoStatus,
        alergenicos: derivarAlergenicos([alergenicosInsumo(i.insumo)]),
        estado: seg.estado,
        q: i.q,
        movimento: {
          id: crypto.randomUUID(),
          tipo: 'entrada_compra',
          refTipo: 'compra',
          refId: compraId,
        },
      },
    };
  });
  return rascunho(ctx, {
    chave: 'lotes_compra',
    actionType: 'estoque.entrada_compra',
    objetoTipo: 'compra',
    objetoId: compraId,
    expectedVersion: 0,
    antes: null,
    depois: {
      lotes: efeitos.map((e) => ({
        insumo: e.dados.insumoId,
        quantidade_milesimos: e.dados.q,
        estado: e.dados.estado,
        validade_status: e.dados.validadeStatus,
      })),
    },
    bloqueios: [],
    faltantes: pendencias,
    efeitos,
    dependencias: [{ chave: compraChave, inseparavel: true }],
    premissas: [
      'Lote sem validade ou conservação confirmadas entra BLOQUEADO (p.19 passo 03; Auditoria 008).',
    ],
  });
}

export async function proporEstoqueInicial(
  ctx: ContextoGuardiao,
  e: EstoqueInicialEntrada,
): Promise<R[]> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('converter_unidades');
  ctx.usar('propor_movimento_estoque');
  const bloqueios: string[] = [];
  const pendencias: string[] = [];
  const efeitos: R['efeitos'] = [];
  for (const item of e.itens) {
    const q = paraBase(item.quantidade, item.unidade);
    const base = item.insumo_id
      ? await ctx.memoria.insumoPorId(item.insumo_id)
      : await ctx.memoria.insumoPorNomeOuAlias(item.insumo);
    const insumo = base ? await ctx.memoria.insumoDetalhe(base.id) : null;
    if (!q.ok || !insumo || insumo.dimensao !== q.valor.dimensao) {
      bloqueios.push(`Item "${item.insumo}": insumo inexistente ou unidade incompatível.`);
      continue;
    }
    const seg = segurancaNovoLote(
      insumo,
      item.validade,
      item.conservacao_adequada,
      item.conservacao,
    );
    pendencias.push(...seg.pendencias.map((p) => `${insumo.nome}: ${p}`));
    const loteId = crypto.randomUUID();
    efeitos.push({
      etapa: 1,
      tipo: 'lote.criar',
      obrigatorio: true,
      dados: {
        id: loteId,
        itemTipo: 'insumo',
        insumoId: insumo.id,
        origem: 'ajuste',
        validade: seg.validade,
        validadeStatus: seg.validadeStatus,
        conservacao: seg.conservacao,
        conservacaoStatus: seg.conservacaoStatus,
        alergenicos: derivarAlergenicos([alergenicosInsumo(insumo)]),
        estado: seg.estado,
        q: Number(q.valor.milesimos),
        movimento: {
          id: crypto.randomUUID(),
          tipo: 'ajuste_positivo',
          evidencia: e.evidencia,
          refTipo: 'contagem',
          refId: ctx.meta.entradaId,
        },
      },
    });
  }
  const id = crypto.randomUUID();
  return [
    rascunho(ctx, {
      chave: 'estoque_inicial',
      actionType: 'estoque.contagem',
      objetoTipo: 'lote',
      objetoId: id,
      expectedVersion: 0,
      antes: null,
      depois: { lotes: efeitos.length, evidencia: e.evidencia },
      bloqueios,
      faltantes: pendencias,
      efeitos,
      dependencias: [],
    }),
  ];
}

// ---------------- movimentos: perda, descarte, ajuste, estorno ----------------
/** Dimensão do item do lote: a do insumo; produto acabado é contado em unidades. */
export async function dimensaoDoLote(ctx: ContextoGuardiao, l: LoteMemoria) {
  if (l.item_tipo === 'produto') return 'unidade' as const;
  return l.insumo_id ? ((await ctx.memoria.insumoDetalhe(l.insumo_id))?.dimensao ?? null) : null;
}

export async function proporMovimentoLote(
  ctx: ContextoGuardiao,
  e: MovimentoLoteEntrada,
  referenciaInventario?: { inventarioId: string; contagemId: string; versaoLote: number },
): Promise<R> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('aplicar_movimento_estoque');
  ctx.usar('propor_movimento_estoque');
  const l = await ctx.memoria.lote(e.lote_id);
  const q = paraBase(e.quantidade, e.unidade);
  const dimensao = l ? await dimensaoDoLote(ctx, l) : null;
  const bloqueios: string[] = [];
  if (!l) bloqueios.push('Lote inexistente nesta empresa.');
  else if (referenciaInventario && l.versao !== referenciaInventario.versaoLote)
    bloqueios.push('O estoque mudou após a apuração: recontar antes de propor o ajuste.');
  else if (!q.ok) bloqueios.push('Quantidade/unidade inválida.');
  // Auditoria 009: sem conversão implícita entre massa, volume e unidade.
  else if (q.valor.dimensao !== dimensao)
    bloqueios.push(
      `Unidade ${e.unidade} (${q.valor.dimensao}) incompatível com o item do lote (${dimensao ?? 'desconhecida'}); sem conversão implícita.`,
    );
  else if (l.estado === 'descartado')
    bloqueios.push('Lote já descartado: nenhum movimento é permitido.');
  else if (
    e.tipo !== 'ajuste_positivo' &&
    Number(q.valor.milesimos) > l.saldo_milesimos - l.reservado_milesimos
  )
    bloqueios.push(
      'Quantidade acima do DISPONÍVEL do lote (reservas de outros destinos não podem ser consumidas).',
    );
  const id = crypto.randomUUID();
  const qtd = q.ok ? Number(q.valor.milesimos) : 0;
  return rascunho(ctx, {
    chave: 'movimento',
    actionType: `estoque.${e.tipo}`,
    objetoTipo: 'lote',
    objetoId: e.lote_id,
    expectedVersion: l?.versao ?? 0,
    antes: l
      ? {
          saldo_milesimos: l.saldo_milesimos,
          reservado_milesimos: l.reservado_milesimos,
          estado: l.estado,
        }
      : null,
    depois: { tipo: e.tipo, quantidade_milesimos: qtd, motivo: e.motivo, evidencia: e.evidencia },
    bloqueios,
    faltantes: [],
    efeitos: [
      {
        etapa: 1,
        tipo: 'movimento.registrar',
        obrigatorio: true,
        dados: {
          id,
          loteId: e.lote_id,
          tipo: e.tipo,
          q: qtd,
          dimensao,
          versaoEsperada: l?.versao ?? null,
          evidencia: e.evidencia,
          motivo: e.motivo,
          ...(referenciaInventario ? { referenciaInventario } : {}),
        },
      },
    ],
    dependencias: [],
    premissas:
      e.tipo === 'descarte'
        ? [
            'Descarte não libera alimento; o lote zerado por descarte fica "descartado" definitivamente.',
          ]
        : [],
  });
}

const ESTORNAVEIS: Record<string, 'estorno_entrada' | 'estorno_saida'> = {
  entrada_compra: 'estorno_saida',
  ajuste_positivo: 'estorno_saida',
  ajuste_negativo: 'estorno_entrada',
};

export async function proporEstorno(ctx: ContextoGuardiao, e: EstornoEntrada): Promise<R> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('propor_movimento_estoque');
  const mv = await ctx.memoria.movimento(e.movimento_id);
  const bloqueios: string[] = [];
  const tipo = mv ? ESTORNAVEIS[mv.tipo] : undefined;
  if (!mv) bloqueios.push('Movimento inexistente nesta empresa.');
  else if (mv.estorno_de) bloqueios.push('Um estorno não pode ser estornado.');
  else if (!tipo)
    bloqueios.push(
      `Movimento "${mv.tipo}" não é estornável: perda, descarte e consumo não devolvem alimento ao estoque; use ajuste com evidência.`,
    );
  const lote = mv ? await ctx.memoria.lote(mv.lote_id) : null;
  if (
    tipo === 'estorno_saida' &&
    lote &&
    mv &&
    mv.quantidade_milesimos > lote.saldo_milesimos - lote.reservado_milesimos
  )
    bloqueios.push('Saldo disponível insuficiente para estornar esta entrada.');
  if (lote?.estado === 'descartado') bloqueios.push('Lote descartado: estorno não permitido.');
  const dimensao = lote ? await dimensaoDoLote(ctx, lote) : null;
  return rascunho(ctx, {
    chave: 'estorno',
    actionType: 'estoque.estorno',
    objetoTipo: 'movimento',
    objetoId: e.movimento_id,
    expectedVersion: 0,
    antes: mv,
    depois: { tipo, quantidade_milesimos: mv?.quantidade_milesimos ?? 0, evidencia: e.evidencia },
    bloqueios,
    faltantes: [],
    efeitos:
      mv && tipo
        ? [
            {
              etapa: 1,
              tipo: 'movimento.registrar',
              obrigatorio: true,
              dados: {
                id: crypto.randomUUID(),
                loteId: mv.lote_id,
                tipo,
                q: mv.quantidade_milesimos,
                dimensao,
                versaoEsperada: lote?.versao ?? null,
                evidencia: e.evidencia,
                motivo: e.motivo,
                estornoDe: mv.id,
              },
            },
          ]
        : [],
    dependencias: [],
    premissas: ['Estorno é movimento compensatório; o original permanece no histórico.'],
  });
}

// ---------------- validade, conservação e parâmetros do insumo ----------------
export async function proporConfirmacaoLote(
  ctx: ContextoGuardiao,
  e: ConfirmacaoLoteEntrada,
): Promise<R> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('avaliar_lote');
  ctx.usar('propor_lote_producao');
  const l = await ctx.memoria.lote(e.lote_id);
  const bloqueios: string[] = [];
  if (!l) bloqueios.push('Lote inexistente nesta empresa.');
  else if (l.estado === 'descartado') bloqueios.push('Lote descartado não pode ser liberado.');
  const insumo = l?.insumo_id ? await ctx.memoria.insumoDetalhe(l.insumo_id) : null;
  if (
    e.validade_nao_aplicavel &&
    (insumo?.tipo !== 'embalagem' || insumo.validade_aplicavel !== 'nao_aplicavel')
  )
    bloqueios.push(
      'Validade "não aplicável" exige EMBALAGEM com classificação explícita (insumo_parametros); nunca alimento.',
    );
  const validadeStatus = e.validade_nao_aplicavel
    ? 'nao_aplicavel'
    : e.validade
      ? 'confirmada'
      : 'a_confirmar';
  const dados = {
    confirmacaoId: crypto.randomUUID(),
    loteId: e.lote_id,
    versaoEsperada: l?.versao ?? 0,
    validade: e.validade ?? null,
    validadeStatus,
    conservacao: e.conservacao ?? null,
    conservacaoStatus: e.conservacao_adequada ? 'adequada' : 'inadequada',
    evidencia: e.evidencia,
  };
  return rascunho(ctx, {
    chave: 'confirmacao_lote',
    actionType: 'lote.confirmar',
    objetoTipo: 'lote',
    objetoId: e.lote_id,
    expectedVersion: l?.versao ?? 0,
    antes: l
      ? {
          validade: l.validade,
          validade_status: l.validade_status,
          conservacao_status: l.conservacao_status,
          estado: l.estado,
        }
      : null,
    depois: dados,
    bloqueios,
    faltantes: validadeStatus === 'a_confirmar' ? ['validade'] : [],
    efeitos: [{ etapa: 1, tipo: 'lote.confirmar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      'Correção de validade só com evidência e aprovação; histórico preservado (sem prorrogação automática).',
    ],
  });
}

export async function proporParametrosInsumo(
  ctx: ContextoGuardiao,
  e: InsumoParametrosEntrada,
): Promise<R> {
  ctx.usar('ler_receitas');
  ctx.usar('converter_unidades');
  ctx.usar('propor_receita_versao');
  const base = e.insumo_id
    ? await ctx.memoria.insumoPorId(e.insumo_id)
    : await ctx.memoria.insumoPorNomeOuAlias(e.insumo);
  const insumo = base ? await ctx.memoria.insumoDetalhe(base.id) : null;
  const bloqueios: string[] = [];
  let minimo: number | null = null;
  if (!insumo) bloqueios.push('Insumo inexistente nesta empresa.');
  else if (e.validade_aplicavel === 'nao_aplicavel' && insumo.tipo !== 'embalagem')
    bloqueios.push(
      'Validade "não aplicável" só para embalagem: alimento sempre tem validade obrigatória (Auditoria 009).',
    );
  if (e.estoque_minimo) {
    const q = paraBase(e.estoque_minimo.quantidade, e.estoque_minimo.unidade);
    if (!q.ok || (insumo && q.valor.dimensao !== insumo.dimensao))
      bloqueios.push('Estoque mínimo com unidade incompatível.');
    else minimo = Number(q.valor.milesimos);
  }
  const dados = {
    insumoId: insumo?.id ?? e.insumo_id ?? '',
    versaoEsperada: insumo?.versao ?? 0,
    validadeAplicavel: e.validade_aplicavel ?? null,
    estoqueMinimo: minimo,
    alergenicos: e.alergenicos ?? null,
    antes: insumo,
  };
  return rascunho(ctx, {
    chave: 'insumo_parametros',
    actionType: 'insumo.parametros',
    objetoTipo: 'insumo',
    objetoId: dados.insumoId,
    expectedVersion: dados.versaoEsperada,
    antes: insumo,
    depois: {
      validade_aplicavel: dados.validadeAplicavel,
      estoque_minimo_milesimos: minimo,
      alergenicos: dados.alergenicos,
    },
    bloqueios,
    faltantes: [],
    efeitos: [{ etapa: 1, tipo: 'insumo.parametros', obrigatorio: true, dados }],
    dependencias: [],
    premissas: ['Parâmetros de segurança só com confirmação da proprietária; nada é inferido.'],
  });
}

// ---------------- produção ----------------
export async function proporPlanejamento(
  ctx: ContextoGuardiao,
  e: ProducaoPlanejadaEntrada,
  hoje: string,
): Promise<R> {
  ctx.usar('ler_receitas');
  ctx.usar('ler_estoque_lotes');
  ctx.usar('calcular_rendimento');
  ctx.usar('propor_plano_producao');
  const m = ctx.memoria;
  const receita = await m.receitaPorId(e.receita_id);
  const bloqueios: string[] = [];
  if (!receita?.versao_vigente_id)
    bloqueios.push('Receita inexistente ou sem versão vigente nesta empresa.');
  const versao = receita?.versao_vigente_id ? await m.versao(receita.versao_vigente_id) : null;
  const necessidades: Record<string, unknown>[] = [];
  if (versao?.rendimento_unidades) {
    for (const i of await m.itensDaVersao(versao.id)) {
      const necessario = Math.ceil(
        (i.quantidade_milesimos * e.unidades) / versao.rendimento_unidades,
      );
      const disponivel = (await m.lotesDoInsumo(i.insumo_id))
        .filter(
          (l) =>
            avaliarLote(loteDominio(l, l.saldo_milesimos - l.reservado_milesimos), hoje)
              .podeReservar,
        )
        .reduce((t, l) => t + l.saldo_milesimos - l.reservado_milesimos, 0);
      necessidades.push({
        insumo: i.insumo_nome,
        necessario_estimado_milesimos: necessario,
        disponivel_liberado_milesimos: disponivel,
        falta_estimada: Math.max(0, necessario - disponivel),
      });
    }
  }
  const id = crypto.randomUUID();
  const dados = {
    id,
    receitaVersaoId: versao?.id ?? null,
    produtoId: receita?.produto_id ?? null,
    unidades: e.unidades,
    data: e.data,
  };
  return rascunho(ctx, {
    chave: 'producao_planejada',
    actionType: 'producao.planejar',
    objetoTipo: 'producao',
    objetoId: id,
    expectedVersion: 0,
    antes: null,
    depois: { ...dados, necessidades_estimadas: necessidades },
    bloqueios,
    faltantes:
      versao && !versao.rendimento_unidades
        ? ['rendimento da receita (necessidades não estimadas)']
        : [],
    efeitos: [{ etapa: 1, tipo: 'producao.planejar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      'Produção PLANEJADA não movimenta estoque nem confirma consumo (T-07); necessidades são ESTIMATIVAS.',
    ],
  });
}

export async function proporReserva(
  ctx: ContextoGuardiao,
  e: ReservaEntrada,
  hoje: string,
): Promise<R> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('avaliar_lote');
  ctx.usar('propor_movimento_estoque');
  const prod = await ctx.memoria.producao(e.producao_id);
  const bloqueios: string[] = [];
  if (prod?.estado !== 'planejada')
    bloqueios.push('Reserva só para produção PLANEJADA desta empresa.');
  const efeitos: R['efeitos'] = [];
  // Cada efeito guarda a versão do lote: o mesmo lote não pode aparecer duas vezes na reserva.
  if (new Set(e.itens.map((i) => i.lote_id)).size !== e.itens.length)
    bloqueios.push('Lote repetido na reserva: informe uma única quantidade por lote.');
  for (const it of e.itens) {
    const l = await ctx.memoria.lote(it.lote_id);
    const q = l?.insumo_id
      ? paraBase(
          it.quantidade,
          (await ctx.memoria.insumoDetalhe(l.insumo_id))?.dimensao === 'massa'
            ? 'g'
            : (await ctx.memoria.insumoDetalhe(l.insumo_id))?.dimensao === 'volume'
              ? 'mL'
              : 'un',
        )
      : null;
    if (!l || !q?.ok) {
      bloqueios.push(
        `Lote ${it.lote_id}: inexistente ou quantidade inválida (informe na unidade-base g/mL/un).`,
      );
      continue;
    }
    const livre = l.saldo_milesimos - l.reservado_milesimos;
    if (
      !avaliarLote(loteDominio(l, livre), hoje).podeReservar ||
      Number(q.valor.milesimos) > livre
    ) {
      bloqueios.push(`Lote ${l.id}: não liberado para uso alimentar ou sem disponível suficiente.`);
      continue;
    }
    efeitos.push({
      etapa: 1,
      tipo: 'reserva.criar',
      obrigatorio: true,
      dados: {
        id: crypto.randomUUID(),
        loteId: l.id,
        producaoId: e.producao_id,
        q: Number(q.valor.milesimos),
        versaoEsperada: l.versao,
        movimentoId: crypto.randomUUID(),
      },
    });
  }
  return rascunho(ctx, {
    chave: 'reserva',
    actionType: 'estoque.reserva',
    objetoTipo: 'producao',
    objetoId: e.producao_id,
    expectedVersion: prod?.versao ?? 0,
    antes: null,
    depois: { reservas: efeitos.length },
    bloqueios,
    faltantes: [],
    efeitos,
    dependencias: [],
  });
}

export async function proporLiberacaoReserva(
  ctx: ContextoGuardiao,
  e: LiberacaoReservaEntrada,
): Promise<R> {
  ctx.usar('ler_estoque_lotes');
  ctx.usar('propor_movimento_estoque');
  const r = await ctx.memoria.reserva(e.reserva_id);
  const bloqueios =
    r?.estado === 'ativa' ? [] : ['Reserva inexistente ou não ativa nesta empresa.'];
  return rascunho(ctx, {
    chave: 'liberacao',
    actionType: 'estoque.liberacao_reserva',
    objetoTipo: 'reserva',
    objetoId: e.reserva_id,
    expectedVersion: r?.versao ?? 0,
    antes: r,
    depois: { liberar_milesimos: r?.restante_milesimos ?? 0, motivo: e.motivo },
    bloqueios,
    faltantes: [],
    efeitos:
      r?.estado === 'ativa'
        ? [
            {
              etapa: 1,
              tipo: 'reserva.liberar',
              obrigatorio: true,
              dados: {
                reservaId: r.id,
                loteId: r.lote_id,
                restante: r.restante_milesimos,
                versaoEsperada: r.versao,
                movimentoId: crypto.randomUUID(),
                motivo: e.motivo,
              },
            },
          ]
        : [],
    dependencias: [],
  });
}

/**
 * Produção REALIZADA (G-03-11): consumo REAL por insumo com os lotes efetivamente usados.
 * Sem lotes informados, a seleção por validade mais próxima é SUGESTÃO: aprovar confirma que
 * foram esses os lotes usados; na execução nada é realocado (mudança → invalidação).
 */
export async function proporRealizacao(
  ctx: ContextoGuardiao,
  e: ProducaoRealizadaEntrada,
  hoje: string,
): Promise<R> {
  ctx.usar('ler_receitas');
  ctx.usar('ler_estoque_lotes');
  ctx.usar('avaliar_lote');
  ctx.usar('selecionar_lotes_baixa');
  ctx.usar('divergencia_rendimento');
  ctx.usar('propor_lote_producao');
  const m = ctx.memoria;
  const bloqueios: string[] = [];
  const premissas: string[] = [
    'Aprovar confirma o consumo REAL e os lotes efetivamente utilizados.',
  ];
  const plano = e.producao_id ? await m.producao(e.producao_id) : null;
  if (e.producao_id && plano?.estado !== 'planejada')
    bloqueios.push('Produção planejada inexistente ou não está "planejada".');
  const receita = e.receita_id ? await m.receitaPorId(e.receita_id) : null;
  const versaoId = plano?.receita_versao_id ?? receita?.versao_vigente_id ?? null;
  const versao = versaoId ? await m.versao(versaoId) : null;
  if (!versao) bloqueios.push('Receita/versão inexistente nesta empresa.');
  const receitaDaVersao = versao ? await m.receitaPorId(versao.receita_id) : null;
  const produtoId = plano?.produto_id ?? receitaDaVersao?.produto_id ?? null;
  if (!produtoId)
    bloqueios.push(
      'Receita sem produto do cardápio: vincule um produto antes de registrar o lote acabado.',
    );
  const reservas = plano ? await m.reservasAtivasDaProducao(plano.id) : [];
  const restanteReserva = new Map(reservas.map((r) => [r.id, r.restante_milesimos]));
  const consumos: {
    movimentoId: string;
    consumoId: string;
    loteId: string;
    insumoId: string;
    q: number;
    reservaId: string | null;
    loteVersao: number;
  }[] = [];
  const insumosUsados: InsumoDetalhe[] = [];
  for (const c of e.consumos) {
    const insumo = await m.insumoDetalhe(c.insumo_id);
    const q = paraBase(c.quantidade, c.unidade);
    if (!insumo || !q.ok || q.valor.dimensao !== insumo.dimensao) {
      bloqueios.push(`Consumo de ${c.insumo_id}: insumo inexistente ou unidade incompatível.`);
      continue;
    }
    insumosUsados.push(insumo);
    const total = Number(q.valor.milesimos);
    const lotes = await m.lotesDoInsumo(insumo.id);
    // Disponível para ESTA produção: livre + reservas próprias (nunca reservas alheias).
    const proprioPorLote = new Map<string, { reservaId: string; restante: number }>();
    for (const r of reservas)
      if (lotes.some((l) => l.id === r.lote_id))
        proprioPorLote.set(r.lote_id, {
          reservaId: r.id,
          restante: restanteReserva.get(r.id) ?? 0,
        });
    const usavel = (l: LoteMemoria) =>
      l.saldo_milesimos - l.reservado_milesimos + (proprioPorLote.get(l.id)?.restante ?? 0);
    let alocacao: { loteId: string; q: number }[] = [];
    if (c.lotes?.length) {
      for (const x of c.lotes) {
        const l = lotes.find((y) => y.id === x.lote_id);
        const qx = paraBase(
          x.quantidade,
          insumo.dimensao === 'massa' ? 'g' : insumo.dimensao === 'volume' ? 'mL' : 'un',
        );
        if (!l || !qx.ok) {
          bloqueios.push(
            `Lote ${x.lote_id} não pertence a ${insumo.nome} ou quantidade inválida (unidade-base).`,
          );
          continue;
        }
        alocacao.push({ loteId: l.id, q: Number(qx.valor.milesimos) });
      }
      if (alocacao.reduce((t, a) => t + a.q, 0) !== total)
        bloqueios.push(`${insumo.nome}: soma dos lotes ≠ consumo informado.`);
    } else {
      const sel = selecionarLotesParaBaixa(
        lotes.map((l) => loteDominio(l, usavel(l))),
        BigInt(total),
        hoje,
      );
      if (!sel.ok) {
        bloqueios.push(
          `${insumo.nome}: lotes liberados insuficientes para o consumo informado (vencido/a confirmar não conta).`,
        );
        continue;
      }
      alocacao = sel.valor.map((b) => ({ loteId: b.loteId, q: Number(b.quantidadeMilesimos) }));
      premissas.push(
        `${insumo.nome}: lotes SUGERIDOS por validade mais próxima (${alocacao.map((a) => a.loteId).join(', ')}) — confirme que foram os usados.`,
      );
    }
    for (const a of alocacao) {
      const l = lotes.find((y) => y.id === a.loteId)!;
      if (!avaliarLote(loteDominio(l, usavel(l)), hoje).podeOfertar || a.q > usavel(l)) {
        bloqueios.push(
          `Lote ${l.id} (${insumo.nome}): não liberado hoje (validade/conservação) ou quantidade acima do disponível.`,
        );
        continue;
      }
      const proprio = proprioPorLote.get(l.id);
      const daReserva = Math.min(a.q, proprio?.restante ?? 0);
      if (daReserva > 0 && proprio) {
        consumos.push({
          movimentoId: crypto.randomUUID(),
          consumoId: crypto.randomUUID(),
          loteId: l.id,
          insumoId: insumo.id,
          q: daReserva,
          reservaId: proprio.reservaId,
          loteVersao: l.versao,
        });
        proprio.restante -= daReserva;
        restanteReserva.set(proprio.reservaId, proprio.restante);
      }
      if (a.q - daReserva > 0)
        consumos.push({
          movimentoId: crypto.randomUUID(),
          consumoId: crypto.randomUUID(),
          loteId: l.id,
          insumoId: insumo.id,
          q: a.q - daReserva,
          reservaId: null,
          loteVersao: l.versao,
        });
    }
  }
  const seg = segurancaNovoLote(null, e.validade, e.conservacao_adequada, e.conservacao);
  const alergenicos = derivarAlergenicos(insumosUsados.map(alergenicosInsumo));
  if (alergenicos.incertos.length)
    premissas.push(
      'Alergênicos do lote INCERTOS: há insumos sem confirmação; contaminação cruzada não avaliada.',
    );
  const producaoId = plano?.id ?? crypto.randomUUID();
  const loteProduto = {
    id: crypto.randomUUID(),
    movimentoId: crypto.randomUUID(),
    q: e.unidades_produzidas * 1000,
    validade: seg.validade,
    validadeStatus: seg.validadeStatus,
    conservacao: seg.conservacao,
    conservacaoStatus: seg.conservacaoStatus,
    estado: seg.estado,
    alergenicos,
  };
  const consumidoPorReserva = new Map<string, number>();
  for (const k of consumos)
    if (k.reservaId)
      consumidoPorReserva.set(k.reservaId, (consumidoPorReserva.get(k.reservaId) ?? 0) + k.q);
  const divergencia =
    plano?.unidades_planejadas !== null && plano?.unidades_planejadas !== undefined
      ? e.unidades_produzidas - plano.unidades_planejadas
      : null;
  const dados = {
    producaoId,
    planejada: Boolean(plano),
    versaoEsperada: plano?.versao ?? 0,
    receitaVersaoId: versao?.id ?? null,
    produtoId,
    unidades: e.unidades_produzidas,
    perdas: e.perdas_unidades ?? null,
    evidencia: e.evidencia,
    dataFabricacao: e.data_fabricacao,
    consumos,
    reservas: reservas.map((r) => ({
      reservaId: r.id,
      loteId: r.lote_id,
      restante: r.restante_milesimos,
      versao: r.versao,
      consumido: consumidoPorReserva.get(r.id) ?? 0,
      liberacaoMovId: crypto.randomUUID(),
    })),
    loteProduto,
  };
  return rascunho(ctx, {
    chave: 'producao_realizada',
    actionType: 'producao.realizar',
    objetoTipo: 'producao',
    objetoId: producaoId,
    expectedVersion: plano?.versao ?? 0,
    antes: plano ? { estado: 'planejada', unidades_planejadas: plano.unidades_planejadas } : null,
    depois: {
      unidades_produzidas: e.unidades_produzidas,
      perdas: e.perdas_unidades ?? null,
      divergencia_rendimento_unidades: divergencia,
      consumos: consumos.map((k) => ({
        lote: k.loteId,
        insumo: k.insumoId,
        quantidade_milesimos: k.q,
        da_reserva: Boolean(k.reservaId),
      })),
      lote_produto: { estado: seg.estado, validade_status: seg.validadeStatus, alergenicos },
    },
    bloqueios,
    faltantes: seg.pendencias,
    efeitos: [{ etapa: 1, tipo: 'producao.realizar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      ...premissas,
      'Rendimento real e perdas registrados separadamente; a receita não muda automaticamente.',
    ],
  });
}
