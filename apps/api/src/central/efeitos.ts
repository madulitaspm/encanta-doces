import { guardaCondicao } from '../db/lote';
import { auditoria, evento } from './auditar';
import type { EfeitoBanco, PropostaBanco } from './tipos';
import { instrucoesDominio } from './efeitos-dominio';

/**
 * Tradução de cada efeito aprovado em instruções SQL. Cada efeito carrega as próprias
 * GUARDAS de revalidação (versão do objeto, ponteiro vigente, integridade), que rodam no
 * mesmo lote atômico da gravação (Auditoria 005). Todas as instruções são escopadas à
 * empresa da proposta; as chaves estrangeiras compostas recusam vínculos cruzados.
 */
export interface ContextoEfeito {
  db: D1Database;
  proposta: PropostaBanco;
  /** IDs das propostas executadas juntas neste lote (componente inseparável). */
  componente: readonly string[];
  correlacaoId: string;
  agora: number;
  /** Data local da empresa (validade). Ausente → bloqueio por segurança (fail-closed). */
  hoje?: string;
  /** Ficha recalculada no momento da execução (dados atuais + guardas de consistência). */
  fichasAtuais?: ReadonlyMap<
    string,
    { dados: Record<string, unknown>; guardas: D1PreparedStatement[] }
  >;
}

type Dados = Record<string, unknown>;
const s = (v: unknown) => (v === undefined ? null : (v as string | number | null));

