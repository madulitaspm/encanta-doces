import { describe, expect, it } from 'vitest';
import { SaidaAgente } from './saida-agente';

const valida = {
  event_id: 'evt-1',
  agent_id: 'precificacao',
  action_type: 'ficha_tecnica.salvar',
  object_id: 'receita-ficticia',
  source_ids: ['entrada-1'],
  expected_version: 3,
  proposed_changes: [{ campo: 'custo_unitario_centavos', antes: 520, depois: 610 }],
  calculations: { margem_pb: 4374 },
  missing_fields: [],
  assumptions: ['dados fictícios de teste'],
  confidence: 0.9,
  blockers: [],
  approval_required: true,
  status: 'proposta',
};

describe('contrato de saída de agente (p.28)', () => {
  it('aceita saída válida', () => {
    expect(SaidaAgente.safeParse(valida).success).toBe(true);
  });
  it('rejeita agente fora dos sete, campos extras e confiança inválida', () => {
    expect(SaidaAgente.safeParse({ ...valida, agent_id: 'oitavo' }).success).toBe(false);
    expect(SaidaAgente.safeParse({ ...valida, sql: 'DROP TABLE x' }).success).toBe(false);
    expect(SaidaAgente.safeParse({ ...valida, confidence: 1.5 }).success).toBe(false);
    expect(SaidaAgente.safeParse({ ...valida, source_ids: [] }).success).toBe(false);
  });
  it('alteração proposta sem aprovação é rejeitada', () => {
    expect(SaidaAgente.safeParse({ ...valida, approval_required: false }).success).toBe(false);
  });
  it('bloqueios exigem status bloqueada; faltantes exigem bloqueio', () => {
    expect(
      SaidaAgente.safeParse({ ...valida, blockers: ['custo de embalagem desconhecido'] }).success,
    ).toBe(false);
    expect(
      SaidaAgente.safeParse({
        ...valida,
        blockers: ['custo de embalagem desconhecido'],
        status: 'bloqueada',
      }).success,
    ).toBe(true);
    expect(SaidaAgente.safeParse({ ...valida, missing_fields: ['rendimento'] }).success).toBe(
      false,
    );
  });
});
