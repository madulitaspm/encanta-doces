import { AcessoNegadoError } from '../memoria/memoria';
import {
  avaliarPreco,
  fracao,
  normalizarNome,
  paraBase,
  POLITICA_PROVISORIA,
} from '@encanta/domain';
import type {
  ParametrosEntrada,
  ReceitaComposicaoEntrada,
  PrecoInsumoEntrada,
  PrecoProdutoEntrada,
  ReceitaEntrada,
} from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import { calcularFicha, type FichaCalculada, type VersaoCalculavel } from '../fichas/calculo';
import type { ContextoGuardiao } from './contexto';
import { montarRascunho } from './rascunho';
import type { ProdutoResolvido } from './producao';

/**
 * Guardião 1 — Precificação e Margem (Alquimista do Lucro). Na Fase 02A:
 * ficha técnica (G-01-04, G-01-11), custos de insumos com data e fornecedor (G-01-03),
 * parâmetros de custo, vínculo receita↔produto do cardápio e preço com decisão INDIVIDUAL
 * (nunca alterado automaticamente — G-01-07; Auditoria 005). Custo ausente nunca é zero
 * (G-01-02); ficha no máximo provisória enquanto Q7 estiver pendente.
 */
export async function resolverProduto(
  ctx: ContextoGuardiao,
  produto: ReceitaEntrada['produto'],
): Promise<{
  resolvido: ProdutoResolvido | null;
  rascunho: PropostaRascunho | null;
  versao: number;
}> {
  if (!produto) return { resolvido: null, rascunho: null, versao: 0 };
  ctx.usar('ler_cardapio');
  let existente: { id: string; nome: string; versao: number } | null;
  try {
    existente = await ctx.memoria.produtoPorNome(produto.nome);
  } catch (e) {
    // C1: no contexto de um perfil sem acesso ao cardápio (Produção), o produto NÃO é resolvido
    // aqui; a receita segue sem vínculo e a proprietária confirma o produto. Nenhuma exceção de
    // leitura do cardápio foi autorizada.
    if (e instanceof AcessoNegadoError) return { resolvido: null, rascunho: null, versao: 0 };
    throw e;
  }
  if (existente)
    return {
      resolvido: { id: existente.id, chave: null },
      rascunho: null,
      versao: existente.versao,
    };
  ctx.usar('propor_ficha_tecnica');
  const id = crypto.randomUUID();
  const chave = 'produto';
  return {
    resolvido: { id, chave },
    versao: 1,
    rascunho: {
      chave,
      agente: 'precificacao',
      actionType: 'produto.criar',
      nivel: 'aprovacao',
      individual: false,
      objetoTipo: 'produto',
      objetoId: id,
      expectedVersion: 0,
      saida: ctx.saida({
        actionType: 'produto.criar',
        objetoId: id,
        expectedVersion: 0,
        mudancas: [{ campo: 'produto', antes: null, depois: produto }],
      }),
      antes: null,
      depois: produto,
      bloqueios: [],
      faltantes: [],
      efeitos: [
        {
          etapa: 1,
          tipo: 'produto.criar',
          obrigatorio: true,
          dados: {
            id,
            nome: produto.nome,
            nomeNormalizado: normalizarNome(produto.nome),
            sabor: produto.sabor ?? null,
            categoria: produto.categoria ?? null,
          },
        },
      ],
      dependencias: [],
      ferramentas: ctx.ferramentas(),
    },
  };
}

