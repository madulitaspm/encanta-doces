import { describe, expect, it } from 'vitest';
import { compararFechamentos } from './comparacao';

const f = (
  id: string,
  inicio: string,
  fim: string,
  snapshot: Record<string, unknown>,
  completo = true,
) => ({
  id,
  periodicidade: 'mensal',
  inicio,
  fim,
  numero: 1,
  completo,
  pendencias: [],
  snapshot,
});
const A = f('a', '2027-01-01', '2027-01-31', {
  faturamento: {
    liquido_centavos: 100000,
    reconhecido_centavos: 110000,
    devolucoes_centavos: 10000,
    entregas: 10,
  },
  caixa: { variacao_centavos: 5000 },
});
const B = f('b', '2027-02-01', '2027-02-28', {
  faturamento: {
    liquido_centavos: 125000,
    reconhecido_centavos: 125000,
    devolucoes_centavos: 0,
    entregas: 12,
  },
});

describe('D13/D14 — comparação de fechamentos', () => {
  it('calcula diferença e variação; ausente nunca vira zero', () => {
    const c = compararFechamentos(A, B, ['vendas', 'financeiro']);
    const liq = c.linhas.find((l) => l.chave === 'faturamento_liquido')!;
    expect(liq).toMatchObject({ diferenca: 25000, variacao_percentual: 25, sentido: 'subiu' });
    const caixa = c.linhas.find((l) => l.chave === 'variacao_caixa')!;
    expect(caixa).toMatchObject({ atual: null, diferenca: null, sentido: 'sem_comparacao' });
    expect(c.observacoes.join(' ')).toContain('ausente não é zero');
    expect(c.observacoes.join(' ')).toContain('quantidade de dias diferente');
  });
  it('base zero não gera percentual; só entram os grupos autorizados; incompleto é avisado', () => {
    const c = compararFechamentos(
      f('x', '2027-01-01', '2027-01-31', { faturamento: { entregas: 0 } }, false),
      B,
      ['vendas'],
    );
    expect(c.linhas.every((l) => !['variacao_caixa', 'a_pagar_aberto'].includes(l.chave))).toBe(
      true,
    );
    expect(c.linhas.find((l) => l.chave === 'entregas')!.variacao_percentual).toBeNull();
    expect(c.observacoes.join(' ')).toContain('INCOMPLETO');
  });
});
