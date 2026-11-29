import { describe, expect, it } from 'vitest';
import { formatarCentavos, SEM_INFORMACAO } from './centavos';

const nb = String.fromCharCode(160);

describe('formatarCentavos (único formatador)', () => {
  it.each([
    [0, `R$${nb}0,00`],
    [5, `R$${nb}0,05`],
    [100, `R$${nb}1,00`],
    [145000, `R$${nb}1.450,00`],
    [123456789, `R$${nb}1.234.567,89`],
    [-2550, `−R$${nb}25,50`],
  ])('%s → %s', (entrada, esperado) => {
    expect(formatarCentavos(entrada)).toBe(esperado);
  });

  it.each([null, undefined, Number.NaN, Infinity, 1.5, 2 ** 60])(
    'valor ausente ou não confiável (%s) vira "Sem informação", nunca zero',
    (entrada) => {
      expect(formatarCentavos(entrada as number)).toBe(SEM_INFORMACAO);
      expect(formatarCentavos(entrada as number)).not.toContain('0,00');
    },
  );
});