/** Primeira ficha (ou ficha da nova versão): acompanha a aprovação da receita (inseparável). */
export async function proporFicha(
  ctx: ContextoGuardiao,
  receitaChave: string,
  receitaId: string,
  versaoId: string,
  versao: VersaoCalculavel,
  expectedVersion: number,
): Promise<{ rascunho: PropostaRascunho; ficha: FichaCalculada }> {
  ctx.usar('ler_custos_insumos');
  ctx.usar('calcular_custo_receita');
  ctx.usar('propor_ficha_tecnica');
  const ficha = await calcularFicha(ctx.memoria, { ...versao, receitaId });
  const id = crypto.randomUUID();
  const calculos = {
    status: ficha.status,
    custo_total_centavos: ficha.totalCentavos,
    custo_unitario_centavos: ficha.unitarioCentavos,
    margem: ficha.unitarioCentavos === null ? 'desconhecida' : 'ver proposta de preço',
  };
  return {
    ficha,
    rascunho: {
      chave: 'ficha',
      agente: 'precificacao',
      actionType: 'ficha_tecnica.salvar',
      nivel: 'aprovacao',
      individual: false,
      objetoTipo: 'receita',
      objetoId: receitaId,
      expectedVersion,
      saida: ctx.saida({
        actionType: 'ficha_tecnica.salvar',
        objetoId: receitaId,
        expectedVersion,
        mudancas: [{ campo: 'ficha_tecnica', antes: null, depois: calculos }],
        calculos,
        faltantes: ficha.faltantes,
        premissas: ficha.premissas,
      }),
      antes: null,
      depois: { ...calculos, faltantes: ficha.faltantes, premissas: ficha.premissas },
      bloqueios: [],
      faltantes: ficha.faltantes,
      efeitos: [
        { etapa: 1, tipo: 'ficha.registrar', obrigatorio: true, dados: { id, versaoId, ...ficha } },
      ],
      dependencias: [{ chave: receitaChave, inseparavel: true }],
      ferramentas: ctx.ferramentas(),
    },
  };
}

/**
 * Alteração de preço de venda: SEMPRE proposta individual (Auditoria 005, decisão 2),
 * separável ("manter preço" exclui só este efeito). Nunca automática.
 */
export async function proporPreco(
  ctx: ContextoGuardiao,
  produtoId: string,
  produtoChave: string | null,
  produtoVersao: number,
  precoCentavos: number,
  ficha: FichaCalculada | null,
): Promise<PropostaRascunho> {
  ctx.usar('ler_cardapio');
  ctx.usar('avaliar_preco');
  ctx.usar('propor_ficha_tecnica');
  const atual = produtoChave ? null : await ctx.memoria.precoVigenteProduto(produtoId);
  const parametros = await ctx.memoria.parametrosVigentes();
  const premissas: string[] = [];
  let calculos: Record<string, unknown> = { margem: 'desconhecida' };
  if (
    ficha?.unitarioExato &&
    parametros?.taxa_percentual_pb !== null &&
    parametros?.taxa_percentual_pb !== undefined &&
    parametros.tarifa_fixa_centavos !== null
  ) {
    const [n, d] = ficha.unitarioExato.split('/') as [string, string];
    const a = avaliarPreco(
      precoCentavos,
      {
        custoUnitario: fracao(BigInt(n), BigInt(d)),
        taxaPercentualPb: parametros.taxa_percentual_pb,
        tarifaFixaCentavos: parametros.tarifa_fixa_centavos,
      },
      POLITICA_PROVISORIA,
    );
    if (a.ok) calculos = { ...a.valor, provisorio: true };
    premissas.push('Margem calculada com ficha e parâmetros PROVISÓRIOS (Q7 pendente).');
  } else premissas.push('Margem desconhecida: custo ou taxas incompletos (G-01-02).');
  const id = crypto.randomUUID();
  return {
    chave: 'preco',
    agente: 'precificacao',
    actionType: 'preco.alterar',
    nivel: 'aprovacao',
    individual: true,
    objetoTipo: 'produto',
    objetoId: produtoId,
    expectedVersion: produtoVersao,
    saida: ctx.saida({
      actionType: 'preco.alterar',
      objetoId: produtoId,
      expectedVersion: produtoVersao,
      mudancas: [{ campo: 'preco_venda_centavos', antes: atual, depois: precoCentavos }],
      calculos,
      premissas,
    }),
    antes: { preco_centavos: atual },
    depois: { preco_centavos: precoCentavos },
    bloqueios: [],
    faltantes: [],
    efeitos: [
      {
        etapa: 1,
        tipo: 'preco_produto.registrar',
        obrigatorio: false,
        excluivel: true,
        dados: { id, produtoId, precoCentavos, produtoVersaoEsperada: produtoVersao },
      },
    ],
    dependencias: produtoChave ? [{ chave: produtoChave, inseparavel: false }] : [],
    ferramentas: ctx.ferramentas(),
  };
}

