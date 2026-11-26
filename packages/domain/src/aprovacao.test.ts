import { describe, expect, it } from 'vitest';
import {
  componentesInseparaveis,
  detectarCiclo,
  ESTADOS_DECISAO,
  ESTADOS_EXECUCAO,
  ordemTopologica,
  podeTransitarDecisao,
  podeTransitarExecucao,
  validarLote,
  type PropostaParaLote,
} from './aprovacao';
import { assinaturaItens, normalizarNome, normalizarPreparo } from './normalizacao';
import { avaliarIdentidadeReceita } from './identidade-receita';
import { calcularCustoReceita, type PrecoInsumo } from './custos';
import { POLITICA_PROVISORIA } from './arredondamento';
import { conhecido, type Valor } from './valor';

const st = (
  decisao: (typeof ESTADOS_DECISAO)[number],
  execucao: (typeof ESTADOS_EXECUCAO)[number] = 'nao_iniciada',
  efeitosConcluidos = 0,
) => ({
  decisao,
  execucao,
  efeitosConcluidos,
});

describe('máquina de estados Q10 (decisão separada de execução)', () => {
  it('transições legítimas de decisão', () => {
    for (const para of [
      'em_revisao',
      'aprovada',
      'rejeitada',
      'adiada',
      'invalidada',
      'expirada',
    ] as const)
      expect(podeTransitarDecisao(st('pendente'), para)).toBe(true);
    expect(podeTransitarDecisao(st('em_revisao'), 'invalidada')).toBe(true); // Auditoria 005
    expect(podeTransitarDecisao(st('em_revisao'), 'expirada')).toBe(true);
    expect(podeTransitarDecisao(st('adiada'), 'pendente')).toBe(true);
    expect(podeTransitarDecisao(st('aprovada'), 'invalidada')).toBe(true);
  });
  it('transições impossíveis', () => {
    expect(podeTransitarDecisao(st('rejeitada'), 'aprovada')).toBe(false);
    expect(podeTransitarDecisao(st('invalidada'), 'pendente')).toBe(false);
    expect(podeTransitarDecisao(st('expirada'), 'aprovada')).toBe(false);
    expect(podeTransitarDecisao(st('adiada'), 'aprovada')).toBe(false); // adiada volta por ação explícita
    expect(podeTransitarDecisao(st('em_revisao'), 'aprovada')).toBe(false);
    expect(podeTransitarDecisao(st('aprovada'), 'rejeitada')).toBe(false);
  });
  it('decisão histórica não muda após efeitos confirmados', () => {
    expect(podeTransitarDecisao(st('aprovada', 'parcial', 1), 'invalidada')).toBe(false);
    expect(podeTransitarDecisao(st('aprovada', 'concluida', 2), 'invalidada')).toBe(false);
    expect(podeTransitarDecisao(st('aprovada', 'falhou', 1), 'invalidada')).toBe(false);
  });
  it('execução só com decisão aprovada e pelas transições permitidas', () => {
    expect(podeTransitarExecucao(st('pendente'), 'executando')).toBe(false);
    expect(podeTransitarExecucao(st('aprovada'), 'executando')).toBe(true);
    expect(podeTransitarExecucao(st('aprovada', 'executando'), 'parcial')).toBe(true);
    expect(podeTransitarExecucao(st('aprovada', 'parcial'), 'executando')).toBe(true);
    expect(podeTransitarExecucao(st('aprovada', 'concluida'), 'executando')).toBe(false);
    expect(podeTransitarExecucao(st('aprovada', 'nao_iniciada'), 'concluida')).toBe(false);
  });
});

