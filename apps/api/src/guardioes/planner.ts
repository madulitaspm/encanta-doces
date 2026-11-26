import type { PropostaRascunho } from '../central/tipos';
import type { ContextoGuardiao } from './contexto';

/**
 * Guardião 7 — Planner (Sábio do Tempo e da Memória). Consolida as propostas dos
 * especialistas pelo evento de origem (G-07-02), destaca bloqueios e o que falta
 * (G-07-03, G-07-08) e formula no máximo três perguntas por rodada (p.9). Não aprova nem
 * executa nada em nome da proprietária (G-07-06).
 */
export function consolidar(ctx: ContextoGuardiao, rascunhos: PropostaRascunho[], titulo: string) {
  ctx.usar('ler_propostas_eventos');
  ctx.usar('consolidar_grupo_aprovacao');
  const perguntas: string[] = [];
  for (const r of rascunhos) for (const b of r.bloqueios) perguntas.push(b);
  for (const r of rascunhos)
    for (const f of r.faltantes) perguntas.push(`Informe ${f} (${r.actionType}).`);
  return { titulo, perguntas: [...new Set(perguntas)].slice(0, 3), ferramentas: ctx.ferramentas() };
}
