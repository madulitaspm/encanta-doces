import {
  calcularCustoReceita,
  custoMedioPonderado,
  fracao,
  multiplicar,
  somar,
  ZERO,
  arredondar,
  conhecido,
  desconhecido,
  POLITICA_PROVISORIA,
  type ItemReceita,
  type Fracao,
  type PrecoInsumo,
  type Valor,
} from '@encanta/domain';
import type { MemoriaEmpresa, VersaoMemoria, ItemMemoria } from '../memoria/memoria';

/**
 * Ficha técnica derivada (Precificação — G-01). Usa somente o domínio determinístico.
 * Enquanto Q7 (política de custo) não for decidida, a ficha é no máximo PROVISÓRIA e
 * registra as premissas usadas; faltantes nunca viram zero (Auditoria 005).
 */
export interface ItemCalculavel {
  insumoId: string;
  nome: string;
  tipo: 'ingrediente' | 'embalagem';
  dimensao: 'massa' | 'volume' | 'unidade';
  quantidadeMilesimos: bigint;
  /** Insumo ainda não cadastrado (proposto junto): não tem custo conhecido. */
  novo?: boolean;
}

export interface VersaoCalculavel {
  rendimento: Valor<number>;
  tempoMinutos: Valor<number>;
  perdaPb: Valor<number>;
  energiaCentavos: Valor<number>;
  embalagemDispensada: boolean;
  itens: ItemCalculavel[];
  /** Receita dona da versão: habilita o custo das sub-receitas (D15.1). Ausente = receita nova. */
  receitaId?: string;
}

export interface FichaCalculada {
  status: 'incompleta' | 'provisoria';
  totalExato: string | null;
  unitarioExato: string | null;
  totalCentavos: number | null;
  unitarioCentavos: number | null;
  componentes: Record<string, string> | null;
  precosUsados: string[];
  /** Preço usado por insumo (null = sem preço). Base das guardas de consistência. */
  precosPorInsumo: Record<string, string | null>;
  faltantes: string[];
  inconsistencias: string[];
  premissas: string[];
  contemEstimativa: boolean;
  parametrosId: string | null;
  /** Impressão dos insumos do cálculo: mesma impressão = mesmo resultado (recálculo idempotente). */
  impressao: string;
}

const PREMISSA_Q7 =
  'Q7: custo médio ponderado do estoque como referência; sem estoque com custo conhecido, usado o custo de reposição (preço mais recente) do insumo.';
const PREMISSA_ARREDONDAMENTO = 'Arredondamento monetário pela política PROVISÓRIA da Fase 01.';

const qual = (valor: number | null, qualidade: string): Valor<number> =>
  valor === null || qualidade === 'a_confirmar'
    ? desconhecido('a confirmar')
    : conhecido(valor, qualidade === 'estimado' ? 'estimado' : 'confirmado');

export function versaoCalculavelDoBanco(v: VersaoMemoria, itens: ItemMemoria[]): VersaoCalculavel {
  return {
    rendimento: qual(v.rendimento_unidades, v.rendimento_qualidade),
    tempoMinutos: qual(v.tempo_minutos, v.tempo_qualidade),
    perdaPb: qual(v.perda_pb, v.perda_qualidade),
    energiaCentavos: qual(v.energia_centavos, v.energia_qualidade),
    embalagemDispensada: v.embalagem_dispensada === 1,
    receitaId: v.receita_id,
    itens: itens.map((i) => ({
      insumoId: i.insumo_id,
      nome: i.insumo_nome,
      tipo: i.insumo_tipo,
      dimensao: i.dimensao,
      quantidadeMilesimos: BigInt(i.quantidade_milesimos),
    })),
  };
}