describe('dependências', () => {
  it('detecta ciclos e aceita grafos acíclicos', () => {
    expect(
      detectarCiclo([
        { proposta: 'a', dependeDe: 'b', inseparavel: false },
        { proposta: 'b', dependeDe: 'a', inseparavel: false },
      ]),
    ).toEqual(['a', 'b', 'a']);
    expect(detectarCiclo([{ proposta: 'a', dependeDe: 'a', inseparavel: true }])).toEqual([
      'a',
      'a',
    ]);
    expect(
      detectarCiclo([
        { proposta: 'a', dependeDe: 'b', inseparavel: true },
        { proposta: 'b', dependeDe: 'c', inseparavel: false },
      ]),
    ).toBeNull();
  });
  it('componentes inseparáveis e ordem topológica', () => {
    const arestas = [
      { proposta: 'receita', dependeDe: 'insumo', inseparavel: true },
      { proposta: 'ficha', dependeDe: 'receita', inseparavel: true },
      { proposta: 'preco', dependeDe: 'produto', inseparavel: false },
    ];
    expect(
      componentesInseparaveis(['ficha', 'insumo', 'preco', 'produto', 'receita'], arestas),
    ).toEqual([['ficha', 'insumo', 'receita'], ['preco'], ['produto']]);
    expect(ordemTopologica(['preco', 'produto'], arestas)).toEqual(['produto', 'preco']);
    expect(() =>
      ordemTopologica(
        ['a', 'b'],
        [
          { proposta: 'a', dependeDe: 'b', inseparavel: false },
          { proposta: 'b', dependeDe: 'a', inseparavel: false },
        ],
      ),
    ).toThrow();
  });
});

describe('lote de aprovação', () => {
  const base: PropostaParaLote = {
    id: 'a',
    versao: 1,
    versaoInformada: 1,
    decisao: 'pendente',
    nivel: 'aprovacao',
    individual: false,
    bloqueios: [],
  };
  it('aceita conjunto válido', () => {
    expect(
      validarLote(
        [base, { ...base, id: 'b' }],
        [{ proposta: 'b', dependeDe: 'a', inseparavel: true }],
        new Set(),
      ),
    ).toEqual([]);
  });
  it('recusa preço (decisão individual), ação sensível, bloqueios, versão e estado', () => {
    const r = validarLote(
      [
        { ...base, id: 'p', individual: true },
        { ...base, id: 's', nivel: 'sensivel' },
        { ...base, id: 'b', bloqueios: ['x'] },
        { ...base, id: 'v', versaoInformada: 2 },
        { ...base, id: 'e', decisao: 'adiada' },
      ],
      [],
      new Set(),
    ).map((x) => x.motivo);
    expect(r).toEqual([
      'DECISAO_INDIVIDUAL_OBRIGATORIA',
      'ACAO_SENSIVEL',
      'BLOQUEIOS_PENDENTES',
      'VERSAO_OBSOLETA',
      'ESTADO_INVALIDO',
    ]);
  });
  it('recusa conjunto inseparável incompleto, dependência faltante, repetição, ciclo e vazio', () => {
    expect(
      validarLote([base], [{ proposta: 'a', dependeDe: 'z', inseparavel: true }], new Set()).map(
        (x) => x.motivo,
      ),
    ).toEqual(['CONJUNTO_INSEPARAVEL_INCOMPLETO']);
    expect(
      validarLote([base], [{ proposta: 'a', dependeDe: 'z', inseparavel: false }], new Set()).map(
        (x) => x.motivo,
      ),
    ).toEqual(['DEPENDENCIA_NAO_ATENDIDA']);
    expect(
      validarLote([base], [{ proposta: 'a', dependeDe: 'z', inseparavel: false }], new Set(['z'])),
    ).toEqual([]);
    expect(validarLote([base, base], [], new Set()).map((x) => x.motivo)).toEqual([
      'PROPOSTA_REPETIDA',
    ]);
    expect(
      validarLote(
        [base, { ...base, id: 'b' }],
        [
          { proposta: 'a', dependeDe: 'b', inseparavel: false },
          { proposta: 'b', dependeDe: 'a', inseparavel: false },
        ],
        new Set(),
      ).map((x) => x.motivo),
    ).toContain('CICLO_DE_DEPENDENCIAS');
    expect(validarLote([], [], new Set())).toEqual([{ motivo: 'LOTE_VAZIO' }]);
  });
});

