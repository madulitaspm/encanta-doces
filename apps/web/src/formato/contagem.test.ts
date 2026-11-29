import { describe, expect, it } from 'vitest';
import { contarComLimite, ehZeroConhecido, rotuloContagem } from './contagem';

describe('contagem honesta nos limites das consultas (Auditoria 015)', () => {
  it('abaixo do limite o número é exato — inclusive zero conhecido', () => {
    expect(contarComLimite(3, 3, 200)).toEqual({ tipo: 'exata', quantidade: 3 });
    expect(ehZeroConhecido(contarComLimite(0, 0, 200))).toBe(true);
    expect(ehZeroConhecido(contarComLimite(199, 0, 200))).toBe(true);
  });

  it('no limite, com relevantes: "no mínimo N"', () => {
    const c = contarComLimite(200, 200, 200);
    expect(c).toEqual({ tipo: 'minimo', quantidade: 200 });
    expect(rotuloContagem(c)).toBe('200+');
    expect(rotuloContagem(contarComLimite(500, 4, 500))).toBe('4+');
  });

  it('no limite, SEM nenhum relevante: indeterminada — nunca "nenhum"', () => {
    const c = contarComLimite(500, 0, 500);
    expect(c).toEqual({ tipo: 'indeterminada' });
    expect(ehZeroConhecido(c)).toBe(false);
    expect(rotuloContagem(c)).toBeNull();
  });

  it('acima do limite (defensivo) também é tratado como cheio', () => {
    expect(contarComLimite(501, 0, 500).tipo).toBe('indeterminada');
  });
});