export async function calcularFicha(
  memoriaDoContexto: MemoriaEmpresa,
  v: VersaoCalculavel,
): Promise<FichaCalculada> {
  // C1: única operação com exceção de leitura de custos (preço mais recente e valor da hora).
  const memoria = memoriaDoContexto.paraOperacao('ficha_tecnica');
  const precos = new Map<string, Valor<PrecoInsumo>>();
  const precosUsados: string[] = [];
  const precosPorInsumo: Record<string, string | null> = {};
  const nomes = new Map(v.itens.map((i) => [i.insumoId, i.nome]));
  const medias: string[] = [];
  const reposicao: string[] = [];
  const premissasExtras = new Set<string>();
  const subImpressao: string[] = [];
  for (const item of v.itens) {
    if (precos.has(item.insumoId)) continue;
    const p = item.novo ? null : await memoria.precoMaisRecente(item.insumoId);
    precosPorInsumo[item.insumoId] = p?.id ?? null;
    if (!p) {
      precos.set(item.insumoId, desconhecido('sem preço registrado'));
      continue;
    }
    precosUsados.push(p.id);
    let preco: PrecoInsumo = {
      insumoId: item.insumoId,
      precoCentavos: p.preco_centavos,
      conteudoMilesimos: BigInt(p.conteudo_milesimos),
      dimensao: p.dimensao,
      qualidade: p.qualidade,
      data: p.data_referencia,
      ...(p.fornecedor_texto ? { fornecedorId: p.fornecedor_texto } : {}),
    };
    // Q7: referência = custo médio ponderado do estoque (lotes com custo de compra conhecido).
    const est = await memoria.custoMedioDoEstoque(item.insumoId);
    const medio = custoMedioPonderado(
      est.lotes.map((l) => ({
        quantidade: l.saldo,
        custoUnitario: fracao(l.precoTotalCentavos, l.quantidadeCompra),
      })),
    );
    if (medio.conhecido) {
      const saldoTotal = est.lotes.reduce((a, l) => a + l.saldo, 0n);
      // Custo do estoque restante, arredondado ao centavo (erro ≤ 0,5 centavo no conjunto).
      const totalCentavos = arredondar(
        fracao(medio.valor.n * saldoTotal, medio.valor.d),
        POLITICA_PROVISORIA.monetario,
      );
      preco = { ...preco, precoCentavos: Number(totalCentavos), conteudoMilesimos: saldoTotal };
      medias.push(`${item.nome}: ${medio.valor.n}/${medio.valor.d} por milésimo`);
      if (est.semCusto > 0)
        premissasExtras.add(
          'Há lote(s) em estoque sem custo conhecido; ficaram fora da média (nunca tratados como zero).',
        );
    } else if (est.lotes.length === 0) {
      reposicao.push(item.nome);
    }
    precos.set(item.insumoId, conhecido(preco, p.qualidade));
  }
  const parametros = await memoria.parametrosDaFicha();
  const valorHora =
    parametros?.valor_hora_centavos !== null && parametros?.valor_hora_centavos !== undefined
      ? parametros.valor_hora_centavos
      : null;
  const maoDeObra: Valor<{ minutos: number; valorHoraCentavos: number }> =
    v.tempoMinutos.conhecido && valorHora !== null
      ? conhecido(
          { minutos: v.tempoMinutos.valor, valorHoraCentavos: valorHora },
          v.tempoMinutos.qualidade,
        )
      : desconhecido('tempo ou valor da hora a confirmar');

  const paraItem = (i: ItemCalculavel): ItemReceita => ({
    insumoId: i.insumoId,
    dimensao: i.dimensao,
    quantidadeMilesimos: i.quantidadeMilesimos,
  });
  const ingredientes = v.itens.filter((i) => i.tipo === 'ingrediente').map(paraItem);
  const embalagens = v.itens.filter((i) => i.tipo === 'embalagem').map(paraItem);
  const embalagemPorUnidade: Valor<number> =
    embalagens.length > 0 || v.embalagemDispensada
      ? conhecido(0)
      : desconhecido('embalagem não informada');

  // D15.1: custo das sub-receitas = Σ custo unitário exato da ficha vigente × unidades usadas.
  // Sub-receita sem ficha/custo conhecido ⇒ custo desconhecido (nunca zero).
  const composicao = v.receitaId ? await memoria.composicaoVigente(v.receitaId) : null;
  const subCustos: Valor<Fracao> | undefined = composicao
    ? await (async (): Promise<Valor<Fracao>> => {
        let total: Fracao = ZERO;
        let estimado = false;
        for (const it of composicao.itens) {
          const ficha = await memoria.fichaVigenteDaReceita(it.sub_receita_id);
          const unit = ficha?.unitario_exato?.split('/');
          if (!unit || unit.length < 1)
            return desconhecido(`sub-receita "${it.nome}" sem custo calculado`);
          const un = fracao(BigInt(unit[0] ?? '0'), BigInt(unit[1] ?? '1'));
          if (ficha?.contem_estimativa) estimado = true;
          total = somar(total, multiplicar(un, fracao(it.quantidade_milesimos, 1000)));
          premissasExtras.add(
            `Sub-receita "${it.nome}": ${it.quantidade_milesimos / 1000} unidade(s) rendida(s) × custo unitário da ficha vigente.`,
          );
          subImpressao.push(
            `${it.sub_receita_id}:${it.quantidade_milesimos}:${ficha?.unitario_exato}`,
          );
        }
        return conhecido(total, estimado ? 'estimado' : 'confirmado');
      })()
    : undefined;

  const custo = calcularCustoReceita(
    {
      ...(subCustos ? { subReceitasPorReceita: subCustos } : {}),
      itens: ingredientes,
      itensEmbalagem: embalagens,
      precos,
      rendimentoUnidades: v.rendimento,
      perdaIngredientesPb: v.perdaPb,
      embalagemPorUnidadeCentavos: embalagemPorUnidade,
      energiaPorReceitaCentavos: v.energiaCentavos,
      maoDeObra,
    },
    POLITICA_PROVISORIA,
  );

  // Mensagens legíveis: troca o ID do insumo pelo nome.
  const legivel = (t: string) =>
    t.replace(/insumo (\S+)/, (_m, id: string) => `insumo ${nomes.get(id) ?? id}`);
  const premissas = [PREMISSA_Q7, PREMISSA_ARREDONDAMENTO, ...premissasExtras];
  if (reposicao.length > 0)
    premissas.push(`Sem estoque com custo: custo de reposição usado em ${reposicao.join(', ')}.`);
  if (parametros?.provisorio)
    premissas.push(
      `Parâmetros de custo v${parametros.numero} PROVISÓRIOS (valor da hora a confirmar).`,
    );
  if (embalagens.length > 0)
    premissas.push('Embalagem calculada pelos itens de embalagem da receita.');
  if (v.embalagemDispensada && embalagens.length === 0)
    premissas.push('Embalagem dispensada (confirmado).');
  const impressao = JSON.stringify({
    itens: v.itens.map((i) => [i.insumoId, String(i.quantidadeMilesimos), i.tipo]),
    precos: [...precosUsados].sort(),
    medias: [...medias].sort(),
    ...(subImpressao.length ? { sub: subImpressao } : {}),
    parametros: parametros?.id ?? null,
    valores: [v.rendimento, v.tempoMinutos, v.perdaPb, v.energiaCentavos, v.embalagemDispensada],
  });

  if (custo.status === 'desconhecido') {
    return {
      status: 'incompleta',
      totalExato: null,
      unitarioExato: null,
      totalCentavos: null,
      unitarioCentavos: null,
      componentes: null,
      precosUsados,
      precosPorInsumo,
      faltantes: custo.faltantes.map(legivel),
      inconsistencias: custo.inconsistencias.map(legivel),
      premissas,
      contemEstimativa: false,
      parametrosId: parametros?.id ?? null,
      impressao,
    };
  }
  if (custo.contemEstimativa) premissas.push('Contém valores ESTIMADOS.');
  return {
    status: 'provisoria',
    totalExato: `${custo.total.n}/${custo.total.d}`,
    unitarioExato: `${custo.unitario.n}/${custo.unitario.d}`,
    totalCentavos: custo.totalCentavos,
    unitarioCentavos: custo.unitarioCentavos,
    componentes: Object.fromEntries(
      Object.entries(custo.componentes).map(([k, f]) => [k, `${f.n}/${f.d}`]),
    ),
    precosUsados,
    precosPorInsumo,
    faltantes: [],
    inconsistencias: [],
    premissas,
    contemEstimativa: custo.contemEstimativa,
    parametrosId: parametros?.id ?? null,
    impressao,
  };
}
