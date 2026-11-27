import { describe, expect, it } from 'vitest';
import {
  distribuirReducao,
  estadoAposFatos,
  parcelasValidas,
  podeTransitarPedido,
  situacaoEntrega,
  situacaoPagamento,
  valorItem,
} from './index';

const item = (quantidade: number, entregue = 0, cancelado = 0, devolvido = 0) => ({
  quantidade,
  entregue,
  cancelado,
  devolvido,
});

describe('pedidos (Q9, p.21)', () => {
  it('entrega parcial é derivada; estados literais de p.21', () => {
    expect(situacaoEntrega([item(5, 2)])).toBe('parcial');
    expect(estadoAposFatos('confirmado', [item(5, 2)])).toBe('confirmado');
    expect(estadoAposFatos('confirmado', [item(5, 2, 3)])).toBe('entregue');
    expect(estadoAposFatos('pronto', [item(5, 0, 5)])).toBe('cancelado');
    expect(estadoAposFatos('entregue', [item(2, 2, 0, 2)])).toBe('devolvido');
    expect(podeTransitarPedido('cancelado', 'confirmado')).toBe(false);
    expect(podeTransitarPedido('entregue', 'encerrado')).toBe(true);
  });
  it('pagamento é independente da entrega; excedente sinalizado, nunca presumido', () => {
    expect(
      situacaoPagamento({ devidoCentavos: 100, alocadoLiquidoCentavos: 0, houveEstorno: false })
        .situacao,
    ).toBe('pendente');
    expect(
      situacaoPagamento({ devidoCentavos: 100, alocadoLiquidoCentavos: 40, houveEstorno: false })
        .situacao,
    ).toBe('parcial');
    expect(
      situacaoPagamento({ devidoCentavos: 100, alocadoLiquidoCentavos: 130, houveEstorno: false }),
    ).toEqual({ situacao: 'recebido', excedenteCentavos: 30 });
    expect(
      situacaoPagamento({ devidoCentavos: 100, alocadoLiquidoCentavos: 0, houveEstorno: true })
        .situacao,
    ).toBe('estornado');
  });
  it('redução da obrigação da última parcela para a primeira, sem líquido negativo', () => {
    expect(
      distribuirReducao(
        [
          { id: 'a', liquidoCentavos: 50 },
          { id: 'b', liquidoCentavos: 50 },
        ],
        70,
      ),
    ).toEqual({
      ajustes: [
        { parcelaId: 'b', valorCentavos: -50 },
        { parcelaId: 'a', valorCentavos: -20 },
      ],
      naoAplicado: 0,
    });
    expect(distribuirReducao([{ id: 'a', liquidoCentavos: 10 }], 30).naoAplicado).toBe(20);
  });
  it('valores inteiros e limites seguros', () => {
    expect(valorItem(3, 1290)).toBe(3870);
    expect(() => valorItem(Number.MAX_SAFE_INTEGER, 2)).toThrow();
    expect(
      parcelasValidas(
        [
          { vencimento: '2027-01-01', valorCentavos: 50 },
          { vencimento: '2027-02-01', valorCentavos: 50 },
        ],
        100,
      ),
    ).toBe(true);
    expect(parcelasValidas([{ vencimento: '2027-01-01', valorCentavos: 0 }], 0)).toBe(false);
  });
});
