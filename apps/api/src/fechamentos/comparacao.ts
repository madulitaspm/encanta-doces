/**
 * D13/D14 — comparação determinística entre dois fechamentos APROVADOS.
 * Só lê snapshots já aprovados (não altera nada). Dado ausente nunca vira zero: a diferença fica
 * `null` e o motivo aparece em `observacoes`. A IA apenas explica o que este módulo calcula.
 */
export type GrupoMetrica = 'vendas' | 'financeiro';

interface Fechamento {
  id: string;
  periodicidade: string;
  inicio: string;
  fim: string;
  numero: number;
  completo: boolean;
  pendencias: string[];
  snapshot: Record<string, unknown>;
}

const METRICAS: readonly {
  chave: string;
  rotulo: string;
  grupo: GrupoMetrica;
  unidade: 'centavos' | 'quantidade';
  caminho: readonly string[];
}[] = [
  {
    chave: 'faturamento_liquido',
    rotulo: 'Faturamento líquido',
    grupo: 'vendas',
    unidade: 'centavos',
    caminho: ['faturamento', 'liquido_centavos'],
  },
  {
    chave: 'faturamento_reconhecido',
    rotulo: 'Faturamento reconhecido',
    grupo: 'vendas',
    unidade: 'centavos',
    caminho: ['faturamento', 'reconhecido_centavos'],
  },
  {
    chave: 'devolucoes',
    rotulo: 'Devoluções',
    grupo: 'vendas',
    unidade: 'centavos',
    caminho: ['faturamento', 'devolucoes_centavos'],
  },
  {
    chave: 'entregas',
    rotulo: 'Entregas confirmadas',
    grupo: 'vendas',
    unidade: 'quantidade',
    caminho: ['faturamento', 'entregas'],
  },
  {
    chave: 'variacao_caixa',
    rotulo: 'Variação do caixa',
    grupo: 'financeiro',
    unidade: 'centavos',
    caminho: ['caixa', 'variacao_centavos'],
  },
  {
    chave: 'despesas_competencia',
    rotulo: 'Despesas do período',
    grupo: 'financeiro',
    unidade: 'centavos',
    caminho: ['despesas_competencia_centavos'],
  },
  {
    chave: 'a_receber_aberto',
    rotulo: 'A receber em aberto',
    grupo: 'financeiro',
    unidade: 'centavos',
    caminho: ['contas_a_receber', 'aberto_centavos'],
  },
  {
    chave: 'a_receber_vencido',
    rotulo: 'A receber vencido',
    grupo: 'financeiro',
    unidade: 'centavos',
    caminho: ['contas_a_receber', 'vencido_centavos'],
  },
  {
    chave: 'a_pagar_aberto',
    rotulo: 'A pagar em aberto',
    grupo: 'financeiro',
    unidade: 'centavos',
    caminho: ['contas_a_pagar', 'aberto_centavos'],
  },
  {
    chave: 'a_pagar_vencido',
    rotulo: 'A pagar vencido',
    grupo: 'financeiro',
    unidade: 'centavos',
    caminho: ['contas_a_pagar', 'vencido_centavos'],
  },
];

function ler(snap: Record<string, unknown>, caminho: readonly string[]): number | null {
  let v: unknown = snap;
  for (const k of caminho) {
    if (v === null || typeof v !== 'object') return null;
    v = (v as Record<string, unknown>)[k];
  }
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export interface LinhaComparacao {
  chave: string;
  rotulo: string;
  unidade: 'centavos' | 'quantidade';
  base: number | null;
  atual: number | null;
  diferenca: number | null;
  /** Variação em % com 1 casa (inteiro/10), só quando a base é diferente de zero. */
  variacao_percentual: number | null;
  sentido: 'subiu' | 'caiu' | 'igual' | 'sem_comparacao';
}

export interface Comparacao {
  base: Pick<Fechamento, 'id' | 'periodicidade' | 'inicio' | 'fim' | 'numero' | 'completo'>;
  atual: Pick<Fechamento, 'id' | 'periodicidade' | 'inicio' | 'fim' | 'numero' | 'completo'>;
  linhas: LinhaComparacao[];
  observacoes: string[];
  pendencias: { base: string[]; atual: string[] };
}

const dias = (i: string, f: string) =>
  Math.round((Date.parse(`${f}T00:00:00Z`) - Date.parse(`${i}T00:00:00Z`)) / 86_400_000) + 1;

export function compararFechamentos(
  base: Fechamento,
  atual: Fechamento,
  grupos: readonly GrupoMetrica[],
): Comparacao {
  const observacoes: string[] = [];
  if (base.id === atual.id) observacoes.push('Os dois fechamentos são o mesmo registro.');
  if (base.periodicidade !== atual.periodicidade)
    observacoes.push(
      `Periodicidades diferentes (${base.periodicidade} × ${atual.periodicidade}): a comparação direta pode enganar.`,
    );
  else if (dias(base.inicio, base.fim) !== dias(atual.inicio, atual.fim))
    observacoes.push('Os períodos têm quantidade de dias diferente: considere isso ao comparar.');
  if (base.inicio === atual.inicio && base.fim === atual.fim)
    observacoes.push(
      `Mesmo período em revisões diferentes (nº ${base.numero} e nº ${atual.numero}).`,
    );
  if (!base.completo) observacoes.push('O fechamento-base está INCOMPLETO (há pendências).');
  if (!atual.completo) observacoes.push('O fechamento atual está INCOMPLETO (há pendências).');

  const linhas: LinhaComparacao[] = [];
  for (const m of METRICAS) {
    if (!grupos.includes(m.grupo)) continue;
    const b = ler(base.snapshot, m.caminho);
    const a = ler(atual.snapshot, m.caminho);
    const diferenca = a !== null && b !== null ? a - b : null;
    if (a === null || b === null)
      observacoes.push(
        `${m.rotulo}: sem dado em ${b === null ? 'um' : 'o outro'} dos fechamentos; não comparado (ausente não é zero).`,
      );
    linhas.push({
      chave: m.chave,
      rotulo: m.rotulo,
      unidade: m.unidade,
      base: b,
      atual: a,
      diferenca,
      variacao_percentual:
        diferenca !== null && b !== null && b !== 0
          ? Math.round((diferenca * 1000) / Math.abs(b)) / 10
          : null,
      sentido:
        diferenca === null
          ? 'sem_comparacao'
          : diferenca > 0
            ? 'subiu'
            : diferenca < 0
              ? 'caiu'
              : 'igual',
    });
  }
  const resumo = (f: Fechamento) => ({
    id: f.id,
    periodicidade: f.periodicidade,
    inicio: f.inicio,
    fim: f.fim,
    numero: f.numero,
    completo: f.completo,
  });
  return {
    base: resumo(base),
    atual: resumo(atual),
    linhas,
    observacoes,
    pendencias: { base: base.pendencias, atual: atual.pendencias },
  };
}
