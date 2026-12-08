import { guardaCondicao } from '../db/lote';
import { auditoria, evento } from './auditar';
import type { ContextoEstoque, InstrucoesEfeito } from './efeitos-estoque';
import type { EfeitoBanco } from './tipos';

/**
 * Efeitos de conteúdo e metas (fase de conclusão). Mesmo contrato dos demais: GUARDAS (revalidadas
 * na decisão, sem gravar) e ESCRITAS (lote atômico). Criação e alteração usam versão esperada; cada
 * versão fica no histórico imutável. Nada aqui publica ou envia algo para fora do sistema.
 */
type D = Record<string, unknown>;
const n = (v: unknown) => (v === undefined ? null : (v as string | number | null));

export function instrucoesRegistros(
  c: ContextoEstoque,
  efeito: EfeitoBanco,
): InstrucoesEfeito | null {
  const { db, proposta: p, agora } = c;
  const emp = p.empresa_id;
  const d = JSON.parse(efeito.dados) as D;
  const audit = (acao: string, entidade: string, id: string, depois: unknown) =>
    auditoria(db, {
      empresaId: emp,
      agora,
      atorTipo: 'sistema',
      atorId: 'central',
      acao,
      entidade,
      entidadeId: id,
      depois,
      fonte: `proposta:${p.id}`,
    });
  const g = (rotulo: string, sql: string, ...params: unknown[]) =>
    guardaCondicao(db, rotulo, sql, ...params);
  const historico = (tabela: string, id: string, versao: number, dados: unknown) =>
    db
      .prepare(
        `INSERT INTO registro_historico (id, empresa_id, tabela, registro_id, versao, dados, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        `${tabela}-${id}-${versao}`,
        emp,
        tabela,
        id,
        versao,
        JSON.stringify(dados),
        p.id,
        agora,
      );
  const esperada = Number(d.versaoEsperada ?? 0);
  const criar = esperada === 0;

  switch (efeito.tipo as string) {
    case 'conteudo.salvar':
      return {
        guardas: [
          criar
            ? g(
                'conteudo_inedito',
                `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM conteudos WHERE empresa_id = ? AND id = ?)`,
                emp,
                d.id,
              )
            : g(
                'conteudo_versao',
                `SELECT 1 FROM conteudos WHERE empresa_id = ? AND id = ? AND versao = ?`,
                emp,
                d.id,
                esperada,
              ),
          ...(d.campanhaId
            ? [
                g(
                  'campanha_existe',
                  `SELECT 1 FROM conteudos WHERE empresa_id = ? AND id = ? AND categoria = 'campanha'`,
                  emp,
                  d.campanhaId,
                ),
              ]
            : []),
          ...(d.produtoId
            ? [
                g(
                  'produto_existe',
                  `SELECT 1 FROM produtos WHERE empresa_id = ? AND id = ?`,
                  emp,
                  d.produtoId,
                ),
              ]
            : []),
          ...(d.metaId
            ? [
                g(
                  'meta_existe',
                  `SELECT 1 FROM metas WHERE empresa_id = ? AND id = ?`,
                  emp,
                  d.metaId,
                ),
              ]
            : []),
        ],
        escritas: [
          criar
            ? db
                .prepare(
                  `INSERT INTO conteudos (id, empresa_id, categoria, titulo, plataforma, formato, data_prevista, legenda, objetivo, status, campanha_id, produto_id, meta_id, versao, proposta_id, criado_em, atualizado_em)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
                )
                .bind(
                  d.id,
                  emp,
                  d.categoria,
                  d.titulo,
                  d.plataforma,
                  d.formato,
                  n(d.dataPrevista),
                  n(d.legenda),
                  n(d.objetivo),
                  d.status,
                  n(d.campanhaId),
                  n(d.produtoId),
                  n(d.metaId),
                  p.id,
                  agora,
                  agora,
                )
            : db
                .prepare(
                  `UPDATE conteudos SET categoria = ?, titulo = ?, plataforma = ?, formato = ?, data_prevista = ?, legenda = ?, objetivo = ?, status = ?, campanha_id = ?, produto_id = ?, meta_id = ?, versao = versao + 1, proposta_id = ?, atualizado_em = ?
                   WHERE empresa_id = ? AND id = ?`,
                )
                .bind(
                  d.categoria,
                  d.titulo,
                  d.plataforma,
                  d.formato,
                  n(d.dataPrevista),
                  n(d.legenda),
                  n(d.objetivo),
                  d.status,
                  n(d.campanhaId),
                  n(d.produtoId),
                  n(d.metaId),
                  p.id,
                  agora,
                  emp,
                  d.id,
                ),
          historico('conteudos', d.id as string, esperada + 1, d),
          audit(criar ? 'conteudo.criado' : 'conteudo.alterado', 'conteudos', d.id as string, {
            status: d.status,
            categoria: d.categoria,
          }),
        ],
      };

    case 'meta.salvar':
      return {
        guardas: [
          criar
            ? g(
                'meta_inedita',
                `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM metas WHERE empresa_id = ? AND id = ?)`,
                emp,
                d.id,
              )
            : g(
                'meta_versao',
                `SELECT 1 FROM metas WHERE empresa_id = ? AND id = ? AND versao = ?`,
                emp,
                d.id,
                esperada,
              ),
        ],
        escritas: [
          criar
            ? db
                .prepare(
                  `INSERT INTO metas (id, empresa_id, categoria, nome, inicio, fim, alvo, unidade, status, versao, proposta_id, criado_em, atualizado_em, fora_do_fechamento)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
                )
                .bind(
                  d.id,
                  emp,
                  d.categoria,
                  d.nome,
                  d.inicio,
                  d.fim,
                  d.alvo,
                  n(d.unidade),
                  d.status,
                  p.id,
                  agora,
                  agora,
                  d.foraDoFechamento ? 1 : 0,
                )
            : db
                .prepare(
                  `UPDATE metas SET categoria = ?, nome = ?, inicio = ?, fim = ?, alvo = ?, unidade = ?, status = ?, versao = versao + 1, proposta_id = ?, atualizado_em = ?, fora_do_fechamento = ?
                   WHERE empresa_id = ? AND id = ?`,
                )
                .bind(
                  d.categoria,
                  d.nome,
                  d.inicio,
                  d.fim,
                  d.alvo,
                  n(d.unidade),
                  d.status,
                  p.id,
                  agora,
                  d.foraDoFechamento ? 1 : 0,
                  emp,
                  d.id,
                ),
          historico('metas', d.id as string, esperada + 1, d),
          audit(criar ? 'meta.criada' : 'meta.alterada', 'metas', d.id as string, {
            categoria: d.categoria,
            alvo: d.alvo,
            status: d.status,
          }),
        ],
      };

    case 'meta_registro.registrar':
      return {
        guardas: [
          g(
            'meta_personalizada_ativa',
            `SELECT 1 FROM metas WHERE empresa_id = ? AND id = ? AND categoria = 'personalizada' AND status = 'ativa'`,
            emp,
            d.metaId,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO meta_registros (id, empresa_id, meta_id, data, valor, evidencia, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(d.id, emp, d.metaId, d.data, d.valor, d.evidencia, p.id, agora),
          audit('meta.progresso_registrado', 'meta_registros', d.id as string, {
            meta: d.metaId,
            valor: d.valor,
          }),
        ],
      };

    case 'social.salvar': {
      const acao = d.acao as string;
      if (acao === 'conta')
        return {
          guardas: [
            g(
              'social_conta_inedita',
              `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM social_contas WHERE empresa_id = ? AND id = ?)`,
              emp,
              d.id,
            ),
          ],
          escritas: [
            db
              .prepare(
                `INSERT INTO social_contas (id, empresa_id, plataforma, nome, modo, ativa, proposta_id, criado_em) VALUES (?, ?, ?, ?, 'simulado', 1, ?, ?)`,
              )
              .bind(d.id, emp, d.plataforma, d.nome, p.id, agora),
            audit('social.conta_cadastrada', 'social_contas', d.id as string, {
              plataforma: d.plataforma,
              modo: 'simulado',
            }),
          ],
        };
      if (acao === 'agendar')
        return {
          guardas: [
            g(
              'social_conteudo_inalterado',
              `SELECT 1 FROM conteudos WHERE empresa_id = ? AND id = ? AND versao = ? AND status NOT IN ('cancelado', 'publicado')`,
              emp,
              d.conteudoId,
              d.conteudoVersao,
            ),
            g(
              'social_conta_ativa',
              `SELECT 1 FROM social_contas WHERE empresa_id = ? AND id = ? AND ativa = 1 AND plataforma = ?`,
              emp,
              d.contaId,
              d.plataforma,
            ),
            ...(d.materialId
              ? [
                  g(
                    'social_midia_inalterada',
                    `SELECT 1 FROM materiais WHERE empresa_id = ? AND id = ? AND sha256 = ? AND natureza = 'aprovado' AND status = 'ativo'`,
                    emp,
                    d.materialId,
                    d.materialSha256,
                  ),
                ]
              : []),
            ...((d.midias as { id: string; sha256: string }[] | undefined) ?? []).map((x, i) =>
              g(
                `social_midia_${i}_inalterada`,
                `SELECT 1 FROM materiais WHERE empresa_id = ? AND id = ? AND sha256 = ? AND natureza = 'aprovado' AND status = 'ativo'`,
                emp,
                x.id,
                x.sha256,
              ),
            ),
            g('social_horario_futuro', `SELECT 1 WHERE ? > ?`, d.agendadaPara, agora),
            g(
              'social_sem_duplicidade',
              `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM social_publicacoes WHERE empresa_id = ? AND conteudo_id = ? AND conta_id = ? AND estado IN ('agendada', 'publicando', 'incerta', 'requer_intervencao'))`,
              emp,
              d.conteudoId,
              d.contaId,
            ),
          ],
          escritas: [
            db
              .prepare(
                `INSERT INTO social_publicacoes (id, empresa_id, conteudo_id, conteudo_versao, conta_id, plataforma, legenda, material_id, material_sha256, agendada_para, hash_aprovado, estado, proposta_id, criado_em, atualizado_em, formato)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'agendada', ?, ?, ?, ?)`,
              )
              .bind(
                d.id,
                emp,
                d.conteudoId,
                d.conteudoVersao,
                d.contaId,
                d.plataforma,
                d.legenda,
                n(d.materialId),
                n(d.materialSha256),
                d.agendadaPara,
                d.hash,
                p.id,
                agora,
                agora,
                (d.formato as string | undefined) ?? 'imagem',
              ),
            ...((d.midias as { id: string; sha256: string }[] | undefined) ?? []).map((x, i) =>
              db
                .prepare(
                  `INSERT INTO social_publicacao_midias (publicacao_id, empresa_id, ordem, material_id, sha256) VALUES (?, ?, ?, ?, ?)`,
                )
                .bind(d.id, emp, i + 1, x.id, x.sha256),
            ),
            audit('social.publicacao_agendada', 'social_publicacoes', d.id as string, {
              conteudo: d.conteudoId,
              hash: d.hash,
            }),
          ],
        };
      // cancelar | resolver
      const novo = acao === 'cancelar' ? 'cancelada' : (d.resultado as string);
      const de = acao === 'cancelar' ? `('agendada')` : `('incerta', 'requer_intervencao')`;
      return {
        guardas: [
          g(
            'social_estado_permitido',
            `SELECT 1 FROM social_publicacoes WHERE empresa_id = ? AND id = ? AND estado IN ${de}`,
            emp,
            d.id,
          ),
        ],
        escritas: [
          db
            .prepare(
              `UPDATE social_publicacoes SET estado = ?, motivo = ?, atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
            )
            .bind(novo, d.motivo, agora, emp, d.id),
          audit(
            `social.publicacao_${acao === 'cancelar' ? 'cancelada' : 'resolvida'}`,
            'social_publicacoes',
            d.id as string,
            { estado: novo },
          ),
        ],
      };
    }

    case 'receita_composicao.salvar': {
      const itens = d.itens as {
        id: string;
        subReceitaId: string;
        ordem: number;
        quantidadeMilesimos: number;
      }[];
      const anterior = (d.anteriorId as string | null) ?? null;
      const subs = JSON.stringify(itens.map((i) => i.subReceitaId));
      return {
        guardas: [
          g(
            'composicao_versao_esperada',
            `SELECT 1 WHERE (SELECT COALESCE(MAX(numero), 0) FROM receita_composicoes WHERE empresa_id = ? AND receita_id = ?) = ?`,
            emp,
            d.receitaId,
            esperada,
          ),
          g(
            'composicao_receitas_existem',
            `SELECT 1 WHERE (SELECT COUNT(*) FROM receitas WHERE empresa_id = ? AND id IN (SELECT value FROM json_each(?))) = ?`,
            emp,
            subs,
            itens.length,
          ),
          // Sem ciclo: a receita não pode ser alcançada a partir das sub-receitas escolhidas.
          g(
            'composicao_sem_ciclo',
            `WITH RECURSIVE alcance(id) AS (
               SELECT value FROM json_each(?)
               UNION
               SELECT i.sub_receita_id FROM alcance a
                 JOIN receita_composicoes c ON c.receita_id = a.id AND c.empresa_id = ? AND c.status = 'vigente'
                 JOIN receita_composicao_itens i ON i.composicao_id = c.id AND i.empresa_id = c.empresa_id)
             SELECT 1 WHERE ? NOT IN (SELECT id FROM alcance)`,
            subs,
            emp,
            d.receitaId,
          ),
        ],
        escritas: [
          ...(anterior
            ? [
                db
                  .prepare(
                    `UPDATE receita_composicoes SET status = 'substituida' WHERE empresa_id = ? AND id = ? AND status = 'vigente'`,
                  )
                  .bind(emp, anterior),
              ]
            : []),
          db
            .prepare(
              `INSERT INTO receita_composicoes (id, empresa_id, receita_id, numero, status, proposta_id, criado_em) VALUES (?, ?, ?, ?, 'vigente', ?, ?)`,
            )
            .bind(d.id, emp, d.receitaId, esperada + 1, p.id, agora),
          ...itens.map((i) =>
            db
              .prepare(
                `INSERT INTO receita_composicao_itens (id, empresa_id, composicao_id, sub_receita_id, ordem, quantidade_milesimos) VALUES (?, ?, ?, ?, ?, ?)`,
              )
              .bind(i.id, emp, d.id, i.subReceitaId, i.ordem, i.quantidadeMilesimos),
          ),
          g(
            'composicao_itens_completos',
            `SELECT 1 WHERE (SELECT COUNT(*) FROM receita_composicao_itens WHERE empresa_id = ? AND composicao_id = ?) = ?`,
            emp,
            d.id,
            itens.length,
          ),
          // Recalcula a ficha da receita (e, em cascata, das que a usam). Preço de venda não muda.
          ...(d.versaoId
            ? [
                evento(db, {
                  empresaId: emp,
                  agora,
                  tipo: 'custo.atualizado',
                  objetoTipo: 'receita',
                  objetoId: d.receitaId as string,
                  objetoVersao: esperada + 1,
                  correlacaoId: c.correlacaoId,
                  causaId: p.id,
                  payload: { receitaId: d.receitaId, versaoId: d.versaoId },
                }),
              ]
            : []),
          audit('receita.composicao_definida', 'receita_composicoes', d.id as string, {
            receitaId: d.receitaId,
            numero: esperada + 1,
            subReceitas: itens.length,
          }),
        ],
      };
    }

    case 'canal_config.salvar':
      return {
        guardas: [
          criar
            ? g(
                'canal_inedito',
                `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM canais_config WHERE empresa_id = ? AND canal = ?)`,
                emp,
                d.canal,
              )
            : g(
                'canal_versao',
                `SELECT 1 FROM canais_config WHERE empresa_id = ? AND canal = ? AND versao = ?`,
                emp,
                d.canal,
                esperada,
              ),
        ],
        escritas: [
          criar
            ? db
                .prepare(
                  `INSERT INTO canais_config (id, empresa_id, canal, tom, horario_atendimento, mensagem_saudacao, mensagem_fora_horario, mensagem_encerramento, orientacoes, versao, proposta_id, criado_em, atualizado_em)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
                )
                .bind(
                  d.id,
                  emp,
                  d.canal,
                  n(d.tom),
                  n(d.horarioAtendimento),
                  n(d.mensagemSaudacao),
                  n(d.mensagemForaHorario),
                  n(d.mensagemEncerramento),
                  n(d.orientacoes),
                  p.id,
                  agora,
                  agora,
                )
            : db
                .prepare(
                  `UPDATE canais_config SET tom = ?, horario_atendimento = ?, mensagem_saudacao = ?, mensagem_fora_horario = ?, mensagem_encerramento = ?, orientacoes = ?, versao = versao + 1, proposta_id = ?, atualizado_em = ?
                   WHERE empresa_id = ? AND canal = ?`,
                )
                .bind(
                  n(d.tom),
                  n(d.horarioAtendimento),
                  n(d.mensagemSaudacao),
                  n(d.mensagemForaHorario),
                  n(d.mensagemEncerramento),
                  n(d.orientacoes),
                  p.id,
                  agora,
                  emp,
                  d.canal,
                ),
          db
            .prepare(
              `INSERT INTO canais_config_historico (id, empresa_id, canal, versao, dados, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              `canal-${d.canal}-${esperada + 1}`,
              emp,
              d.canal,
              esperada + 1,
              JSON.stringify(d),
              p.id,
              agora,
            ),
          audit(
            criar ? 'canal.configurado' : 'canal.configuracao_alterada',
            'canais_config',
            d.id as string,
            {
              canal: d.canal,
            },
          ),
        ],
      };

    case 'limite_automacao.salvar': {
      const existe = esperada > 0;
      return {
        guardas: [
          existe
            ? g(
                'limite_versao',
                `SELECT 1 FROM limites_automaticos WHERE empresa_id = ? AND chave = ? AND versao = ?`,
                emp,
                d.chave,
                esperada,
              )
            : g(
                'limite_inedito',
                `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM limites_automaticos WHERE empresa_id = ? AND chave = ?)`,
                emp,
                d.chave,
              ),
        ],
        escritas: [
          d.acao === 'desativar'
            ? db
                .prepare(`DELETE FROM limites_automaticos WHERE empresa_id = ? AND chave = ?`)
                .bind(emp, d.chave)
            : existe
              ? db
                  .prepare(
                    `UPDATE limites_automaticos SET valor = ?, versao = versao + 1, proposta_id = ?, atualizado_em = ? WHERE empresa_id = ? AND chave = ?`,
                  )
                  .bind(d.valor, p.id, agora, emp, d.chave)
              : db
                  .prepare(
                    `INSERT INTO limites_automaticos (empresa_id, chave, valor, versao, proposta_id, atualizado_em) VALUES (?, ?, ?, 1, ?, ?)`,
                  )
                  .bind(emp, d.chave, d.valor, p.id, agora),
          audit(
            d.acao === 'desativar' ? 'automacao.limite_desativado' : 'automacao.limite_definido',
            'limites_automaticos',
            d.chave as string,
            { chave: d.chave, valor: d.valor ?? null },
          ),
        ],
      };
    }

    case 'resposta_rapida.salvar':
      return {
        guardas: [
          criar
            ? g(
                'resposta_inedita',
                `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM respostas_rapidas WHERE empresa_id = ? AND (id = ? OR titulo = ?))`,
                emp,
                d.id,
                d.titulo,
              )
            : g(
                'resposta_versao',
                `SELECT 1 FROM respostas_rapidas WHERE empresa_id = ? AND id = ? AND versao = ?`,
                emp,
                d.id,
                esperada,
              ),
        ],
        escritas: [
          criar
            ? db
                .prepare(
                  `INSERT INTO respostas_rapidas (id, empresa_id, canal, titulo, texto, ativa, versao, proposta_id, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
                )
                .bind(d.id, emp, n(d.canal), d.titulo, d.texto, d.ativa ? 1 : 0, p.id, agora, agora)
            : db
                .prepare(
                  `UPDATE respostas_rapidas SET canal = ?, titulo = ?, texto = ?, ativa = ?, versao = versao + 1, proposta_id = ?, atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
                )
                .bind(n(d.canal), d.titulo, d.texto, d.ativa ? 1 : 0, p.id, agora, emp, d.id),
          db
            .prepare(
              `INSERT INTO respostas_rapidas_historico (id, empresa_id, resposta_id, versao, dados, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              `resp-${d.id}-${esperada + 1}`,
              emp,
              d.id,
              esperada + 1,
              JSON.stringify(d),
              p.id,
              agora,
            ),
          audit(
            criar ? 'resposta_rapida.criada' : 'resposta_rapida.alterada',
            'respostas_rapidas',
            d.id as string,
            { titulo: d.titulo },
          ),
        ],
      };

    case 'empresa_config.salvar':
      return {
        guardas: [
          criar
            ? g(
                'empresa_config_inedita',
                `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM empresa_config WHERE empresa_id = ? AND dominio = ?)`,
                emp,
                d.dominio,
              )
            : g(
                'empresa_config_versao',
                `SELECT 1 FROM empresa_config WHERE empresa_id = ? AND dominio = ? AND versao = ?`,
                emp,
                d.dominio,
                esperada,
              ),
        ],
        escritas: [
          criar
            ? db
                .prepare(
                  `INSERT INTO empresa_config (empresa_id, dominio, dados, versao, proposta_id, criado_em, atualizado_em) VALUES (?, ?, ?, 1, ?, ?, ?)`,
                )
                .bind(emp, d.dominio, JSON.stringify(d.dados), p.id, agora, agora)
            : db
                .prepare(
                  `UPDATE empresa_config SET dados = ?, versao = versao + 1, proposta_id = ?, atualizado_em = ? WHERE empresa_id = ? AND dominio = ?`,
                )
                .bind(JSON.stringify(d.dados), p.id, agora, emp, d.dominio),
          db
            .prepare(
              `INSERT INTO empresa_config_historico (id, empresa_id, dominio, versao, dados, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              `empresa-${d.dominio}-${esperada + 1}`,
              emp,
              d.dominio,
              esperada + 1,
              JSON.stringify(d.dados),
              p.id,
              agora,
            ),
          audit(
            criar ? 'empresa.configurada' : 'empresa.configuracao_alterada',
            'empresa_config',
            d.dominio as string,
            { dominio: d.dominio },
          ),
        ],
      };

    case 'material.salvar':
      return {
        guardas: [
          criar
            ? g(
                'material_inedito',
                `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM materiais WHERE empresa_id = ? AND id = ?)`,
                emp,
                d.id,
              )
            : g(
                'material_versao',
                `SELECT 1 FROM materiais WHERE empresa_id = ? AND id = ? AND versao = ?`,
                emp,
                d.id,
                esperada,
              ),
        ],
        escritas: [
          criar
            ? db
                .prepare(
                  `INSERT INTO materiais (id, empresa_id, categoria, natureza, nome, descricao, etiquetas, formato_arquivo, localizacao, sha256, status, versao, proposta_id, criado_em, atualizado_em)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
                )
                .bind(
                  d.id,
                  emp,
                  d.categoria,
                  d.natureza,
                  d.nome,
                  n(d.descricao),
                  n(d.etiquetas),
                  n(d.formatoArquivo),
                  n(d.localizacao),
                  n(d.sha256),
                  d.status,
                  p.id,
                  agora,
                  agora,
                )
            : db
                .prepare(
                  `UPDATE materiais SET categoria = ?, natureza = ?, nome = ?, descricao = ?, etiquetas = ?, formato_arquivo = ?, localizacao = ?, sha256 = ?, status = ?, versao = versao + 1, proposta_id = ?, atualizado_em = ?
                   WHERE empresa_id = ? AND id = ?`,
                )
                .bind(
                  d.categoria,
                  d.natureza,
                  d.nome,
                  n(d.descricao),
                  n(d.etiquetas),
                  n(d.formatoArquivo),
                  n(d.localizacao),
                  n(d.sha256),
                  d.status,
                  p.id,
                  agora,
                  emp,
                  d.id,
                ),
          db
            .prepare(
              `INSERT INTO materiais_historico (id, empresa_id, material_id, versao, dados, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              `mat-${d.id}-${esperada + 1}`,
              emp,
              d.id,
              esperada + 1,
              JSON.stringify(d),
              p.id,
              agora,
            ),
          audit(criar ? 'material.criado' : 'material.alterado', 'materiais', d.id as string, {
            natureza: d.natureza,
            categoria: d.categoria,
          }),
        ],
      };

    case 'material.vincular':
      return {
        guardas: [
          g(
            'material_vinculo_conteudo',
            `SELECT 1 FROM conteudos WHERE empresa_id = ? AND id = ?`,
            emp,
            d.conteudoId,
          ),
          g(
            'material_vinculo_material',
            d.acao === 'vincular'
              ? `SELECT 1 FROM materiais WHERE empresa_id = ? AND id = ? AND status = 'ativo'`
              : `SELECT 1 FROM materiais WHERE empresa_id = ? AND id = ?`,
            emp,
            d.materialId,
          ),
        ],
        escritas: [
          d.acao === 'vincular'
            ? db
                .prepare(
                  `INSERT OR IGNORE INTO conteudo_materiais (empresa_id, conteudo_id, material_id, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?)`,
                )
                .bind(emp, d.conteudoId, d.materialId, p.id, agora)
            : db
                .prepare(
                  `DELETE FROM conteudo_materiais WHERE empresa_id = ? AND conteudo_id = ? AND material_id = ?`,
                )
                .bind(emp, d.conteudoId, d.materialId),
          audit(
            d.acao === 'vincular' ? 'material.vinculado' : 'material.desvinculado',
            'conteudo_materiais',
            `${d.conteudoId}:${d.materialId}`,
            { conteudo: d.conteudoId, material: d.materialId },
          ),
        ],
      };

    case 'metrica_conteudo.registrar':
      return {
        guardas: [
          g(
            'metrica_conteudo_existe',
            `SELECT 1 FROM conteudos WHERE empresa_id = ? AND id = ? AND status <> 'cancelado'`,
            emp,
            d.conteudoId,
          ),
          ...(d.substituiId
            ? [
                g(
                  'metrica_substituida_valida',
                  `SELECT 1 FROM metricas_conteudo WHERE empresa_id = ? AND id = ? AND conteudo_id = ?
                      AND NOT EXISTS (SELECT 1 FROM metricas_conteudo WHERE empresa_id = ? AND substitui_id = ?)`,
                  emp,
                  d.substituiId,
                  d.conteudoId,
                  emp,
                  d.substituiId,
                ),
              ]
            : []),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO metricas_conteudo (id, empresa_id, conteudo_id, plataforma, periodo_inicio, periodo_fim, alcance, visualizacoes, curtidas, comentarios, compartilhamentos, conversoes, evidencia, evidencia_conversoes, substitui_id, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.conteudoId,
              d.plataforma,
              d.periodoInicio,
              d.periodoFim,
              n(d.alcance),
              n(d.visualizacoes),
              n(d.curtidas),
              n(d.comentarios),
              n(d.compartilhamentos),
              n(d.conversoes),
              d.evidencia,
              n(d.evidenciaConversoes),
              n(d.substituiId),
              p.id,
              agora,
            ),
          audit('conteudo.metricas_registradas', 'metricas_conteudo', d.id as string, {
            conteudo: d.conteudoId,
            periodo: [d.periodoInicio, d.periodoFim],
          }),
        ],
      };

    case 'cliente.salvar':
      return {
        guardas: [
          criar
            ? g(
                'cliente_inedito',
                `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE empresa_id = ? AND id = ?)`,
                emp,
                d.id,
              )
            : g(
                'cliente_versao',
                `SELECT 1 FROM clientes WHERE empresa_id = ? AND id = ? AND versao = ?`,
                emp,
                d.id,
                esperada,
              ),
        ],
        escritas: [
          criar
            ? db
                .prepare(
                  `INSERT INTO clientes (id, empresa_id, cliente_nome, cliente_contato, cliente_observacoes, canal, ativo, versao, proposta_id, criado_em, atualizado_em)
                   VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
                )
                .bind(
                  d.id,
                  emp,
                  d.nome,
                  n(d.contato),
                  n(d.observacoes),
                  n(d.canal),
                  d.ativo ? 1 : 0,
                  p.id,
                  agora,
                  agora,
                )
            : db
                .prepare(
                  `UPDATE clientes SET cliente_nome = ?, cliente_contato = ?, cliente_observacoes = ?, canal = ?, ativo = ?, versao = versao + 1, proposta_id = ?, atualizado_em = ?
                   WHERE empresa_id = ? AND id = ?`,
                )
                .bind(
                  d.nome,
                  n(d.contato),
                  n(d.observacoes),
                  n(d.canal),
                  d.ativo ? 1 : 0,
                  p.id,
                  agora,
                  emp,
                  d.id,
                ),
          // Auditoria SEM dados pessoais: só o identificador e o estado.
          audit(criar ? 'cliente.criado' : 'cliente.alterado', 'clientes', d.id as string, {
            ativo: d.ativo,
          }),
        ],
      };

    case 'atendimento.salvar':
      return {
        guardas: [
          g(
            'cliente_existe',
            `SELECT 1 FROM clientes WHERE empresa_id = ? AND id = ?`,
            emp,
            d.clienteId,
          ),
          criar
            ? g(
                'atendimento_inedito',
                `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM atendimentos WHERE empresa_id = ? AND id = ?)`,
                emp,
                d.id,
              )
            : g(
                'atendimento_versao',
                `SELECT 1 FROM atendimentos WHERE empresa_id = ? AND id = ? AND versao = ?`,
                emp,
                d.id,
                esperada,
              ),
        ],
        escritas: [
          criar
            ? db
                .prepare(
                  `INSERT INTO atendimentos (id, empresa_id, cliente_id, canal, data, observacoes, cliente_mensagem_rascunho, status, pedido_id, versao, proposta_id, criado_em, atualizado_em)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
                )
                .bind(
                  d.id,
                  emp,
                  d.clienteId,
                  d.canal,
                  d.data,
                  d.observacoes,
                  n(d.rascunho),
                  d.status,
                  n(d.pedidoId),
                  p.id,
                  agora,
                  agora,
                )
            : db
                .prepare(
                  `UPDATE atendimentos SET canal = ?, data = ?, observacoes = ?, cliente_mensagem_rascunho = ?, status = ?, pedido_id = ?, versao = versao + 1, proposta_id = ?, atualizado_em = ?
                   WHERE empresa_id = ? AND id = ?`,
                )
                .bind(
                  d.canal,
                  d.data,
                  d.observacoes,
                  n(d.rascunho),
                  d.status,
                  n(d.pedidoId),
                  p.id,
                  agora,
                  emp,
                  d.id,
                ),
          audit(
            criar ? 'atendimento.registrado' : 'atendimento.alterado',
            'atendimentos',
            d.id as string,
            { status: d.status, canal: d.canal },
          ),
        ],
      };

    default:
      return null;
  }
}