export async function proporPrecoProduto(
  ctx: ContextoGuardiao,
  e: PrecoProdutoEntrada,
): Promise<PropostaRascunho[] | string> {
  ctx.usar('ler_cardapio');
  const produto = await ctx.memoria.produtoPorNome(e.produto);
  if (!produto)
    return `Produto "${e.produto}" não existe no cardápio; cadastre-o junto com a receita.`;
  return [await proporPreco(ctx, produto.id, null, produto.versao, e.preco_venda_centavos, null)];
}

/** Registro de custo de insumo com data e fornecedor (G-01-03). */
export async function proporPrecoInsumo(
  ctx: ContextoGuardiao,
  e: PrecoInsumoEntrada,
  insumo: { id: string; dimensao: 'massa' | 'volume' | 'unidade'; chave: string | null },
): Promise<PropostaRascunho> {
  ctx.usar('ler_custos_insumos');
  ctx.usar('converter_unidades');
  ctx.usar('propor_ficha_tecnica');
  const q = paraBase(e.conteudo, e.unidade);
  const bloqueios: string[] = [];
  if (!q.ok) bloqueios.push(`Conteúdo/unidade inválidos (${q.erro}).`);
  else if (q.valor.dimensao !== insumo.dimensao)
    bloqueios.push(
      `Unidade ${e.unidade} incompatível com o insumo (${insumo.dimensao}); sem conversão implícita (G-01-03).`,
    );
  const id = crypto.randomUUID();
  const dados = {
    id,
    insumoId: insumo.id,
    precoCentavos: e.preco_centavos,
    conteudoMilesimos: q.ok ? String(q.valor.milesimos) : '0',
    dimensao: insumo.dimensao,
    dataReferencia: e.data_referencia,
    fornecedor: e.fornecedor ?? null,
    qualidade: e.estimado ? 'estimado' : 'confirmado',
    entradaId: ctx.meta.entradaId,
  };
  return {
    chave: 'preco_insumo',
    agente: 'precificacao',
    actionType: 'custo.registrar',
    nivel: 'aprovacao',
    individual: false,
    objetoTipo: 'insumo',
    objetoId: insumo.id,
    expectedVersion: 0,
    saida: ctx.saida({
      actionType: 'custo.registrar',
      objetoId: insumo.id,
      expectedVersion: 0,
      mudancas: [{ campo: 'preco_insumo', antes: null, depois: dados }],
      bloqueios,
      premissas: e.estimado ? ['Preço ESTIMADO (não veio de nota ou medida).'] : [],
    }),
    antes: null,
    depois: dados,
    bloqueios,
    faltantes: [],
    efeitos: [{ etapa: 1, tipo: 'preco_insumo.registrar', obrigatorio: true, dados }],
    dependencias: insumo.chave ? [{ chave: insumo.chave, inseparavel: false }] : [],
    ferramentas: ctx.ferramentas(),
  };
}

