import { z } from 'zod';

/**
 * Contrato mínimo de saída de agente (p.28): dados estruturados com schema validado;
 * nada é gravado a partir de texto livre. Esta saída é uma PROPOSTA — gravação só após
 * aprovação e execução idempotente (p.8, p.16).
 */
export const ID_AGENTES = [
  'precificacao',
  'financeiro',
  'producao',
  'atendimento',
  'conteudo',
  'vendas',
  'planner',
] as const;

export const StatusSaida = z.enum(['proposta', 'bloqueada', 'informativa']);

export const OrigemIA = z
  .object({
    provedor: z.string().min(1),
    simulacao: z.boolean(),
  })
  .strict();

export const SaidaAgente = z
  .object({
    event_id: z.string().min(1),
    agent_id: z.enum(ID_AGENTES),
    action_type: z.string().regex(/^[a-z_]+\.[a-z_]+$/),
    object_id: z.string().min(1),
    source_ids: z.array(z.string().min(1)).min(1),
    expected_version: z.number().int().nonnegative(),
    proposed_changes: z.array(
      z
        .object({
          campo: z.string().min(1),
          antes: z.unknown(),
          depois: z.unknown(),
        })
        .strict(),
    ),
    calculations: z.record(z.unknown()),
    missing_fields: z.array(z.string()),
    assumptions: z.array(z.string()),
    confidence: z.number().min(0).max(1),
    blockers: z.array(z.string()),
    approval_required: z.boolean(),
    status: StatusSaida,
    origem_ia: OrigemIA.optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.proposed_changes.length > 0 && !s.approval_required)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['approval_required'],
        message: 'Alteração proposta exige aprovação',
      });
    if (s.blockers.length > 0 && s.status !== 'bloqueada')
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['status'],
        message: 'Proposta com bloqueios deve ter status "bloqueada"',
      });
    if (s.missing_fields.length > 0 && s.status === 'proposta' && s.blockers.length === 0)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['blockers'],
        message: 'Campos faltantes devem gerar bloqueio ou status informativo',
      });
  });

export type SaidaAgente = z.infer<typeof SaidaAgente>;