describe('normalização e identidade de receitas (Auditoria 005)', () => {
  it('normaliza nomes sem decidir identidade', () => {
    expect(normalizarNome('  Bolo de Pote — ÓREO!! ')).toBe('bolo de pote oreo');
    expect(normalizarPreparo(null)).toBe('');
  });
  it('assinatura por unidade de rendimento é igual para receita escalada', () => {
    const a = assinaturaItens(
      [
        { insumoId: 'x', quantidadeMilesimos: 100n },
        { insumoId: 'y', quantidadeMilesimos: 50n },
      ],
      10,
    );
    const b = assinaturaItens(
      [
        { insumoId: 'y', quantidadeMilesimos: 100n },
        { insumoId: 'x', quantidadeMilesimos: 200n },
      ],
      20,
    );
    expect(a).toBe(b);
    expect(assinaturaItens([{ insumoId: 'x', quantidadeMilesimos: 100n }], null)).toBe('x:100/1');
  });
  const existente = {
    receitaId: 'r1',
    nome: 'Bolo de pote',
    produtoId: null,
    preparo: 'Misturar e assar',
    rendimento: 10,
    itens: [{ insumoId: 'x', quantidadeMilesimos: 100n }],
    hashEntrada: 'h1',
  };
  it('mesmos itens com preparo diferente: candidato com diferença, nunca mesclado', () => {
    const r = avaliarIdentidadeReceita(
      { ...existente, nome: 'Outro nome', preparo: 'Gelar sem assar', hashEntrada: 'h2' },
      [existente],
    );
    expect(r.resultado).toBe('exige_confirmacao');
    expect(r.candidatos[0]).toMatchObject({
      receitaId: 'r1',
      motivos: ['itens_iguais'],
      identica: false,
    });
    expect(r.candidatos[0]!.diferencas).toEqual(['nome', 'preparo']);
  });
  it('nome igual com itens diferentes também exige confirmação; idêntica marcada', () => {
    expect(
      avaliarIdentidadeReceita(
        { ...existente, itens: [{ insumoId: 'z', quantidadeMilesimos: 1n }], hashEntrada: 'h3' },
        [existente],
      ).candidatos[0]!.motivos,
    ).toEqual(['nome_igual']);
    expect(avaliarIdentidadeReceita(existente, [existente]).candidatos[0]).toMatchObject({
      identica: true,
      motivos: ['nome_igual', 'itens_iguais', 'mesmo_hash_entrada'],
    });
  });
  it('sem nenhuma coincidência: sem candidatos', () => {
    expect(
      avaliarIdentidadeReceita({ ...existente, nome: 'X', itens: [], hashEntrada: 'h9' }, [
        existente,
      ]),
    ).toEqual({ resultado: 'sem_candidatos', candidatos: [] });
  });
});

describe('embalagens como itens no custo', () => {
  it('somam ao componente de embalagem sem sofrer perda dos ingredientes', () => {
    const preco = (
      id: string,
      centavos: number,
      conteudo: bigint,
      dimensao: 'massa' | 'unidade',
    ): [string, Valor<PrecoInsumo>] => [
      id,
      conhecido({
        insumoId: id,
        precoCentavos: centavos,
        conteudoMilesimos: conteudo,
        dimensao,
        qualidade: 'confirmado',
        data: '2026-11-01',
      }),
    ];
    const c = calcularCustoReceita(
      {
        itens: [{ insumoId: 'ing', dimensao: 'massa', quantidadeMilesimos: 1_000_000n }],
        itensEmbalagem: [{ insumoId: 'pote', dimensao: 'unidade', quantidadeMilesimos: 10_000n }],
        precos: new Map([
          preco('ing', 4000, 1_000_000n, 'massa'),
          preco('pote', 1500, 10_000n, 'unidade'),
        ]),
        rendimentoUnidades: conhecido(10),
        perdaIngredientesPb: conhecido(500),
        embalagemPorUnidadeCentavos: conhecido(0),
        energiaPorReceitaCentavos: conhecido(300),
        maoDeObra: conhecido({ minutos: 30, valorHoraCentavos: 2000 }),
      },
      POLITICA_PROVISORIA,
    );
    expect(c).toMatchObject({ status: 'conhecido', totalCentavos: 7000, unitarioCentavos: 700 }); // mesmo exemplo de p.55
  });
});