export async function proporParametros(
  ctx: ContextoGuardiao,
  e: ParametrosEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('ler_custos_insumos');
  ctx.usar('propor_ficha_tecnica');
  const atuais = await ctx.memoria.parametrosVigentes();
  const id = crypto.randomUUID();
  const numero = (atuais?.numero ?? 0) + 1;
  const herda = <K extends 'valor_hora_centavos' | 'taxa_percentual_pb' | 'tarifa_fixa_centavos'>(
    k: K,
    novo: number | undefined,
  ) => (novo !== undefined ? novo : (atuais?.[k] ?? null));
  const herdaQ7 = <K extends 'imposto_pb' | 'criterio_rateio' | 'unidades_mes' | 'horas_mes'>(
    k: K,
    novo: ParametrosEntrada[K],
  ) => (novo !== undefined ? novo : (atuais?.[k] ?? null));
  const despesasAtuais = (() => {
    try {
      return JSON.parse(atuais?.despesas_fixas ?? '[]') as {
        id: string;
        criterioRateio?: 'por_unidade' | 'por_hora' | 'percentual_receita' | null;
      }[];
    } catch {
      return [];
    }
  })();
  const criterioAnterior = new Map(despesasAtuais.map((d) => [d.id, d.criterioRateio ?? null]));
  const despesasFixas =
    e.despesas_fixas !== undefined
      ? JSON.stringify(
          e.despesas_fixas.map((d) => ({
            id: d.id,
            nome: d.nome,
            valorMensalCentavos: d.valor_mensal_centavos,
            criterioRateio:
              d.criterio_rateio ??
              criterioAnterior.get(d.id) ??
              e.criterio_rateio ??
              atuais?.criterio_rateio ??
              null,
            jaContadaNoCusto: d.ja_contada_no_custo === true,
          })),
        )
      : (atuais?.despesas_fixas ?? '[]');
  const dados = {
    id,
    numero,
    numeroVigenteEsperado: atuais?.numero ?? null,
    valorHoraCentavos: herda('valor_hora_centavos', e.valor_hora_centavos),
    taxaPercentualPb: herda('taxa_percentual_pb', e.taxa_percentual_pb),
    tarifaFixaCentavos: herda('tarifa_fixa_centavos', e.tarifa_fixa_centavos),
    impostoPb: herdaQ7('imposto_pb', e.imposto_pb),
    criterioRateio: herdaQ7('criterio_rateio', e.criterio_rateio),
    unidadesMes: herdaQ7('unidades_mes', e.unidades_mes),
    horasMes: herdaQ7('horas_mes', e.horas_mes),
    limiteAlertaPb: e.limite_alerta_pb ?? atuais?.limite_alerta_pb ?? 500,
    despesasFixas,
  };
  return {
    chave: 'parametros',
    agente: 'precificacao',
    actionType: 'parametros.definir',
    nivel: 'aprovacao',
    individual: false,
    objetoTipo: 'parametros',
    objetoId: 'parametros',
    expectedVersion: atuais?.numero ?? 0,
    saida: ctx.saida({
      actionType: 'parametros.definir',
      objetoId: 'parametros',
      expectedVersion: atuais?.numero ?? 0,
      mudancas: [{ campo: 'parametros_custo', antes: atuais, depois: dados }],
      premissas: [
        'Q7 aprovada: custo médio ponderado como referência; parâmetro não informado permanece desconhecido (nunca zero).',
      ],
    }),
    antes: atuais,
    depois: dados,
    bloqueios: [],
    faltantes: [],
    efeitos: [{ etapa: 1, tipo: 'parametros.definir', obrigatorio: true, dados }],
    dependencias: [],
    ferramentas: ctx.ferramentas(),
  };
}

/**
 * Fase 02B — custo por item de compra (Auditoria 008): etapa SEPARÁVEL e retomável da compra.
 * Cada preço aponta para um único item (origem unívoca, índice único em compra_item_id);
 * o registro dispara o recálculo das fichas sem alterar preço de venda (G-01-07).
 */
