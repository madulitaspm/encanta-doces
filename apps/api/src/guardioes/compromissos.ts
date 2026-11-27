import { RESPONSAVEL_PRAZO } from '@encanta/guardians';
import type { CompromissoEntrada, EncerramentoCompromissoEntrada } from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import type { ContextoGuardiao } from './contexto';
import { montarRascunho } from './rascunho';

/**
 * Planner — compromissos persistentes (Fase 02C-3): origem, responsável (RESPONSAVEL_PRAZO,
 * p.17), prazo, estado e evidência de conclusão (concluirCompromisso: nunca por inferência).
 * Ferramentas inalteradas: ler_prazos, propor_prazo.
 */
export function proporCompromisso(ctx: ContextoGuardiao, e: CompromissoEntrada): PropostaRascunho {
  ctx.usar('ler_prazos');
  ctx.usar('propor_prazo');
  const id = crypto.randomUUID();
  const responsavel = RESPONSAVEL_PRAZO.compromisso[e.tipo_compromisso];
  const dados = {
    id,
    tipo: e.tipo_compromisso,
    origemTipo: 'entrada',
    origemId: ctx.meta.entradaId,
    responsavel,
    descricao: e.descricao,
    prazo: e.prazo ?? null,
  };
  return montarRascunho(ctx, {
    chave: 'compromisso',
    actionType: 'compromisso.registrar',
    objetoTipo: 'compromisso',
    objetoId: id,
    expectedVersion: 0,
    antes: null,
    depois: dados,
    bloqueios: [],
    faltantes: e.prazo ? [] : ['prazo (a confirmar)'],
    efeitos: [{ etapa: 1, tipo: 'compromisso.criar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [`Responsável: ${responsavel} (p.17).`],
  });
}

export async function proporEncerramentoCompromisso(
  ctx: ContextoGuardiao,
  e: EncerramentoCompromissoEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('ler_prazos');
  ctx.usar('propor_prazo');
  const c = await ctx.memoria.compromisso(e.compromisso_id);
  const bloqueios: string[] = [];
  if (!c) bloqueios.push('Compromisso inexistente nesta empresa.');
  else if (c.estado !== 'pendente') bloqueios.push(`Compromisso já "${c.estado}".`);
  else if (c.origem_tipo === 'pedido')
    bloqueios.push(
      'Compromisso de pedido é encerrado pela entrega ou cancelamento (evidência do fato).',
    );
  const estado = e.tipo === 'compromisso_conclusao' ? 'concluido' : 'cancelado';
  return montarRascunho(ctx, {
    chave: 'encerramento_compromisso',
    actionType: `compromisso.${estado}`,
    objetoTipo: 'compromisso',
    objetoId: e.compromisso_id,
    expectedVersion: c?.versao ?? 0,
    antes: c,
    depois: { estado, evidencia: e.evidencia ?? null, motivo: e.motivo ?? null },
    bloqueios,
    faltantes: [],
    efeitos:
      c && !bloqueios.length
        ? [
            {
              etapa: 1,
              tipo: 'compromisso.encerrar',
              obrigatorio: true,
              dados: {
                id: c.id,
                versaoEsperada: c.versao,
                estado,
                evidencia: e.evidencia ?? null,
                motivo: e.motivo ?? null,
              },
            },
          ]
        : [],
    dependencias: [],
    premissas: ['Conclusão só com evidência (p.16; p.67); nada é marcado por inferência.'],
  });
}
