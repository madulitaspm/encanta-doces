import { describe, expect, it } from 'vitest';
import {
  comparar,
  decimal,
  dividir,
  fracao,
  multiplicar,
  somar,
  somarTodas,
  subtrair,
} from './fracao';
import { arredondar, arredondarNumero } from './arredondamento';
import { formatarPercentual, formatarReais, validarCentavos } from './dinheiro';

describe('fração exata', () => {
  it('normaliza sinal e reduz', () => {
    expect(fracao(4, -6)).toEqual({ n: -2n, d: 3n });
  });
  it('rejeita denominador zero, valores não inteiros e divisão por zero', () => {
    expect(() => fracao(1, 0)).toThrow();
    expect(() => fracao(0.1)).toThrow();
    expect(() => dividir(fracao(1), fracao(0))).toThrow();
  });
  it('0,1 + 0,2 é exatamente 0,3 (sem float)', () => {
    expect(somar(decimal('0,1'), decimal('0.2'))).toEqual(decimal('0.3'));
  });
  it('operações básicas e comparação', () => {
    expect(subtrair(fracao(1), fracao(1, 3))).toEqual(fracao(2, 3));
    expect(multiplicar(fracao(2, 3), fracao(3, 4))).toEqual(fracao(1, 2));
    expect(comparar(fracao(1, 3), fracao(1, 2))).toBe(-1);
    expect(comparar(fracao(1, 2), fracao(2, 4))).toBe(0);
    expect(comparar(fracao(1), fracao(1, 2))).toBe(1);
    expect(somarTodas([])).toEqual(fracao(0));
  });
  it('decimal aceita negativo e rejeita texto inválido', () => {
    expect(decimal('-3')).toEqual(fracao(-3));
    expect(() => decimal('1e3')).toThrow();
    expect(() => decimal('abc')).toThrow();
  });
});

describe('arredondamento', () => {
  const casos: [string, number, number, number, number, number][] = [
    // valor, meio_para_cima, meio_par, para_cima, para_baixo
    ['2.5', 3, 2, 3, 2, 0],
    ['3.5', 4, 4, 4, 3, 0],
    ['-2.5', -3, -2, -2, -3, 0],
    ['2.4', 2, 2, 3, 2, 0],
    ['2.6', 3, 3, 3, 2, 0],
    ['-2.6', -3, -3, -2, -3, 0],
    ['7', 7, 7, 7, 7, 0],
  ];
  it.each(casos)('%s', (v, mpc, mp, pc, pb) => {
    const f = decimal(v);
    expect(Number(arredondar(f, 'meio_para_cima'))).toBe(mpc);
    expect(Number(arredondar(f, 'meio_par'))).toBe(mp);
    expect(Number(arredondar(f, 'para_cima'))).toBe(pc);
    expect(arredondarNumero(f, 'para_baixo')).toBe(pb);
  });
});

describe('dinheiro', () => {
  it('formata centavos', () => {
    expect(formatarReais(1290)).toBe('R$ 12,90');
    expect(formatarReais(123456789)).toBe('R$ 1.234.567,89');
    expect(formatarReais(-5)).toBe('-R$ 0,05');
    expect(formatarPercentual(4374)).toBe('43,7%');
  });
  it('rejeita centavos não inteiros', () => {
    expect(() => validarCentavos(12.9)).toThrow();
    expect(() => formatarReais(1.5)).toThrow();
  });
});