export async function proporCustosCompra(
  ctx: ContextoGuardiao,
  compraChave: string,
  dataCompra: string,
  fornecedor: string,
  itens: {
    compraItemId: string;
    insumoId: string;
    dimensao: 'massa' | 'volume' | 'unidade';
    preco: number;
    entrada: { insumo: string; quantidade: string; unidade: string };
  }[],
): Promise<PropostaRascunho[]> {
  const r: PropostaRascunho[] = [];
  for (const [n, i] of itens.entries()) {
    const p = await proporPrecoInsumo(
      ctx,
      {
        tipo: 'preco_insumo',
        insumo: i.entrada.insumo,
        insumo_id: i.insumoId,
        preco_centavos: i.preco,
        conteudo: i.entrada.quantidade,
        unidade: i.entrada.unidade,
        data_referencia: dataCompra,
        fornecedor,
      } as PrecoInsumoEntrada,
      { id: i.insumoId, dimensao: i.dimensao, chave: null },
    );
    const efeito = p.efeitos[0]!;
    efeito.dados = { ...efeito.dados, compraItemId: i.compraItemId };
    r.push({
      ...p,
      chave: `custo_compra_${n + 1}`,
      depois: { ...(p.depois as object), compraItemId: i.compraItemId },
      dependencias: [{ chave: compraChave, inseparavel: false }],
    });
  }
  return r;
}

/**
 * Fase 02C-1 — preço acordado por EXCEÇÃO (desconto ou produto sem preço vigente): decisão
 * INDIVIDUAL da proprietária (G-04-06; G-01-07). Não altera o cardápio nem o preço vigente.
 */
export function proporPrecoAcordado(
  ctx: ContextoGuardiao,
  chave: string,
  i: {
    precoAcordadoId: string;
    produtoId: string;
    produtoNome: string;
    preco: number;
    precoVigente: number | null;
    motivo?: string | undefined;
  },
): PropostaRascunho {
  ctx.usar('ler_cardapio');
  ctx.usar('avaliar_preco');
  ctx.usar('propor_ficha_tecnica');
  const diferenca = i.precoVigente === null ? null : i.preco - i.precoVigente;
  const dados = {
    id: i.precoAcordadoId,
    produtoId: i.produtoId,
    precoCentavos: i.preco,
    precoVigenteCentavos: i.precoVigente,
    motivo: i.motivo ?? '',
  };
  return {
    chave,
    agente: 'precificacao',
    actionType: 'preco.acordar_excecao',
    nivel: 'aprovacao',
    individual: true,
    objetoTipo: 'produto',
    objetoId: i.produtoId,
    expectedVersion: 0,
    saida: ctx.saida({
      actionType: 'preco.acordar_excecao',
      objetoId: i.produtoId,
      expectedVersion: 0,
      mudancas: [{ campo: 'preco_acordado', antes: i.precoVigente, depois: i.preco }],
      calculos: {
        preco_vigente_centavos: i.precoVigente,
        preco_acordado_centavos: i.preco,
        diferenca_centavos: diferenca,
      },
      bloqueios: i.motivo ? [] : ['Preço acordado exige motivo.'],
      premissas: [
        'Exceção pontual ao pedido: o preço do cardápio NÃO muda. Custo/margem conforme ficha (Q7 pendente).',
      ],
    }),
    antes: { preco_vigente_centavos: i.precoVigente },
    depois: { ...dados, diferenca_centavos: diferenca },
    bloqueios: i.motivo ? [] : ['Preço acordado exige motivo.'],
    faltantes: [],
    efeitos: [{ etapa: 1, tipo: 'preco_acordado.registrar', obrigatorio: true, dados }],
    dependencias: [],
    ferramentas: ctx.ferramentas(),
  };
}

/**
 * D15.1 — composição de uma receita com sub-receitas (massa, recheio, cobertura…). Só PROPÕE: a
 * gravação é da Central. Bloqueia ciclo (a receita não pode ser alcançada pelas sub-receitas),
 * sub-receita inexistente, sem versão vigente ou sem custo calculado ainda (a ficha da receita ficaria
 * incompleta, nunca com custo zero). Preço de venda não é alterado; o recálculo da ficha é automático.
 */
