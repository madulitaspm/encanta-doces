import {
  assinaturaItens,
  conhecido,
  desconhecido,
  normalizarNome,
  normalizarPreparo,
  paraBase,
  type Valor,
} from '@encanta/domain';
import type { ReceitaEntrada } from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import type { ItemCalculavel, VersaoCalculavel } from '../fichas/calculo';
import type { ContextoGuardiao } from './contexto';
import { assinaturaVersao, candidatosIdentidade } from '../memoria/identidade';

/**
 * Guardião 3 — Produção e Estoque (Mestre das Receitas). Na Fase 02A:
 * estrutura receitas e versões, resolve insumos e embalagens pela memória compartilhada e
 * propõe cadastros. Regras aplicadas: G-03-02 (receita aprovada é fonte de preparo e
 * rendimento; manter versões), G-03-06 (não inventar dados), G-07-03 via Planner (não
 * mesclar registros ambíguos sem perguntar). Ferramentas: ler_receitas,
 * converter_unidades, propor_receita_versao.
 */
export interface ProdutoResolvido {
  id: string;
  chave: string | null; // rascunho de criação (Precificação), se novo
}

export interface ResultadoReceita {
  rascunhos: PropostaRascunho[];
  receitaChave: string | null;
  receitaId: string | null;
  versaoId: string | null;
  versao: VersaoCalculavel | null;
  nota?: string;
}

const CAMPOS: Record<'preparo' | 'rendimento' | 'tempo' | 'perda' | 'energia', string> = {
  preparo: 'modo de preparo',
  rendimento: 'rendimento',
  tempo: 'tempo de trabalho',
  perda: 'percentual de perdas',
  energia: 'gás e energia',
};

