import type { RotinaEntrada } from '@encanta/schemas';
import type { PropostaRascunho } from '../central/tipos';
import type { ContextoGuardiao } from './contexto';
import { ocorreEm, textoParaDiasSemana } from '../planner/rotinas';
import { montarRascunho } from './rascunho';

/**
 * Planner — rotinas recorrentes (F06). Mesmas ferramentas do compromisso (`ler_prazos`, `propor_prazo`):
 * nenhuma permissão nova. Nada é presumido: toda a definição vem da proprietária; o Planner só propõe.
 */
export async function proporRotina(
  ctx: ContextoGuardiao,
  e: RotinaEntrada,
): Promise<PropostaRascunho> {
  ctx.usar('ler_prazos');
  ctx.usar('propor_prazo');
  if (e.acao === 'criar') {
    const id = crypto.randomUUID();
    const dados = {
      id,
      tipo: e.tipo_rotina,
      titulo: e.titulo,
      descricao: e.descricao ?? null,
      responsavel: 'planner',
      frequencia: e.frequencia,
      intervalo: e.intervalo ?? 1, // 1 = valor estrutural (a cada 1 dia/semana/mês), nunca regra de negócio
      diasSemana: e.dias_semana ? [...new Set(e.dias_semana)].sort().join(',') : null,
      diaDoMes: e.dia_do_mes ?? null,
      inicio: e.inicio,
      fim: e.fim ?? null,
      antecedenciaDias: e.antecedencia_dias ?? null,
    };
    return montarRascunho(ctx, {
      chave: 'rotina',
      actionType: 'rotina.criar',
      objetoTipo: 'rotina',
      objetoId: id,
      expectedVersion: 0,
      antes: null,
      depois: dados,
      bloqueios: [],
      faltantes: e.fim ? [] : ['data de encerramento (sem fim: a rotina segue até ser encerrada)'],
      efeitos: [{ etapa: 1, tipo: 'rotina.criar', obrigatorio: true, dados }],
      dependencias: [],
      premissas: [
        'Frequência, intervalo, dias e datas são os informados; nenhum padrão foi presumido.',
      ],
    });
  }
  const r = e.rotina_id ? await ctx.memoria.rotina(e.rotina_id) : undefined;
  const bloqueios: string[] = [];
  if (!r) bloqueios.push('Rotina inexistente nesta empresa.');
  else if (r.estado === 'encerrada') bloqueios.push('Rotina já encerrada.');
  else if (e.acao === 'pausar' && r.estado !== 'ativa')
    bloqueios.push('Só rotina ativa pode ser pausada.');
  else if (e.acao === 'retomar' && r.estado !== 'pausada')
    bloqueios.push('Só rotina pausada pode ser retomada.');
  else if (e.versao_esperada !== r.versao) bloqueios.push('A rotina mudou: confira a versão.');
  const ocorrencia = e.acao === 'concluir_ocorrencia' || e.acao === 'dispensar_ocorrencia';
  if (r && ocorrencia && r.estado !== 'ativa')
    bloqueios.push('Só rotina ativa recebe registro de ocorrência.');
  if (r && ocorrencia && e.data_ocorrencia) {
    const def = {
      frequencia: r.frequencia as 'diaria' | 'semanal' | 'mensal' | 'personalizada',
      intervalo: r.intervalo,
      diasSemana: textoParaDiasSemana(r.dias_semana),
      diaDoMes: r.dia_do_mes,
      inicio: r.inicio,
      fim: r.fim,
    };
    if (!ocorreEm(def, e.data_ocorrencia))
      bloqueios.push('Essa data não é uma ocorrência desta rotina.');
  }
  const estadoNovo = e.acao === 'pausar' ? 'pausada' : e.acao === 'retomar' ? 'ativa' : 'encerrada';
  return montarRascunho(ctx, {
    chave: 'rotina_estado',
    actionType: `rotina.${e.acao}`,
    objetoTipo: 'rotina',
    objetoId: e.rotina_id ?? '',
    expectedVersion: r?.versao ?? 0,
    antes: r ?? null,
    depois: ocorrencia
      ? { data: e.data_ocorrencia, evidencia: e.evidencia ?? null, motivo: e.motivo ?? null }
      : { estado: estadoNovo },
    bloqueios,
    faltantes: [],
    efeitos:
      r && !bloqueios.length
        ? [
            ocorrencia
              ? {
                  etapa: 1,
                  tipo: 'rotina.ocorrencia' as const,
                  obrigatorio: true,
                  dados: {
                    id: r.id,
                    versaoEsperada: r.versao,
                    data: e.data_ocorrencia,
                    estado: e.acao === 'concluir_ocorrencia' ? 'concluida' : 'dispensada',
                    evidencia: e.evidencia ?? null,
                    motivo: e.motivo ?? null,
                    inicio: r.inicio,
                    fim: r.fim,
                    frequencia: r.frequencia,
                    intervalo: r.intervalo,
                    diasSemana: r.dias_semana,
                    diaDoMes: r.dia_do_mes,
                  },
                }
              : {
                  etapa: 1,
                  tipo: 'rotina.estado' as const,
                  obrigatorio: true,
                  dados: { id: r.id, versaoEsperada: r.versao, estado: estadoNovo },
                },
          ]
        : [],
    dependencias: [],
    premissas: [
      'Ocorrência só é concluída com evidência e dispensada com motivo (nada por inferência).',
    ],
  });
}
