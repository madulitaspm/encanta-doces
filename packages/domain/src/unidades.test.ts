import { describe, expect, it } from 'vitest';
import { converterComDensidade, mesmaDimensao, paraBase } from './unidades';
import { decimal, fracao } from './fracao';
import { conhecido, desconhecido } from './valor';

describe('unidades', () => {
  it('converte para milésimos da unidade-base', () => {
    expect(paraBase('1,5', 'kg')).toEqual({
      ok: true,
      valor: { dimensao: 'massa', milesimos: 1_500_000n },
    });
    expect(paraBase('395', 'g')).toEqual({
      ok: true,
      valor: { dimensao: 'massa', milesimos: 395_000n },
    });
    expect(paraBase('200', 'mL')).toEqual({
      ok: true,
      valor: { dimensao: 'volume', milesimos: 200_000n },
    });
    expect(paraBase('2', 'dz')).toEqual({
      ok: true,
      valor: { dimensao: 'unidade', milesimos: 24_000n },
    });
  });
  it('rejeita unidade, número, não positivos e precisão excessiva', () => {
    expect(paraBase('1', 'xícara')).toMatchObject({ ok: false, erro: 'UNIDADE_DESCONHECIDA' });
    expect(paraBase('um', 'g')).toMatchObject({ ok: false, erro: 'NUMERO_INVALIDO' });
    expect(paraBase('0', 'g')).toMatchObject({ ok: false, erro: 'QUANTIDADE_NAO_POSITIVA' });
    expect(paraBase('-1', 'g')).toMatchObject({ ok: false, erro: 'QUANTIDADE_NAO_POSITIVA' });
    expect(paraBase('0.0005', 'g')).toMatchObject({ ok: false, erro: 'PRECISAO_EXCEDIDA' });
  });
  it('não converte massa em volume sem densidade validada (p.10)', () => {
    const q = { dimensao: 'massa' as const, milesimos: 100_000n };
    expect(converterComDensidade(q, 'volume', desconhecido('sem densidade'))).toMatchObject({
      ok: false,
      erro: 'DENSIDADE_NAO_VALIDADA',
    });
    expect(
      converterComDensidade(q, 'volume', conhecido(decimal('1.03'), 'estimado')),
    ).toMatchObject({
      ok: false,
      erro: 'DENSIDADE_NAO_VALIDADA',
    });
    expect(converterComDensidade(q, 'volume', conhecido(fracao(0)))).toMatchObject({ ok: false });
  });
  it('converte com densidade confirmada e mantém mesma dimensão', () => {
    const massa = { dimensao: 'massa' as const, milesimos: 103_000n };
    expect(converterComDensidade(massa, 'volume', conhecido(decimal('1.03')))).toEqual({
      ok: true,
      valor: fracao(100_000),
    });
    const vol = { dimensao: 'volume' as const, milesimos: 100_000n };
    expect(converterComDensidade(vol, 'massa', conhecido(decimal('1.03')))).toEqual({
      ok: true,
      valor: fracao(103_000),
    });
    expect(converterComDensidade(vol, 'volume', desconhecido('x'))).toEqual({
      ok: true,
      valor: fracao(100_000),
    });
    const un = { dimensao: 'unidade' as const, milesimos: 1000n };
    expect(converterComDensidade(un, 'massa', conhecido(fracao(1)))).toMatchObject({
      ok: false,
      erro: 'DIMENSOES_INCOMPATIVEIS',
    });
    expect(mesmaDimensao(massa, vol)).toBe(false);
  });
});