export async function proporReceita(
  ctx: ContextoGuardiao,
  r: ReceitaEntrada,
  produto: ProdutoResolvido | null,
): Promise<ResultadoReceita> {
  ctx.usar('ler_receitas');
  ctx.usar('converter_unidades');
  ctx.usar('propor_receita_versao');
  const m = ctx.memoria;
  const rascunhos: PropostaRascunho[] = [];
  const bloqueios: string[] = [];
  const novosInsumos = new Map<string, { chave: string; id: string; nome: string }>();
  const itens: (ItemCalculavel & { ordem: number; itemId: string })[] = [];

  for (const [i, item] of r.itens.entries()) {
    const q = paraBase(item.quantidade, item.unidade);
    if (!q.ok) {
      bloqueios.push(`Item "${item.nome}": quantidade/unidade inválida (${q.erro}).`);
      continue;
    }
    const insumo = item.insumo_id
      ? await m.insumoPorId(item.insumo_id)
      : await m.insumoPorNomeOuAlias(item.nome);
    if (item.insumo_id && !insumo) {
      bloqueios.push(`Item "${item.nome}": insumo informado não existe nesta empresa.`);
      continue;
    }
    if (!insumo) {
      const nomeNorm = normalizarNome(item.nome);
      const semelhantes = item.novo_confirmado ? [] : await m.insumosSemelhantes(item.nome);
      if (semelhantes.length) {
        bloqueios.push(
          `Item "${item.nome}" pode ser: ${semelhantes.map((s) => `${s.nome} (${s.id})`).join(', ')}. ` +
            'Confirme informando insumo_id ou novo_confirmado.',
        );
        continue;
      }
      let novo = novosInsumos.get(nomeNorm);
      if (!novo) {
        novo = { chave: `insumo:${nomeNorm}`, id: crypto.randomUUID(), nome: item.nome };
        novosInsumos.set(nomeNorm, novo);
        rascunhos.push({
          chave: novo.chave,
          agente: 'producao',
          actionType: 'insumo.criar',
          nivel: 'aprovacao',
          individual: false,
          objetoTipo: 'insumo',
          objetoId: novo.id,
          expectedVersion: 0,
          saida: ctx.saida({
            actionType: 'insumo.criar',
            objetoId: novo.id,
            expectedVersion: 0,
            mudancas: [
              {
                campo: 'insumo',
                antes: null,
                depois: { nome: item.nome, tipo: item.tipo, dimensao: q.valor.dimensao },
              },
            ],
            faltantes: ['alergênicos (a confirmar)', 'preço de compra'],
            premissas: ['Alergênicos ficam "a confirmar" até informação confirmada (G-03-06).'],
          }),
          antes: null,
          depois: { nome: item.nome, tipo: item.tipo, dimensao: q.valor.dimensao },
          bloqueios: [],
          faltantes: ['alergênicos', 'preço de compra'],
          efeitos: [
            {
              etapa: 1,
              tipo: 'insumo.criar',
              obrigatorio: true,
              dados: {
                id: novo.id,
                nome: item.nome,
                nomeNormalizado: nomeNorm,
                tipo: item.tipo,
                dimensao: q.valor.dimensao,
                entradaId: ctx.meta.entradaId,
              },
            },
          ],
          dependencias: [],
          ferramentas: ctx.ferramentas(),
        });
      }
      itens.push({
        insumoId: novo.id,
        nome: item.nome,
        tipo: item.tipo,
        dimensao: q.valor.dimensao,
        quantidadeMilesimos: q.valor.milesimos,
        novo: true,
        ordem: i + 1,
        itemId: crypto.randomUUID(),
      });
      continue;
    }
    if (insumo.dimensao !== q.valor.dimensao) {
      bloqueios.push(
        `Item "${item.nome}": unidade ${item.unidade} incompatível com o insumo ${insumo.nome} (${insumo.dimensao}); sem conversão implícita.`,
      );
      continue;
    }
    itens.push({
      insumoId: insumo.id,
      nome: insumo.nome,
      tipo: insumo.tipo,
      dimensao: insumo.dimensao,
      quantidadeMilesimos: q.valor.milesimos,
      ordem: i + 1,
      itemId: crypto.randomUUID(),
    });
  }

  const est = new Set(r.estimados ?? []);
  const v = <T>(valor: T | undefined, campo: keyof typeof CAMPOS): Valor<T> =>
    valor === undefined
      ? desconhecido('a confirmar')
      : conhecido(valor, est.has(campo) ? 'estimado' : 'confirmado');
  const valores = {
    preparo: v(r.preparo, 'preparo'),
    rendimento: v(r.rendimento_unidades, 'rendimento'),
    tempo: v(r.tempo_minutos, 'tempo'),
    perda: v(r.perda_pb, 'perda'),
    energia: v(r.energia_centavos, 'energia'),
  };
  const faltantes = (Object.keys(valores) as (keyof typeof valores)[])
    .filter((k) => !valores[k].conhecido)
    .map((k) => CAMPOS[k]);
  const qualidade = (x: Valor<unknown>) => (x.conhecido ? x.qualidade : 'a_confirmar');
  const valor = <T>(x: Valor<T>) => (x.conhecido ? x.valor : null);

  // Identidade (Auditoria 005): candidatos exigem confirmação humana; nada é mesclado.
  let receitaId: string | null = null;
  let expected = 0;
  let anterior: { versaoId: string; numero: number } | null = null;
  let criar = true;
  let identidadeConfirmada = false;
  let candidatosConhecidos: string[] = [];
  if (r.identidade?.tipo === 'revisar') {
    const alvo = await m.receitaPorId(r.identidade.receita_id);
    if (!alvo) bloqueios.push('A receita indicada para revisão não existe nesta empresa.');
    else {
      receitaId = alvo.id;
      expected = alvo.versao;
      criar = false;
      identidadeConfirmada = true;
      const versoes = await m.versoesDaReceita(alvo.id);
      const vigente = versoes.find((x) => x.id === alvo.versao_vigente_id);
      if (vigente) {
        anterior = { versaoId: vigente.id, numero: versoes.length };
        const itensVigentes = await m.itensDaVersao(vigente.id);
        const igual =
          assinaturaItens(
            itensVigentes.map((x) => ({
              insumoId: x.insumo_id,
              quantidadeMilesimos: BigInt(x.quantidade_milesimos),
            })),
            null,
          ) ===
            assinaturaItens(
              itens.map((x) => ({
                insumoId: x.insumoId,
                quantidadeMilesimos: x.quantidadeMilesimos,
              })),
              null,
            ) &&
          normalizarPreparo(vigente.preparo) === normalizarPreparo(valor(valores.preparo)) &&
          vigente.rendimento_unidades === valor(valores.rendimento) &&
          vigente.tempo_minutos === valor(valores.tempo) &&
          vigente.perda_pb === valor(valores.perda) &&
          vigente.energia_centavos === valor(valores.energia) &&
          (vigente.embalagem_dispensada === 1) === Boolean(r.embalagem_dispensada) &&
          bloqueios.length === 0;
        if (igual)
          return {
            rascunhos: [],
            receitaChave: null,
            receitaId: alvo.id,
            versaoId: null,
            versao: null,
            nota: 'Reenvio confirmado sem alterações em relação à versão vigente: nada a gravar.',
          };
      }
    }
  } else {
    // Mesma busca usada na revalidação (Auditoria 006): nome, composição e origem.
    const av = await candidatosIdentidade(m, {
      nome: r.nome,
      produtoId: produto?.id ?? null,
      preparo: valor(valores.preparo),
      rendimento: valor(valores.rendimento),
      itens: itens.map((x) => ({
        insumoId: x.insumoId,
        quantidadeMilesimos: x.quantidadeMilesimos,
      })),
      hashEntrada: ctx.meta.hash,
    });
    if (r.identidade?.tipo === 'nova') {
      // Confirmação humana vale para os candidatos conhecidos agora; novos exigem reconfirmação.
      identidadeConfirmada = true;
      candidatosConhecidos = av.candidatos.map((c) => c.receitaId);
    } else if (av.resultado === 'exige_confirmacao')
      bloqueios.push(
        'IDENTIDADE_A_CONFIRMAR: receitas semelhantes — ' +
          av.candidatos
            .map(
              (c) =>
                `${c.receitaId} [${c.motivos.join(', ')}; difere em: ${c.diferencas.join(', ') || 'nada'}]`,
            )
            .join(' | ') +
          '. Corrija informando identidade "nova" ou "revisar".',
      );
  }
  if (!receitaId) receitaId = crypto.randomUUID();
  if (itens.length === 0 && bloqueios.length === 0) bloqueios.push('Receita sem itens válidos.');

  const versaoId = crypto.randomUUID();
  const numero = anterior ? anterior.numero + 1 : 1;
  const chave = 'receita';
  const actionType = criar ? 'receita.criar' : 'receita.versionar';
  const efeitos: PropostaRascunho['efeitos'] = [];
  if (criar)
    efeitos.push({
      etapa: 1,
      tipo: 'receita.criar',
      obrigatorio: true,
      dados: {
        id: receitaId,
        nome: r.nome,
        nomeNormalizado: normalizarNome(r.nome),
        produtoId: produto?.id ?? null,
        entradaId: ctx.meta.entradaId,
        identidadeConfirmada,
        candidatosConhecidos,
        hashEntrada: ctx.meta.hash,
        preparo: valor(valores.preparo),
        assinatura: assinaturaVersao(
          itens.map((x) => ({ insumoId: x.insumoId, quantidadeMilesimos: x.quantidadeMilesimos })),
          valor(valores.rendimento),
        ),
      },
    });
  efeitos.push({
    etapa: 1,
    tipo: 'receita_versao.criar',
    obrigatorio: true,
    dados: {
      id: versaoId,
      receitaId,
      numero,
      receitaVersaoEsperada: criar ? 1 : expected,
      versaoAnteriorId: anterior?.versaoId ?? null,
      preparo: valor(valores.preparo),
      preparoQualidade: qualidade(valores.preparo),
      rendimento: valor(valores.rendimento),
      rendimentoQualidade: qualidade(valores.rendimento),
      tempoMinutos: valor(valores.tempo),
      tempoQualidade: qualidade(valores.tempo),
      perdaPb: valor(valores.perda),
      perdaQualidade: qualidade(valores.perda),
      energiaCentavos: valor(valores.energia),
      energiaQualidade: qualidade(valores.energia),
      embalagemDispensada: Boolean(r.embalagem_dispensada),
      entradaId: ctx.meta.entradaId,
      assinatura: assinaturaVersao(
        itens.map((x) => ({ insumoId: x.insumoId, quantidadeMilesimos: x.quantidadeMilesimos })),
        valor(valores.rendimento),
      ),
      itens: itens.map((x) => ({
        id: x.itemId,
        insumoId: x.insumoId,
        ordem: x.ordem,
        quantidadeMilesimos: String(x.quantidadeMilesimos),
        dimensao: x.dimensao,
        tipo: x.tipo,
        nome: x.nome,
      })),
    },
  });
  const depois = {
    nome: r.nome,
    numero,
    rendimento: valor(valores.rendimento),
    preparo: valor(valores.preparo),
    itens: itens.map((x) => ({
      nome: x.nome,
      tipo: x.tipo,
      quantidade_milesimos: String(x.quantidadeMilesimos),
      dimensao: x.dimensao,
    })),
  };
  rascunhos.push({
    chave,
    agente: 'producao',
    actionType,
    nivel: 'aprovacao',
    individual: false,
    objetoTipo: 'receita',
    objetoId: receitaId,
    expectedVersion: criar ? 0 : expected,
    saida: ctx.saida({
      actionType,
      objetoId: receitaId,
      expectedVersion: criar ? 0 : expected,
      mudancas: [
        { campo: 'receita', antes: anterior ? { versao: anterior.numero } : null, depois },
      ],
      faltantes,
      bloqueios,
      premissas: ['Valores ausentes ficam "a confirmar"; nada é inventado (G-03-06).'],
    }),
    antes: anterior ? { versao_anterior: anterior.versaoId, numero: anterior.numero } : null,
    depois,
    bloqueios,
    faltantes,
    efeitos,
    // Ingredientes novos e produto novo são inseparáveis da receita (sem item ausente).
    dependencias: [
      ...[...novosInsumos.values()].map((n) => ({ chave: n.chave, inseparavel: true })),
      ...(produto?.chave ? [{ chave: produto.chave, inseparavel: true }] : []),
    ],
    ferramentas: ctx.ferramentas(),
  });
  return {
    rascunhos,
    receitaChave: chave,
    receitaId,
    versaoId,
    versao: {
      rendimento: valores.rendimento,
      tempoMinutos: valores.tempo,
      perdaPb: valores.perda,
      energiaCentavos: valores.energia,
      embalagemDispensada: Boolean(r.embalagem_dispensada),
      itens,
    },
  };
}

