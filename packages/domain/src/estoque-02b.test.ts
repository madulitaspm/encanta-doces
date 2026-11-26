/** Fase 02B — domínio: validade conservadora, conservação, movimentos, identidade de compra, alergênicos. */
import { describe, expect, it } from 'vitest';
import {
  aplicarMovimento,
  avaliarCompra,
  avaliarLote,
  conhecido,
  derivarAlergenicos,
  desconhecido,
  EFEITO_MOVIMENTO,
  normalizarNumeroDocumento,
  type Lote,
} from './index';

const HOJE = '2027-01-15';
const lote = (x: Partial<Lote> = {}): Lote => ({
  id: 'l',
  itemId: 'i',
  estado: 'disponivel',
  validade: conhecido('2027-02-01'),
  conservacao: 'adequada',
  saldoMilesimos: 1000n,
  ...x,
});

describe('validade conservadora (Auditoria 008)', () => {
  it('bloqueia no dia da validade, depois dela e quando é desconhecida', () => {
    expect(avaliarLote(lote({ validade: conhecido(HOJE) }), HOJE).podeOfertar).toBe(false);
    expect(avaliarLote(lote({ validade: conhecido('2027-01-14') }), HOJE).motivos).toContain(
      'VENCIDO',
    );
    expect(avaliarLote(lote({ validade: desconhecido('?') }), HOJE).motivos).toContain(
      'VALIDADE_A_CONFIRMAR',
    );
    expect(avaliarLote(lote({ validade: conhecido('2027-01-16') }), HOJE).podeOfertar).toBe(true);
  });
  it('"não aplicável" dispensa a validade; conservação inadequada ou a confirmar bloqueia', () => {
    expect(
      avaliarLote(lote({ validade: desconhecido('n/a'), validadeAplicavel: false }), HOJE)
        .podeOfertar,
    ).toBe(true);
    const inad = avaliarLote(lote({ conservacao: 'inadequada' }), HOJE);
    expect(inad.podeOfertar).toBe(false);
    expect(inad.motivos).toContain('CONSERVACAO_INADEQUADA');
    expect(avaliarLote(lote({ conservacao: 'a_confirmar' }), HOJE).motivos).toContain(
      'CONSERVACAO_A_CONFIRMAR',
    );
  });
});

describe('movimentos', () => {
  const s = { fisico: 1000n, reservado: 400n };
  it('saída só do disponível; consumo da reserva própria baixa físico e reservado juntos', () => {
    expect(aplicarMovimento(s, { tipo: 'consumo_producao', quantidadeMilesimos: 700n }).ok).toBe(
      false,
    );
    const r = aplicarMovimento(s, {
      tipo: 'consumo_producao_reservado',
      quantidadeMilesimos: 300n,
    });
    expect(r).toEqual({ ok: true, valor: { fisico: 700n, reservado: 100n } });
    expect(EFEITO_MOVIMENTO.consumo_producao_reservado).toEqual({ fisico: -1, reservado: -1 });
  });
  it('ajuste, perda, descarte e estorno exigem evidência', () => {
    for (const tipo of [
      'perda',
      'descarte',
      'ajuste_negativo',
      'ajuste_positivo',
      'estorno_saida',
      'estorno_entrada',
    ] as const) {
      const r = aplicarMovimento(s, { tipo, quantidadeMilesimos: 1n });
      expect(r, tipo).toEqual({ ok: false, erro: 'EVIDENCIA_OBRIGATORIA' });
      expect(
        aplicarMovimento(s, { tipo, quantidadeMilesimos: 1n, evidencia: 'foto fictícia' }).ok,
        tipo,
      ).toBe(true);
    }
  });
});

describe('identidade de compra', () => {
  const base = {
    id: 'c1',
    entradaId: 'e1',
    fornecedorId: 'f',
    data: '2027-01-10',
    totalCentavos: 100,
  };
  it('normaliza número/série (espaços, caixa, zeros à esquerda)', () => {
    expect(normalizarNumeroDocumento(' 000123 ')).toBe('123');
    expect(normalizarNumeroDocumento('a-01')).toBe('A-01');
    expect(normalizarNumeroDocumento('000')).toBe('0');
    expect(normalizarNumeroDocumento('  ')).toBeNull();
  });
  it('fornecedor + número + série é chave forte; sem série é só candidato; fraco nunca é duplicata', () => {
    const existente = { ...base, numero: '123', serie: '1' };
    expect(
      avaliarCompra({ ...base, id: 'c2', numero: '000123', serie: '1' }, [existente]).resultado,
    ).toBe('duplicata_confirmada');
    expect(avaliarCompra({ ...base, id: 'c2', numero: '123' }, [existente]).resultado).not.toBe(
      'duplicata_confirmada',
    );
    expect(avaliarCompra({ ...base, id: 'c2', numero: '123' }, [existente]).resultado).not.toBe(
      'nova',
    );
    expect(avaliarCompra({ ...base, id: 'c2' }, [{ ...base }]).resultado).toBe(
      'candidata_duplicata',
    );
  });
});

describe('alergênicos derivados', () => {
  it('declara com proveniência, marca incerteza e nunca afirma ausência', () => {
    const r = derivarAlergenicos([
      { insumoId: 'a', nome: 'A', alergenicos: ['Leite'], qualidade: 'confirmado' },
      { insumoId: 'b', nome: 'B', alergenicos: ['leite', 'ovo'], qualidade: 'confirmado' },
      { insumoId: 'c', nome: 'C', alergenicos: null, qualidade: 'a_confirmar' },
    ]);
    expect(r.declarados.find((d) => d.alergenico === 'leite')?.origens.sort()).toEqual(['a', 'b']);
    expect(r.incertos).toEqual(['c']);
    expect(r.ausenciaComprovada).toBe(false);
    expect(r.contaminacaoCruzada).toBe('nao_avaliada');
    expect(
      derivarAlergenicos([{ insumoId: 'x', nome: 'X', alergenicos: [], qualidade: 'confirmado' }])
        .ausenciaComprovada,
    ).toBe(false);
  });
});
