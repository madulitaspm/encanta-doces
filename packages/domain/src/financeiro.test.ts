import { describe, expect, it } from 'vitest';
import {
  avaliarMovimento,
  distribuirAlocacao,
  EFEITO_FINANCEIRO,
  normalizarIdentificador,
  saldoConta,
} from './index';

describe('financeiro empresarial (B1; G-02)', () => {
  it('saldo desconhecido sem base; fronteira evita somar duas vezes', () => {
    expect(saldoConta(null, [{ dataCaixa: '2027-01-01', deltaCentavos: 10 }]).conhecido).toBe(
      false,
    );
    expect(
      saldoConta({ dataReferencia: '2027-01-10', valorCentavos: 100 }, [
        { dataCaixa: '2027-01-10', deltaCentavos: 50 },
        { dataCaixa: '2027-01-11', deltaCentavos: -30 },
      ]),
    ).toMatchObject({
      conhecido: true,
      saldoCentavos: 70,
      movimentosSomados: 1,
      anterioresIgnorados: 1,
    });
  });
  it('aporte/retirada e transferências fora do resultado', () => {
    for (const t of ['aporte', 'retirada', 'transferencia_saida', 'transferencia_entrada'] as const)
      expect(EFEITO_FINANCEIRO[t].afetaResultado).toBe(false);
    expect(EFEITO_FINANCEIRO.aporte.contraparteProprietaria).toBe(true);
  });
  it('identidade forte por identificador normalizado; fraca só candidata', () => {
    const e = [
      {
        id: 'a',
        contaId: 'c',
        tipo: 'recebimento',
        dataCaixa: '2027-01-15',
        valorCentavos: 100,
        identificador: 'E2E1',
      },
    ];
    expect(
      avaliarMovimento(
        {
          contaId: 'c',
          tipo: 'recebimento',
          dataCaixa: '2027-01-16',
          valorCentavos: 5,
          identificador: normalizarIdentificador(' e2e-1 '),
        },
        e,
      ).resultado,
    ).toBe('duplicata_confirmada');
    expect(
      avaliarMovimento(
        {
          contaId: 'c',
          tipo: 'recebimento',
          dataCaixa: '2027-01-15',
          valorCentavos: 100,
          identificador: null,
        },
        e,
      ).resultado,
    ).toBe('candidata_duplicata');
    expect(
      avaliarMovimento(
        {
          contaId: 'c',
          tipo: 'recebimento',
          dataCaixa: '2027-01-15',
          valorCentavos: 100,
          identificador: 'OUTRO',
        },
        e,
      ).resultado,
    ).toBe('nova');
    expect(
      avaliarMovimento(
        {
          contaId: 'outra',
          tipo: 'recebimento',
          dataCaixa: '2027-01-15',
          valorCentavos: 100,
          identificador: 'E2E1',
        },
        e,
      ).resultado,
    ).toBe('nova');
  });
  it('alocação por vencimento sem exceder o aberto; sobra explícita', () => {
    expect(
      distribuirAlocacao(
        [
          { id: 'p1', abertoCentavos: 60 },
          { id: 'p2', abertoCentavos: 60 },
        ],
        100,
      ),
    ).toEqual({
      alocacoes: [
        { parcelaId: 'p1', valorCentavos: 60 },
        { parcelaId: 'p2', valorCentavos: 40 },
      ],
      naoAlocado: 0,
    });
    expect(distribuirAlocacao([{ id: 'p1', abertoCentavos: 10 }], 30).naoAlocado).toBe(20);
  });
});
