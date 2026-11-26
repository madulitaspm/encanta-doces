/**
 * Central de Aprovações — regras puras (Q10, APPROVAL_CENTER.md, Auditoria 005).
 * As mesmas transições são impostas no D1 por triggers (migração 0004); um teste compara as
 * duas fontes para garantir paridade.
 */
export const ESTADOS_DECISAO = [
  'pendente',
  'em_revisao',
  'aprovada',
  'rejeitada',
  'adiada',
  'invalidada',
  'expirada',
] as const;
export type EstadoDecisao = (typeof ESTADOS_DECISAO)[number];

export const ESTADOS_EXECUCAO = [
  'nao_iniciada',
  'executando',
  'concluida',
  'parcial',
  'falhou',
] as const;
export type EstadoExecucao = (typeof ESTADOS_EXECUCAO)[number];

export const TRANSICOES_DECISAO: Readonly<Record<EstadoDecisao, readonly EstadoDecisao[]>> = {
  pendente: ['em_revisao', 'aprovada', 'rejeitada', 'adiada', 'invalidada', 'expirada'],
  em_revisao: ['pendente', 'rejeitada', 'invalidada', 'expirada'],
  adiada: ['pendente', 'em_revisao', 'invalidada', 'expirada'],
  aprovada: ['invalidada'],
  rejeitada: [],
  invalidada: [],
  expirada: [],
};

export const TRANSICOES_EXECUCAO: Readonly<Record<EstadoExecucao, readonly EstadoExecucao[]>> = {
  nao_iniciada: ['executando', 'falhou'],
  executando: ['concluida', 'parcial', 'falhou'],
  parcial: ['executando', 'falhou'],
  falhou: ['executando'],
  concluida: [],
};

export interface EstadoProposta {
  decisao: EstadoDecisao;
  execucao: EstadoExecucao;
  efeitosConcluidos: number;
}

export function podeTransitarDecisao(atual: EstadoProposta, para: EstadoDecisao): boolean {
  if (!TRANSICOES_DECISAO[atual.decisao].includes(para)) return false;
  // A decisão histórica não muda depois de efeitos confirmados.
  if (atual.efeitosConcluidos > 0) return false;
  if (['executando', 'concluida', 'parcial'].includes(atual.execucao)) return false;
  return true;
}

export function podeTransitarExecucao(atual: EstadoProposta, para: EstadoExecucao): boolean {
  return atual.decisao === 'aprovada' && TRANSICOES_EXECUCAO[atual.execucao].includes(para);
}

export const ESTADOS_ABERTOS: readonly EstadoDecisao[] = ['pendente', 'em_revisao', 'adiada'];

/** Ações da proprietária e o estado de decisão resultante. */
export type AcaoDecisao = 'aprovar' | 'rejeitar' | 'adiar' | 'revisar' | 'retomar' | 'manter_preco';

export const DESTINO_ACAO: Readonly<Record<AcaoDecisao, EstadoDecisao>> = {
  aprovar: 'aprovada',
  manter_preco: 'aprovada',
  rejeitar: 'rejeitada',
  adiar: 'adiada',
  revisar: 'em_revisao',
  retomar: 'pendente',
};

export interface Aresta {
  proposta: string;
  dependeDe: string;
  inseparavel: boolean;
}

/** Detecta ciclo no grafo de dependências; devolve um ciclo encontrado ou null. */
export function detectarCiclo(arestas: readonly Aresta[]): string[] | null {
  const adj = new Map<string, string[]>();
  for (const a of arestas) adj.set(a.proposta, [...(adj.get(a.proposta) ?? []), a.dependeDe]);
  const estado = new Map<string, 1 | 2>();
  const pilha: string[] = [];
  const visitar = (n: string): string[] | null => {
    estado.set(n, 1);
    pilha.push(n);
    for (const m of adj.get(n) ?? []) {
      if (estado.get(m) === 1) return [...pilha.slice(pilha.indexOf(m)), m];
      if (!estado.has(m)) {
        const c = visitar(m);
        if (c) return c;
      }
    }
    pilha.pop();
    estado.set(n, 2);
    return null;
  };
  for (const n of [...adj.keys()].sort()) {
    if (!estado.has(n)) {
      const c = visitar(n);
      if (c) return c;
    }
  }
  return null;
}

