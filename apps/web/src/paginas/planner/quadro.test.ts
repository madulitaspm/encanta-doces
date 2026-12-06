import { describe, expect, it } from 'vitest';
import { colunaDoEstado, transicaoPermitida } from './QuadroDePublicacoes';

describe('quadro de publicações (regras puras)', () => {
  it('classifica estados em colunas', () => {
    expect(colunaDoEstado('agendada')).toBe('agendada');
    expect(colunaDoEstado('incerta')).toBe('decisao');
    expect(colunaDoEstado('requer_intervencao')).toBe('decisao');
    expect(colunaDoEstado('publicada')).toBe('encerrada');
  });
  it('só oferece transições que existem como proposta na Central', () => {
    expect(transicaoPermitida('agendada', 'encerrada')?.form).toBe('social_cancelar');
    expect(transicaoPermitida('incerta', 'encerrada')?.form).toBe('social_resolver');
    expect(transicaoPermitida('publicada', 'agendada')).toBeNull();
    expect(transicaoPermitida('agendada', 'decisao')).toBeNull();
  });
});
