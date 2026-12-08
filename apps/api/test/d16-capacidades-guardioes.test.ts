import { describe, expect, it } from 'vitest';
import { IDS_GUARDIOES } from '@encanta/guardians';
import { ferramentasDisponiveis } from '../src/agentes/ferramentas';
import { GUARDIOES_D16 } from '../../web/src/paginas/conselho/guardioes';

/**
 * D16: a carta e o Salão mostram as capacidades de cada Guardião. A lista da interface é uma cópia
 * do catálogo do servidor; este teste impede que ela se afaste dele (a interface não concede nem
 * inventa capacidade).
 */
describe('D16 — capacidades mostradas na interface = catálogo do servidor', () => {
  it('cobre exatamente os sete Guardiões, numerados de 1 a 7', () => {
    expect(GUARDIOES_D16.map((g) => g.id).sort()).toEqual([...IDS_GUARDIOES].sort());
    expect(GUARDIOES_D16.map((g) => g.numero).sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  for (const id of IDS_GUARDIOES) {
    it(`${id}: ferramentas da carta = ferramentas autorizadas (proprietária)`, () => {
      const g = GUARDIOES_D16.find((x) => x.id === id)!;
      const servidor = ferramentasDisponiveis(id, 'proprietaria')
        .map((f) => f.nome)
        .sort();
      expect(g.ferramentas.map((f) => f.nome).sort()).toEqual(servidor);
    });
  }

  it('ver_rotinas fora do catálogo; ver_inteligencia_comercial só do Estrategista', () => {
    for (const g of GUARDIOES_D16) {
      const nomes = g.ferramentas.map((f) => f.nome);
      expect(nomes).not.toContain('ver_rotinas');
      expect(nomes.includes('ver_inteligencia_comercial')).toBe(g.id === 'vendas');
    }
  });
});