/** Componentes conexos por arestas inseparáveis (não direcionadas). */
export function componentesInseparaveis(
  ids: readonly string[],
  arestas: readonly Aresta[],
): string[][] {
  const pai = new Map(ids.map((i) => [i, i]));
  const raiz = (x: string): string => {
    let r = x;
    while (pai.get(r) !== r) r = pai.get(r)!;
    return r;
  };
  for (const a of arestas) {
    if (!a.inseparavel || !pai.has(a.proposta) || !pai.has(a.dependeDe)) continue;
    pai.set(raiz(a.proposta), raiz(a.dependeDe));
  }
  const grupos = new Map<string, string[]>();
  for (const i of ids) grupos.set(raiz(i), [...(grupos.get(raiz(i)) ?? []), i]);
  return [...grupos.values()].map((g) => g.sort()).sort((a, b) => (a[0]! < b[0]! ? -1 : 1));
}

export interface PropostaParaLote {
  id: string;
  versao: number;
  versaoInformada: number;
  decisao: EstadoDecisao;
  nivel: 'aprovacao' | 'sensivel';
  individual: boolean;
  bloqueios: readonly string[];
}

export type MotivoRecusaLote =
  | 'LOTE_VAZIO'
  | 'PROPOSTA_REPETIDA'
  | 'VERSAO_OBSOLETA'
  | 'ESTADO_INVALIDO'
  | 'ACAO_SENSIVEL'
  | 'DECISAO_INDIVIDUAL_OBRIGATORIA'
  | 'BLOQUEIOS_PENDENTES'
  | 'CONJUNTO_INSEPARAVEL_INCOMPLETO'
  | 'DEPENDENCIA_NAO_ATENDIDA'
  | 'CICLO_DE_DEPENDENCIAS';

export interface RecusaLote {
  motivo: MotivoRecusaLote;
  propostaId?: string;
}

/**
 * Valida um lote de APROVAÇÃO (APPROVAL_CENTER.md): escopo explícito, sem bloqueios, sem
 * ações sensíveis ou de decisão individual (preço), versões válidas, conjuntos inseparáveis
 * completos e dependências satisfeitas dentro do lote ou já concluídas.
 */
export function validarLote(
  propostas: readonly PropostaParaLote[],
  arestas: readonly Aresta[],
  dependenciasConcluidas: ReadonlySet<string>,
): RecusaLote[] {
  if (propostas.length === 0) return [{ motivo: 'LOTE_VAZIO' }];
  const recusas: RecusaLote[] = [];
  const ids = new Set<string>();
  for (const p of propostas) {
    if (ids.has(p.id)) recusas.push({ motivo: 'PROPOSTA_REPETIDA', propostaId: p.id });
    ids.add(p.id);
    if (p.versao !== p.versaoInformada)
      recusas.push({ motivo: 'VERSAO_OBSOLETA', propostaId: p.id });
    if (p.decisao !== 'pendente') recusas.push({ motivo: 'ESTADO_INVALIDO', propostaId: p.id });
    if (p.nivel === 'sensivel') recusas.push({ motivo: 'ACAO_SENSIVEL', propostaId: p.id });
    if (p.individual) recusas.push({ motivo: 'DECISAO_INDIVIDUAL_OBRIGATORIA', propostaId: p.id });
    if (p.bloqueios.length > 0) recusas.push({ motivo: 'BLOQUEIOS_PENDENTES', propostaId: p.id });
  }
  if (detectarCiclo(arestas)) recusas.push({ motivo: 'CICLO_DE_DEPENDENCIAS' });
  for (const a of arestas) {
    if (!ids.has(a.proposta) && !ids.has(a.dependeDe)) continue;
    if (a.inseparavel && ids.has(a.proposta) !== ids.has(a.dependeDe))
      recusas.push({
        motivo: 'CONJUNTO_INSEPARAVEL_INCOMPLETO',
        propostaId: ids.has(a.proposta) ? a.proposta : a.dependeDe,
      });
    else if (
      !a.inseparavel &&
      ids.has(a.proposta) &&
      !ids.has(a.dependeDe) &&
      !dependenciasConcluidas.has(a.dependeDe)
    )
      recusas.push({ motivo: 'DEPENDENCIA_NAO_ATENDIDA', propostaId: a.proposta });
  }
  return recusas;
}

/** Ordem topológica de execução (dependências primeiro); assume grafo acíclico. */
export function ordemTopologica(ids: readonly string[], arestas: readonly Aresta[]): string[] {
  const conjunto = new Set(ids);
  const restantes = new Set(ids);
  const ordem: string[] = [];
  while (restantes.size) {
    const prontos = [...restantes]
      .filter(
        (i) =>
          !arestas.some(
            (a) => a.proposta === i && conjunto.has(a.dependeDe) && restantes.has(a.dependeDe),
          ),
      )
      .sort();
    if (prontos.length === 0) throw new Error('CICLO_DE_DEPENDENCIAS');
    for (const p of prontos) {
      ordem.push(p);
      restantes.delete(p);
    }
  }
  return ordem;
}