export async function proporComposicao(
  ctx: ContextoGuardiao,
  e: ReceitaComposicaoEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('ler_custos_insumos');
  ctx.usar('propor_ficha_tecnica');
  const bloqueios: string[] = [];
  const avisos: string[] = [];
  const receita = await ctx.memoria.receitaPorId(e.receita_id);
  if (!receita) bloqueios.push('Receita inexistente nesta empresa.');
  else if (!receita.versao_vigente_id)
    bloqueios.push('A receita ainda não tem versão vigente aprovada.');
  const atual = receita ? await ctx.memoria.composicaoVigente(e.receita_id) : null;
  const numeroAtual = atual?.numero ?? 0;
  if (e.versao_esperada !== undefined && e.versao_esperada !== numeroAtual)
    bloqueios.push(
      `Composição desatualizada (atual ${numeroAtual}): informe versao_esperada=${numeroAtual} depois de conferir.`,
    );
  const itens: {
    id: string;
    subReceitaId: string;
    ordem: number;
    quantidadeMilesimos: number;
    nome: string;
  }[] = [];
  for (const [i, c] of e.componentes.entries()) {
    const sub = await ctx.memoria.receitaPorId(c.sub_receita_id);
    if (!sub) {
      bloqueios.push(`Sub-receita ${c.sub_receita_id} inexistente nesta empresa.`);
      continue;
    }
    if (!sub.versao_vigente_id) bloqueios.push(`"${sub.nome}" ainda não tem versão vigente.`);
    else {
      const ficha = await ctx.memoria.fichaVigenteDaReceita(sub.id);
      if (!ficha?.unitario_exato)
        avisos.push(
          `"${sub.nome}" ainda sem custo calculado: o custo desta receita ficará incompleto até lá.`,
        );
    }
    // Ciclo: percorre as composições vigentes a partir da sub-receita.
    const vistos = new Set<string>();
    const pilha = [sub.id];
    while (pilha.length && vistos.size < 200) {
      const id = pilha.pop()!;
      if (vistos.has(id)) continue;
      vistos.add(id);
      if (id === e.receita_id) {
        bloqueios.push(`Ciclo: "${sub.nome}" já usa esta receita (direta ou indiretamente).`);
        break;
      }
      const comp = await ctx.memoria.composicaoVigente(id);
      for (const x of comp?.itens ?? []) pilha.push(x.sub_receita_id);
    }
    itens.push({
      id: crypto.randomUUID(),
      subReceitaId: sub.id,
      ordem: i + 1,
      quantidadeMilesimos: c.quantidade_milesimos,
      nome: sub.nome,
    });
  }
  const dados = {
    id: crypto.randomUUID(),
    receitaId: e.receita_id,
    versaoId: receita?.versao_vigente_id ?? null,
    anteriorId: atual?.id ?? null,
    versaoEsperada: numeroAtual,
    itens: itens.map(({ nome: _n, ...i }) => i),
  };
  return montarRascunho(ctx, {
    chave: 'receita_composicao',
    actionType: 'receita.definir_composicao',
    objetoTipo: 'receita_composicao',
    objetoId: e.receita_id,
    expectedVersion: numeroAtual,
    antes: atual,
    depois: {
      receita: receita?.nome ?? e.receita_id,
      componentes: itens.map((i) => ({
        sub_receita: i.nome,
        unidades_rendidas: i.quantidadeMilesimos / 1000,
      })),
    },
    bloqueios,
    faltantes: [],
    efeitos: bloqueios.length
      ? []
      : [{ etapa: 1, tipo: 'receita_composicao.salvar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      'O custo das sub-receitas vem da ficha técnica vigente de cada uma (exato, sem arredondar no meio); o custo de vendas já feitas não muda.',
      ...avisos,
    ],
  });
}
