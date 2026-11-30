import {
  calcularCustoReceita,
  conhecido,
  desconhecido,
  POLITICA_PROVISORIA,
  type ItemReceita,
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
  'Política de custo (Q7) pendente: usado o preço de data de referência mais recente de cada insumo (PROVISÓRIO).';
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
  for (const item of v.itens) {
    if (precos.has(item.insumoId)) continue;
    const p = item.novo ? null : await memoria.precoMaisRecente(item.insumoId);
    precosPorInsumo[item.insumoId] = p?.id ?? null;
    if (!p) {
      precos.set(item.insumoId, desconhecido('sem preço registrado'));
      continue;
    }
    precosUsados.push(p.id);
    precos.set(
      item.insumoId,
      conhecido(
        {
          insumoId: item.insumoId,
          precoCentavos: p.preco_centavos,
          conteudoMilesimos: BigInt(p.conteudo_milesimos),
          dimensao: p.dimensao,
          qualidade: p.qualidade,
          data: p.data_referencia,
          ...(p.fornecedor_texto ? { fornecedorId: p.fornecedor_texto } : {}),
        },
        p.qualidade,
      ),
    );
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

  const custo = calcularCustoReceita(
    {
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
  const premissas = [PREMISSA_Q7, PREMISSA_ARREDONDAMENTO];
  if (parametros?.provisorio)
    premissas.push(`Parâmetros de custo v${parametros.numero} PROVISÓRIOS.`);
  if (embalagens.length > 0)
    premissas.push('Embalagem calculada pelos itens de embalagem da receita.');
  if (v.embalagemDispensada && embalagens.length === 0)
    premissas.push('Embalagem dispensada (confirmado).');
  const impressao = JSON.stringify({
    itens: v.itens.map((i) => [i.insumoId, String(i.quantidadeMilesimos), i.tipo]),
    precos: [...precosUsados].sort(),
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
