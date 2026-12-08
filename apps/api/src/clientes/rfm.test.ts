import { describe, expect, it } from 'vitest';
import { calcularRfm } from './analise';

describe('D05 — RFM (determinístico, tercis da própria base)', () => {
  const base = [
    { id: 'a', pedidos: 5, dias_desde_ultimo: 1, valor_centavos: 50_000 },
    { id: 'b', pedidos: 2, dias_desde_ultimo: 40, valor_centavos: 12_000 },
    { id: 'c', pedidos: 1, dias_desde_ultimo: 1, valor_centavos: 3_000 },
    { id: 'd', pedidos: 1, dias_desde_ultimo: 90, valor_centavos: 2_500 },
    { id: 'e', pedidos: 0, dias_desde_ultimo: null, valor_centavos: null },
  ];
  const r = Object.fromEntries(calcularRfm(base).map((x) => [x.id, x]));
  it('ticket médio = valor ÷ pedidos (centavos inteiros); sem pedidos = sem segmento nem zero', () => {
    expect(r.a!.ticket_medio_centavos).toBe(10_000);
    expect(r.e).toMatchObject({
      segmento: 'sem_pedidos',
      valor_centavos: null,
      ticket_medio_centavos: null,
    });
  });
  it('segmentos pela posição relativa na base', () => {
    expect(r.a!.segmento).toBe('melhores');
    expect(r.c!.segmento).toBe('novos');
    expect(r.d!.segmento).toBe('dormentes');
  });
  it('com menos de 3 clientes com pedido não há notas nem segmento inventado', () => {
    const pouco = calcularRfm(base.slice(0, 2));
    expect(pouco.every((x) => x.nota_r === null)).toBe(true);
    expect(pouco.every((x) => x.segmento === 'regulares')).toBe(true);
  });
  it('sem permissão de valores, o M é omitido (nunca zero)', () => {
    const semValor = calcularRfm(base.map((b) => ({ ...b, valor_centavos: null })));
    expect(semValor.every((x) => x.valor_centavos === null && x.nota_m === null)).toBe(true);
  });
});