export function instrucoesEfeito(ctx: ContextoEfeito, efeito: EfeitoBanco): D1PreparedStatement[] {
  const estoque = instrucoesDominio(
    {
      db: ctx.db,
      proposta: ctx.proposta,
      correlacaoId: ctx.correlacaoId,
      agora: ctx.agora,
      hoje: ctx.hoje ?? '9999-12-31',
    },
    efeito,
  );
  if (estoque) return [...estoque.guardas, ...estoque.escritas];
  const { db, proposta: p, agora } = ctx;
  const emp = p.empresa_id;
  const d = JSON.parse(efeito.dados) as Dados;
  const audit = (acao: string, entidade: string, entidadeId: string, depois: unknown) =>
    auditoria(db, {
      empresaId: emp,
      agora,
      atorTipo: 'sistema',
      atorId: 'central',
      acao,
      entidade,
      entidadeId,
      depois,
      fonte: `proposta:${p.id}`,
    });
  const ev = (
    tipo: string,
    objetoTipo: string,
    objetoId: string,
    versao: number,
    payload: unknown,
  ) =>
    evento(db, {
      empresaId: emp,
      agora,
      tipo,
      objetoTipo,
      objetoId,
      objetoVersao: versao,
      correlacaoId: ctx.correlacaoId,
      causaId: p.id,
      payload,
    });

  switch (efeito.tipo) {
    case 'insumo.criar':
      return [
        db
          .prepare(
            `INSERT INTO insumos (id, empresa_id, nome, nome_normalizado, tipo, dimensao, alergenicos, alergenicos_qualidade,
               origem_entrada_id, proposta_id, criado_em)
             VALUES (?, ?, ?, ?, ?, ?, NULL, 'a_confirmar', ?, ?, ?)`,
          )
          .bind(
            d.id,
            emp,
            d.nome,
            d.nomeNormalizado,
            d.tipo,
            d.dimensao,
            s(d.entradaId),
            p.id,
            agora,
          ),
        db
          .prepare(
            `INSERT INTO insumo_aliases (id, empresa_id, insumo_id, alias_normalizado, proposta_id, criado_em)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .bind(`${d.id}:nome`, emp, d.id, d.nomeNormalizado, p.id, agora),
        audit('insumo.criado', 'insumos', d.id as string, d),
      ];
    case 'insumo_alias.criar':
      return [
        db
          .prepare(
            `INSERT INTO insumo_aliases (id, empresa_id, insumo_id, alias_normalizado, proposta_id, criado_em)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .bind(d.id, emp, d.insumoId, d.aliasNormalizado, p.id, agora),
        audit('alias.criado', 'insumo_aliases', d.id as string, d),
      ];
    case 'preco_insumo.registrar':
      return [
        guardaCondicao(
          db,
          'preco_dimensao',
          `SELECT 1 FROM insumos WHERE empresa_id = ? AND id = ? AND dimensao = ?`,
          emp,
          d.insumoId,
          d.dimensao,
        ),
        db
          .prepare(
            `INSERT INTO precos_insumo (id, empresa_id, insumo_id, preco_centavos, conteudo_milesimos, dimensao, data_referencia,
               fornecedor_texto, qualidade, origem_entrada_id, proposta_id, registrado_em, compra_item_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            d.id,
            emp,
            d.insumoId,
            d.precoCentavos,
            Number(d.conteudoMilesimos),
            d.dimensao,
            d.dataReferencia,
            s(d.fornecedor),
            d.qualidade,
            s(d.entradaId),
            p.id,
            agora,
            s(d.compraItemId),
          ),
        audit('custo.registrado', 'precos_insumo', d.id as string, d),
        ev('custo.atualizado', 'insumo', d.insumoId as string, 1, { insumoId: d.insumoId }),
      ];
    case 'produto.criar':
      return [
        db
          .prepare(
            `INSERT INTO produtos (id, empresa_id, nome, nome_normalizado, sabor, categoria, proposta_id, criado_em)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(d.id, emp, d.nome, d.nomeNormalizado, s(d.sabor), s(d.categoria), p.id, agora),
        audit('produto.criado', 'produtos', d.id as string, d),
      ];
    case 'receita.criar':
      return [
        // Revalidação ATÔMICA de identidade (Auditoria 006): nenhuma receita vigente nova com o
        // mesmo nome, a mesma composição ou a mesma origem, além das já confirmadas.
        guardaCondicao(
          db,
          'identidade_sem_novos_candidatos',
          `SELECT 1 WHERE NOT EXISTS (
             SELECT 1 FROM receitas r JOIN receita_versoes v ON v.id = r.versao_vigente_id AND v.empresa_id = r.empresa_id
              WHERE r.empresa_id = ? AND r.id <> ? AND r.id NOT IN (SELECT value FROM json_each(?))
                AND (r.nome_normalizado = ?
                     OR v.assinatura = ?
                     OR EXISTS (SELECT 1 FROM entradas e WHERE e.empresa_id = v.empresa_id
                           AND e.id = v.origem_entrada_id AND e.sha256 = ?)))`,
          emp,
          d.id,
          JSON.stringify((d.candidatosConhecidos as string[] | undefined) ?? []),
          d.nomeNormalizado,
          s(d.assinatura),
          s(d.hashEntrada),
        ),
        db
          .prepare(
            `INSERT INTO receitas (id, empresa_id, produto_id, nome, nome_normalizado, versao_vigente_id, versao,
               origem_entrada_id, proposta_id, criado_em)
             VALUES (?, ?, ?, ?, ?, NULL, 1, ?, ?, ?)`,
          )
          .bind(d.id, emp, s(d.produtoId), d.nome, d.nomeNormalizado, s(d.entradaId), p.id, agora),
        audit('receita.criada', 'receitas', d.id as string, d),
      ];
    case 'receita_versao.criar': {
      const itens = d.itens as {
        id: string;
        insumoId: string;
        ordem: number;
        quantidadeMilesimos: string;
        dimensao: string;
      }[];
      const anterior = (d.versaoAnteriorId as string | null) ?? null;
      const componente = ctx.componente;
      return [
        // Revalidação: a receita está exatamente na versão e no ponteiro esperados.
        guardaCondicao(
          db,
          'receita_versao_esperada',
          `SELECT 1 FROM receitas WHERE empresa_id = ? AND id = ? AND versao = ? AND versao_vigente_id IS ?`,
          emp,
          d.receitaId,
          d.receitaVersaoEsperada,
          anterior,
        ),
        ...(anterior
          ? [
              db
                .prepare(
                  `UPDATE receita_versoes SET status = 'substituida' WHERE empresa_id = ? AND id = ? AND status = 'vigente'`,
                )
                .bind(emp, anterior),
            ]
          : []),
        db
          .prepare(
            `INSERT INTO receita_versoes (id, empresa_id, receita_id, numero, preparo, preparo_qualidade,
               rendimento_unidades, rendimento_qualidade, tempo_minutos, tempo_qualidade, perda_pb, perda_qualidade,
               energia_centavos, energia_qualidade, embalagem_dispensada, qtd_itens, status, origem_entrada_id,
               proposta_id, criada_em, assinatura)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'vigente', ?, ?, ?, ?)`,
          )
          .bind(
            d.id,
            emp,
            d.receitaId,
            d.numero,
            s(d.preparo),
            d.preparoQualidade,
            s(d.rendimento),
            d.rendimentoQualidade,
            s(d.tempoMinutos),
            d.tempoQualidade,
            s(d.perdaPb),
            d.perdaQualidade,
            s(d.energiaCentavos),
            d.energiaQualidade,
            d.embalagemDispensada ? 1 : 0,
            itens.length,
            s(d.entradaId),
            p.id,
            agora,
            s(d.assinatura),
          ),
        ...itens.map((i) =>
          db
            .prepare(
              `INSERT INTO receita_itens (id, empresa_id, receita_versao_id, insumo_id, ordem, quantidade_milesimos, dimensao)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(i.id, emp, d.id, i.insumoId, i.ordem, Number(i.quantidadeMilesimos), i.dimensao),
        ),
        // Nunca deixar versão vigente com itens obrigatórios ausentes.
        guardaCondicao(
          db,
          'receita_itens_completos',
          `SELECT 1 WHERE (SELECT COUNT(*) FROM receita_itens WHERE empresa_id = ? AND receita_versao_id = ?) = ?`,
          emp,
          d.id,
          itens.length,
        ),
        db
          .prepare(
            `UPDATE receitas SET versao_vigente_id = ?, versao = versao + 1 WHERE empresa_id = ? AND id = ?`,
          )
          .bind(d.id, emp, d.receitaId),
        // Propostas abertas sobre a versão anterior ficam obsoletas (invalidadas, com histórico).
        db
          .prepare(
            `UPDATE propostas SET estado_decisao = 'invalidada', versao = versao + 1, atualizado_em = ?,
               motivo_estado = 'OBSOLETA: receita recebeu nova versão ' || ?
             WHERE empresa_id = ? AND objeto_tipo = 'receita' AND objeto_id = ?
               AND id NOT IN (SELECT value FROM json_each(?))
               AND (estado_decisao IN ('pendente', 'em_revisao', 'adiada')
                    OR (estado_decisao = 'aprovada' AND estado_execucao IN ('nao_iniciada', 'falhou')
                        AND NOT EXISTS (SELECT 1 FROM proposta_efeitos e WHERE e.proposta_id = propostas.id AND e.estado = 'concluido')))`,
          )
          .bind(agora, d.id, emp, d.receitaId, JSON.stringify(componente)),
        // Auditoria somente das linhas efetivamente invalidadas por este lote (marcador = versão nova).
        db
          .prepare(
            `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte, motivo, empresa_id)
             SELECT lower(hex(randomblob(16))), ?, 'sistema', 'central', 'proposta.invalidada', 'propostas', id, ?, motivo_estado, empresa_id
               FROM propostas WHERE empresa_id = ? AND motivo_estado = 'OBSOLETA: receita recebeu nova versão ' || ?`,
          )
          .bind(agora, `proposta:${p.id}`, emp, d.id),
        audit(
          anterior ? 'receita.versionada' : 'receita.primeira_versao',
          'receita_versoes',
          d.id as string,
          {
            receitaId: d.receitaId,
            numero: d.numero,
            anterior,
          },
        ),
        ev(
          anterior ? 'correcao.confirmada' : 'receita.aprovada',
          'receita',
          d.receitaId as string,
          d.numero as number,
          {
            receitaId: d.receitaId,
            versaoId: d.id,
            anterior,
          },
        ),
      ];
    }
    case 'ficha.registrar': {
      // Ficha recalculada na execução substitui o retrato da proposta (Auditoria 006).
      const atual = ctx.fichasAtuais?.get(efeito.id);
      if (atual) Object.assign(d, atual.dados);
      return [
        ...(atual?.guardas ?? []),
        db
          .prepare(
            `INSERT INTO fichas_tecnicas (id, empresa_id, receita_versao_id, parametros_id, status, total_exato, unitario_exato,
               total_centavos, unitario_centavos, componentes, precos_usados, faltantes, inconsistencias, premissas,
               contem_estimativa, impressao, origem, causa, calculada_em)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aprovacao', ?, ?)`,
          )
          .bind(
            d.id,
            emp,
            d.versaoId,
            s(d.parametrosId),
            d.status,
            s(d.totalExato),
            s(d.unitarioExato),
            s(d.totalCentavos),
            s(d.unitarioCentavos),
            d.componentes === null ? null : JSON.stringify(d.componentes),
            JSON.stringify(d.precosUsados),
            JSON.stringify(d.faltantes),
            JSON.stringify(d.inconsistencias),
            JSON.stringify(d.premissas),
            d.contemEstimativa ? 1 : 0,
            d.impressao,
            `proposta:${p.id}`,
            agora,
          ),
        audit('ficha.registrada', 'fichas_tecnicas', d.id as string, {
          versaoId: d.versaoId,
          status: d.status,
          recalculada_na_execucao: Boolean(atual),
        }),
      ];
    }
    case 'preco_produto.registrar':
      return [
        guardaCondicao(
          db,
          'produto_versao_esperada',
          `SELECT 1 FROM produtos WHERE empresa_id = ? AND id = ? AND versao = ?`,
          emp,
          d.produtoId,
          d.produtoVersaoEsperada,
        ),
        db
          .prepare(`UPDATE produtos SET versao = versao + 1 WHERE empresa_id = ? AND id = ?`)
          .bind(emp, d.produtoId),
        db
          .prepare(
            `INSERT INTO precos_produto (id, empresa_id, produto_id, preco_centavos, proposta_id, registrado_em)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .bind(d.id, emp, d.produtoId, d.precoCentavos, p.id, agora),
        audit('preco.alterado', 'precos_produto', d.id as string, d),
      ];
    case 'parametros.definir':
      return [
        guardaCondicao(
          db,
          'parametros_vigentes_esperados',
          `SELECT 1 WHERE (SELECT numero FROM parametros_custo WHERE empresa_id = ? AND vigente = 1) IS ?`,
          emp,
          s(d.numeroVigenteEsperado),
        ),
        db
          .prepare(`UPDATE parametros_custo SET vigente = 0 WHERE empresa_id = ? AND vigente = 1`)
          .bind(emp),
        db
          .prepare(
            `INSERT INTO parametros_custo (id, empresa_id, numero, valor_hora_centavos, taxa_percentual_pb, tarifa_fixa_centavos,
               provisorio, vigente, proposta_id, criado_em, imposto_pb, criterio_rateio, unidades_mes, horas_mes, limite_alerta_pb, despesas_fixas)
             VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            d.id,
            emp,
            d.numero,
            s(d.valorHoraCentavos),
            s(d.taxaPercentualPb),
            s(d.tarifaFixaCentavos),
            p.id,
            agora,
            s(d.impostoPb),
            s(d.criterioRateio),
            s(d.unidadesMes),
            s(d.horasMes),
            (d.limiteAlertaPb as number | undefined) ?? 500,
            typeof d.despesasFixas === 'string' ? d.despesasFixas : '[]',
          ),
        audit('parametros.definidos', 'parametros_custo', d.id as string, d),
        ev('custo.atualizado', 'parametros', d.id as string, d.numero as number, {
          parametros: true,
        }),
      ];
    default:
      throw new Error(`EFEITO_DESCONHECIDO: ${efeito.tipo}`);
  }
}