/** Insumo novo confirmado (fora de receita), para registro de custo de um insumo inédito. */
export function proporInsumoNovo(
  ctx: ContextoGuardiao,
  nome: string,
  tipo: 'ingrediente' | 'embalagem',
  dimensao: 'massa' | 'volume' | 'unidade',
): PropostaRascunho {
  ctx.usar('propor_receita_versao');
  const id = crypto.randomUUID();
  const nomeNorm = normalizarNome(nome);
  return {
    chave: `insumo:${nomeNorm}`,
    agente: 'producao',
    actionType: 'insumo.criar',
    nivel: 'aprovacao',
    individual: false,
    objetoTipo: 'insumo',
    objetoId: id,
    expectedVersion: 0,
    saida: ctx.saida({
      actionType: 'insumo.criar',
      objetoId: id,
      expectedVersion: 0,
      mudancas: [{ campo: 'insumo', antes: null, depois: { nome, tipo, dimensao } }],
      faltantes: ['alergênicos (a confirmar)'],
    }),
    antes: null,
    depois: { nome, tipo, dimensao },
    bloqueios: [],
    faltantes: ['alergênicos'],
    efeitos: [
      {
        etapa: 1,
        tipo: 'insumo.criar',
        obrigatorio: true,
        dados: {
          id,
          nome,
          nomeNormalizado: nomeNorm,
          tipo,
          dimensao,
          entradaId: ctx.meta.entradaId,
        },
      },
    ],
    dependencias: [],
    ferramentas: ctx.ferramentas(),
  };
}
