import type { Manipulador } from '../engine/tarefas';
import { auditoria } from '../central/auditar';
import { MemoriaEmpresa } from '../memoria/memoria';
import { ContextoGuardiao } from '../guardioes/contexto';
import { calcularFicha, versaoCalculavelDoBanco } from './calculo';
import { guardasConsistenciaFicha } from './consistencia';

/**
 * Recálculo AUTOMÁTICO de fichas derivadas após alterações aprovadas (Auditoria 005,
 * decisão 1), executado pela Precificação (G-01). Cria nova ficha com origem e causa;
 * nunca altera preço de venda nem cardápio (G-01-07). Idempotente: mesma impressão de
 * dados → nenhuma ficha nova; mesma causa → chave idempotente do efeito.
 */
interface PayloadRecalculo {
  eventoId: string;
  tipo: string;
  payload: { receitaId?: string; versaoId?: string; insumoId?: string; parametros?: boolean };
}

export function criarManipuladorRecalculo(db: D1Database): Manipulador {
  return async (ctx) => {
    const empresaId = ctx.tarefa.empresa_id;
    if (!empresaId) throw new Error('TAREFA_SEM_ESCOPO_DE_EMPRESA');
    const p = JSON.parse(ctx.tarefa.payload) as PayloadRecalculo;
    const guardiao = new ContextoGuardiao('precificacao', new MemoriaEmpresa(db, empresaId), {
      entradaId: p.eventoId,
      correlacaoId: p.eventoId,
      hash: '',
      simulacao: false,
    });
    guardiao.usar('ler_receitas');
    guardiao.usar('ler_custos_insumos');
    guardiao.usar('calcular_custo_receita');
    const m = guardiao.memoria;
    let versoes: string[] = [];
    if (p.payload.versaoId) versoes = [p.payload.versaoId];
    else if (p.payload.insumoId) versoes = await m.versoesVigentesComInsumo(p.payload.insumoId);
    else if (p.payload.parametros) versoes = await m.versoesVigentes();
    // D15.1: quando a ficha de uma sub-receita muda, as receitas que a usam são recalculadas
    // em cascata (a lista cresce durante o laço; `vistas` evita repetição e laços).
    const vistas = new Set<string>();
    for (let i = 0; i < versoes.length && i < 500; i++) {
      const versaoId = versoes[i]!;
      if (vistas.has(versaoId)) continue;
      vistas.add(versaoId);
      const v = await m.versao(versaoId);
      if (!v || v.status !== 'vigente') continue;
      const ficha = await calcularFicha(
        m,
        versaoCalculavelDoBanco(v, await m.itensDaVersao(versaoId)),
      );
      const ultima = (await m.fichasDaVersao(versaoId)).at(-1);
      if (ultima && ultima.impressao === ficha.impressao) continue;
      for (const pai of await m.receitasQueUsam(v.receita_id)) {
        const r = await m.receitaPorId(pai);
        if (r?.versao_vigente_id) versoes.push(r.versao_vigente_id);
      }
      const id = crypto.randomUUID();
      const agora = ctx.agora();
      await ctx.efeito(`recalculo:${empresaId}:${p.eventoId}:${versaoId}`, [
        // Dados lidos ainda são os atuais no momento da gravação (Auditoria 006).
        ...guardasConsistenciaFicha(db, empresaId, versaoId, ficha),
        db
          .prepare(
            `INSERT INTO fichas_tecnicas (id, empresa_id, receita_versao_id, parametros_id, status, total_exato, unitario_exato,
               total_centavos, unitario_centavos, componentes, precos_usados, faltantes, inconsistencias, premissas,
               contem_estimativa, impressao, origem, causa, calculada_em)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recalculo', ?, ?)`,
          )
          .bind(
            id,
            empresaId,
            versaoId,
            ficha.parametrosId,
            ficha.status,
            ficha.totalExato,
            ficha.unitarioExato,
            ficha.totalCentavos,
            ficha.unitarioCentavos,
            ficha.componentes ? JSON.stringify(ficha.componentes) : null,
            JSON.stringify(ficha.precosUsados),
            JSON.stringify(ficha.faltantes),
            JSON.stringify(ficha.inconsistencias),
            JSON.stringify(ficha.premissas),
            ficha.contemEstimativa ? 1 : 0,
            ficha.impressao,
            `evento:${p.tipo}:${p.eventoId}`,
            agora,
          ),
        auditoria(db, {
          empresaId,
          agora,
          atorTipo: 'guardiao',
          atorId: 'precificacao',
          acao: 'ficha.recalculada',
          entidade: 'fichas_tecnicas',
          entidadeId: id,
          depois: { versaoId, status: ficha.status, unitario_centavos: ficha.unitarioCentavos },
          fonte: `evento:${p.eventoId}`,
        }),
      ]);
    }
  };
}
