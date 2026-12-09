import { describe, expect, it } from 'vitest';
import { FORMATOS, MODELOS, atualizar, mover } from './modelo';

describe('Ateliê — modelo', () => {
  it('os três formatos têm as proporções pedidas', () => {
    expect(FORMATOS['1:1']).toMatchObject({ largura: 1080, altura: 1080 });
    expect(FORMATOS['4:5']).toMatchObject({ largura: 1080, altura: 1350 });
    expect(FORMATOS['9:16']).toMatchObject({ largura: 1080, altura: 1920 });
  });
  it('reordena camadas sem perder elementos e respeita os limites', () => {
    const arte = MODELOS[0]!.criar('4:5');
    const ids = arte.elementos.map((e) => e.id);
    const sobe = mover(arte.elementos, ids[0]!, 1);
    expect(sobe.map((e) => e.id)).toEqual([ids[1], ids[0], ids[2], ids[3]]);
    expect(mover(arte.elementos, ids[0]!, -1)).toBe(arte.elementos);
    expect(mover(arte.elementos, 'nao-existe', 1)).toBe(arte.elementos);
  });
  it('atualiza só o elemento escolhido', () => {
    const arte = MODELOS[1]!.criar('1:1');
    const alvo = arte.elementos[1]!;
    const novo = atualizar(arte.elementos, alvo.id, { x: 5 });
    expect(novo[1]!.x).toBe(5);
    expect(novo[0]).toBe(arte.elementos[0]);
  });
  it('modelos não trazem preço ou promoção inventados', () => {
    for (const m of MODELOS)
      for (const e of m.criar('4:5').elementos)
        if (e.tipo === 'texto') expect(e.texto).not.toMatch(/\d{2,}[,.]\d{2}/);
  });
});
