import { guardaCondicao } from '../db/lote';
import { auditoria, evento } from './auditar';
import {
  atualizarLote,
  movimento,
  SQL_LOTE_LIBERADO,
  type ContextoEstoque,
  type InstrucoesEfeito,
} from './efeitos-estoque';
import type { EfeitoBanco } from './tipos';

/**
 * Efeitos da Fase 02C-1: pedidos, reservas de pedido, baixa de venda, entregas, faturamento
 * gerencial (Q9), ocorrências divergentes (B3), cancelamentos, devoluções, títulos (B2) e
 * compromissos. Mesmo contrato da 02B: GUARDAS (revalidadas na decisão, sem gravar) e
 * ESCRITAS (no lote atômico, precedidas pelas mesmas guardas).
 */
type D = Record<string, unknown>;
const n = (v: unknown) => (v === undefined ? null : (v as string | number | null));
const ESTADOS_ENTREGAVEIS = `('confirmado', 'em_producao', 'pronto')`;

export function instrucoesPedidos(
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

  switch (efeito.tipo as string) {
    case 'preco_acordado.registrar':
      return {
        guardas: [
          g(
            'produto_existe',
            `SELECT 1 FROM produtos WHERE empresa_id = ? AND id = ? AND ativo = 1`,
            emp,
            d.produtoId,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO precos_acordados (id, empresa_id, produto_id, preco_centavos, preco_vigente_centavos, motivo, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.produtoId,
              d.precoCentavos,
              n(d.precoVigenteCentavos),
              d.motivo,
              p.id,
              agora,
            ),
          audit('preco.acordado_excecao', 'precos_acordados', d.id as string, {
            produto: d.produtoId,
            preco: d.precoCentavos,
            vigente: d.precoVigenteCentavos,
            motivo: d.motivo,
          }),
        ],
      };

    case 'pedido_cliente.vincular':
      return {
        guardas: [
          g(
            'pedido_sem_vinculo',
            `SELECT 1 FROM pedidos p WHERE p.empresa_id = ? AND p.id = ?
               AND NOT EXISTS (SELECT 1 FROM pedido_clientes v WHERE v.empresa_id = p.empresa_id AND v.pedido_id = p.id)`,
            emp,
            d.pedidoId,
          ),
          g(
            'cliente_ativo_do_vinculo',
            `SELECT 1 FROM clientes WHERE empresa_id = ? AND id = ? AND ativo = 1`,
            emp,
            d.clienteId,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO pedido_clientes (empresa_id, pedido_id, cliente_id, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?)`,
            )
            .bind(emp, d.pedidoId, d.clienteId, p.id, agora),
          audit('pedido.cliente_vinculado', 'pedido_clientes', d.pedidoId as string, {
            cliente: d.clienteId,
          }),
        ],
      };

    case 'pedido_origem.registrar':
      return {
        guardas: [
          g(
            'pedido_sem_origem',
            `SELECT 1 FROM pedidos p WHERE p.empresa_id = ? AND p.id = ?
               AND NOT EXISTS (SELECT 1 FROM pedido_origens o WHERE o.empresa_id = p.empresa_id AND o.pedido_id = p.id)`,
            emp,
            d.pedidoId,
          ),
          g(
            'campanha_existente',
            `SELECT 1 FROM conteudos WHERE empresa_id = ? AND id = ? AND categoria = 'campanha' AND status <> 'cancelado'`,
            emp,
            d.campanhaId,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO pedido_origens (empresa_id, pedido_id, campanha_id, evidencia_tipo, referencia, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(emp, d.pedidoId, d.campanhaId, d.evidenciaTipo, d.referencia, p.id, agora),
          audit('pedido.origem_registrada', 'pedido_origens', d.pedidoId as string, {
            campanha: d.campanhaId,
            tipo: d.evidenciaTipo,
          }),
        ],
      };

    case 'pedido.criar': {
      const itens = d.itens as {
        id: string;
        ordem: number;
        produtoId: string;
        q: number;
        preco: number;
        produtoVersao: number | null;
        precoAcordadoId: string | null;
      }[];
      return {
        // Preço vigente não pode ter mudado desde a proposta (versão do produto); exceção aprovada.
        guardas: [
          ...(d.clienteId
            ? [
                g(
                  'cliente_do_pedido_ativo',
                  `SELECT 1 FROM clientes WHERE empresa_id = ? AND id = ? AND ativo = 1`,
                  emp,
                  d.clienteId,
                ),
              ]
            : []),
          ...itens.map((i) =>
            i.produtoVersao !== null
              ? g(
                  'preco_vigente_inalterado',
                  `SELECT 1 FROM produtos WHERE empresa_id = ? AND id = ? AND versao = ? AND ativo = 1`,
                  emp,
                  i.produtoId,
                  i.produtoVersao,
                )
              : g(
                  'preco_acordado_aprovado',
                  `SELECT 1 FROM precos_acordados WHERE empresa_id = ? AND id = ? AND produto_id = ? AND preco_centavos = ?`,
                  emp,
                  i.precoAcordadoId,
                  i.produtoId,
                  i.preco,
                ),
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO pedidos (id, empresa_id, origem, cliente_nome, cliente_contato, canal, data_pedido, data_entrega_prevista,
                 modalidade, estado, observacoes, versao, entrada_id, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmado', ?, 1, ?, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.origem,
              n(d.clienteNome),
              n(d.clienteContato),
              n(d.canal),
              d.dataPedido,
              d.dataEntregaPrevista,
              d.modalidade,
              n(d.observacoes),
              n(d.entradaId),
              p.id,
              agora,
            ),
          ...(d.clienteId
            ? [
                db
                  .prepare(
                    `INSERT INTO pedido_clientes (empresa_id, pedido_id, cliente_id, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?)`,
                  )
                  .bind(emp, d.id, d.clienteId, p.id, agora),
              ]
            : []),
          ...itens.map((i) =>
            db
              .prepare(
                `INSERT INTO pedido_itens (id, empresa_id, pedido_id, ordem, produto_id, quantidade, preco_unitario_centavos, produto_versao, preco_acordado_id, total_centavos)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(
                i.id,
                emp,
                d.id,
                i.ordem,
                i.produtoId,
                i.q,
                i.preco,
                n(i.produtoVersao),
                n(i.precoAcordadoId),
                i.q * i.preco,
              ),
          ),
          // Entrega prevista é COMPROMISSO persistente (não só alerta).
          db
            .prepare(
              `INSERT INTO compromissos (id, empresa_id, tipo, origem_tipo, origem_id, responsavel, descricao, prazo, estado, versao, proposta_id, criado_em)
               VALUES (?, ?, 'entrega', 'pedido', ?, 'atendimento', ?, ?, 'pendente', 1, ?, ?)`,
            )
            .bind(
              d.compromissoId,
              emp,
              d.id,
              `Entrega/retirada do pedido ${d.id as string}`,
              d.dataEntregaPrevista,
              p.id,
              agora,
            ),
          audit('pedido.confirmado', 'pedidos', d.id as string, {
            origem: d.origem,
            itens: itens.length,
            faturamento: false,
          }),
        ],
      };
    }

    case 'titulo.criar': {
      const parcelas = d.parcelas as {
        id: string;
        numero: number;
        vencimento: string;
        valor: number;
      }[];
      return {
        guardas: [],
        escritas: [
          db
            .prepare(
              `INSERT INTO titulos (id, empresa_id, natureza, origem_tipo, origem_id, competencia, descricao, categoria, contraparte,
                 valor_original_centavos, estado, renegocia_titulo_id, versao, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aberto', ?, 1, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.natureza,
              d.origemTipo,
              d.origemId,
              d.competencia,
              d.descricao,
              n(d.categoria) ?? 'a_classificar',
              n(d.contraparte),
              d.valor,
              n(d.renegociaTituloId),
              p.id,
              agora,
            ),
          ...parcelas.map((x) =>
            db
              .prepare(
                // Parcela original: data efetiva = competência do título (Auditoria 013).
                `INSERT INTO parcelas (id, empresa_id, titulo_id, numero, vencimento, valor_centavos, proposta_id, criado_em, data_efetiva) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(x.id, emp, d.id, x.numero, x.vencimento, x.valor, p.id, agora, d.competencia),
          ),
          // Soma das parcelas = valor do título, conferida DENTRO do lote.
          g(
            'parcelas_somam_titulo',
            `SELECT 1 WHERE (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcelas WHERE empresa_id = ? AND titulo_id = ?) = ?`,
            emp,
            d.id,
            d.valor,
          ),
          // Compromisso de pedido só para pedido existente (mesmo lote, mesma empresa).
          ...(d.origemTipo === 'pedido'
            ? [
                g(
                  'titulo_pedido_existe',
                  `SELECT 1 FROM pedidos WHERE empresa_id = ? AND id = ?`,
                  emp,
                  d.origemId,
                ),
              ]
            : []),
          ...(d.origemTipo === 'compra'
            ? [
                g(
                  'titulo_compra_existe',
                  `SELECT 1 FROM compras WHERE empresa_id = ? AND id = ?`,
                  emp,
                  d.origemId,
                ),
              ]
            : []),
          audit('titulo.criado', 'titulos', d.id as string, {
            natureza: d.natureza,
            origem: `${d.origemTipo as string}:${d.origemId as string}`,
            valor: d.valor,
            parcelas: parcelas.length,
            faturamento: false,
          }),
        ],
      };
    }

    case 'titulo.ajustar': {
      const ajustes = d.ajustes as {
        id: string;
        parcelaId: string;
        valor: number;
        liquidoEsperado: number;
      }[];
      return {
        // Líquido de cada parcela igual ao visto na proposta (concorrência de ajustes).
        guardas: [
          g(
            'titulo_aberto',
            `SELECT 1 FROM titulos WHERE empresa_id = ? AND id = ? AND estado = 'aberto'`,
            emp,
            d.tituloId,
          ),
          ...ajustes.map((a) =>
            g(
              'parcela_liquido_esperado',
              `SELECT 1 FROM parcelas pa WHERE pa.empresa_id = ? AND pa.id = ? AND pa.titulo_id = ?
                 AND pa.valor_centavos + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes aj WHERE aj.empresa_id = pa.empresa_id AND aj.parcela_id = pa.id) = ?`,
              emp,
              a.parcelaId,
              d.tituloId,
              a.liquidoEsperado,
            ),
          ),
        ],
        escritas: [
          ...ajustes.map((a) =>
            db
              .prepare(
                `INSERT INTO parcela_ajustes (id, empresa_id, parcela_id, valor_centavos, motivo, referencia_tipo, referencia_id, proposta_id, criado_em, data_efetiva)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(
                a.id,
                emp,
                a.parcelaId,
                a.valor,
                d.motivo,
                d.referenciaTipo,
                d.referenciaId,
                p.id,
                agora,
                d.dataEfetiva,
              ),
          ),
          audit('titulo.ajustado', 'titulos', d.tituloId as string, {
            motivo: d.motivo,
            reducao: d.reducao,
            nao_aplicado: d.naoAplicado,
          }),
        ],
      };
    }

    case 'reserva_pedido.criar':
      return {
        guardas: [
          // Lote liberado HOJE e até a data prevista de entrega (validade > maior das duas).
          g(
            'reserva_pedido_lote_liberado',
            `SELECT 1 FROM lotes WHERE empresa_id = ? AND id = ? AND versao = ? AND ${SQL_LOTE_LIBERADO} AND saldo_milesimos - reservado_milesimos >= ?`,
            emp,
            d.loteId,
            n(d.versaoEsperada),
            (d.dataEntrega as string) > c.hoje ? d.dataEntrega : c.hoje,
            d.q,
          ),
        ],
        escritas: [
          // Guardas sobre o PEDIDO rodam no lote (o pedido pode nascer no mesmo grupo de aprovação).
          g(
            'reserva_pedido_entregavel',
            `SELECT 1 FROM pedidos WHERE empresa_id = ? AND id = ? AND estado IN ${ESTADOS_ENTREGAVEIS}`,
            emp,
            d.pedidoId,
          ),
          // Nunca reservar além do saldo a entregar do item.
          g(
            'reserva_pedido_saldo_item',
            `SELECT 1 FROM pedido_itens i WHERE i.empresa_id = ? AND i.id = ?
               AND (SELECT COALESCE(SUM(restante_milesimos), 0) FROM reservas_pedido r WHERE r.empresa_id = i.empresa_id AND r.pedido_item_id = i.id AND r.estado = 'ativa')
                 + 1000 * (SELECT COALESCE(SUM(quantidade), 0) FROM entrega_itens e WHERE e.empresa_id = i.empresa_id AND e.pedido_item_id = i.id)
                 + 1000 * (SELECT COALESCE(SUM(quantidade), 0) FROM pedido_cancelamentos x WHERE x.empresa_id = i.empresa_id AND x.pedido_item_id = i.id)
                 + ? <= 1000 * i.quantidade`,
            emp,
            d.pedidoItemId,
            d.q,
          ),
          db
            .prepare(
              `INSERT INTO reservas_pedido (id, empresa_id, lote_id, pedido_id, pedido_item_id, quantidade_milesimos, restante_milesimos, estado, versao, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, 'ativa', 1, ?, ?)`,
            )
            .bind(d.id, emp, d.loteId, d.pedidoId, d.pedidoItemId, d.q, d.q, p.id, agora),
          movimento(c, {
            id: d.movimentoId as string,
            loteId: d.loteId as string,
            tipo: 'reserva',
            q: d.q as number,
            fisico: 0,
            reservado: 1,
            refTipo: 'pedido',
            refId: d.pedidoId as string,
          }),
          atualizarLote(c, d.loteId as string, 0, d.q as number),
          audit('reserva_pedido.criada', 'reservas_pedido', d.id as string, {
            lote: d.loteId,
            pedido: d.pedidoId,
            quantidade: d.q,
          }),
        ],
      };

    case 'reserva_pedido.liberar':
      return {
        guardas: [
          g(
            'reserva_pedido_ativa',
            `SELECT 1 FROM reservas_pedido WHERE empresa_id = ? AND id = ? AND estado = 'ativa' AND restante_milesimos = ? AND versao = ?`,
            emp,
            d.reservaId,
            d.restante,
            d.versaoEsperada,
          ),
        ],
        escritas: [
          movimento(c, {
            id: d.movimentoId as string,
            loteId: d.loteId as string,
            tipo: 'liberacao_reserva',
            q: d.restante as number,
            fisico: 0,
            reservado: -1,
            refTipo: 'pedido',
            refId: d.reservaId as string,
            motivo: d.motivo,
          }),
          atualizarLote(c, d.loteId as string, 0, -(d.restante as number)),
          db
            .prepare(
              `UPDATE reservas_pedido SET restante_milesimos = 0, estado = 'liberada', versao = versao + 1 WHERE empresa_id = ? AND id = ?`,
            )
            .bind(emp, d.reservaId),
          audit('reserva_pedido.liberada', 'reservas_pedido', d.reservaId as string, {
            quantidade: d.restante,
            motivo: d.motivo,
          }),
        ],
      };

    case 'venda.baixar': {
      // Produção: baixa física na entrega (reserva NÃO é baixa). Lotes liberados na data EFETIVA.
      const consumos = d.consumos as {
        movimentoId: string;
        loteId: string;
        loteVersao: number;
        q: number;
        reservaPedidoId: string | null;
      }[];
      const reservas = d.reservas as {
        reservaId: string;
        loteId: string;
        restante: number;
        versao: number;
        consumido: number;
        liberar: number;
        liberacaoMovId: string;
      }[];
      const livrePorLote = new Map<string, number>();
      for (const k of consumos)
        if (!k.reservaPedidoId) livrePorLote.set(k.loteId, (livrePorLote.get(k.loteId) ?? 0) + k.q);
      const guardas = [
        ...[...new Set(consumos.map((k) => k.loteId))].map((loteId) =>
          g(
            'venda_lote_liberado',
            `SELECT 1 FROM lotes WHERE empresa_id = ? AND id = ? AND versao = ? AND item_tipo = 'produto' AND ${SQL_LOTE_LIBERADO}
               AND saldo_milesimos - reservado_milesimos >= ? AND (fabricado_em IS NULL OR fabricado_em <= ?)`,
            emp,
            loteId,
            n(consumos.find((k) => k.loteId === loteId)?.loteVersao),
            d.dataEfetiva,
            livrePorLote.get(loteId) ?? 0,
            // Lote fabricado depois da data efetiva não pode ter sido o entregue (nada inventado).
            d.dataEfetiva,
          ),
        ),
        ...reservas.map((r) =>
          g(
            'reserva_pedido_propria',
            `SELECT 1 FROM reservas_pedido WHERE empresa_id = ? AND id = ? AND pedido_id = ? AND estado = 'ativa' AND restante_milesimos = ? AND versao = ?`,
            emp,
            r.reservaId,
            d.pedidoId,
            r.restante,
            r.versao,
          ),
        ),
      ];
      const escritas: D1PreparedStatement[] = [];
      for (const k of consumos) {
        const reservado = k.reservaPedidoId !== null;
        escritas.push(
          movimento(c, {
            id: k.movimentoId,
            loteId: k.loteId,
            tipo: reservado ? 'saida_venda_reservada' : 'saida_venda',
            q: k.q,
            fisico: -1,
            reservado: reservado ? -1 : 0,
            refTipo: 'entrega',
            refId: d.entregaId as string,
          }),
          atualizarLote(c, k.loteId, -k.q, reservado ? -k.q : 0),
        );
      }
      for (const r of reservas) {
        if (r.liberar > 0)
          escritas.push(
            movimento(c, {
              id: r.liberacaoMovId,
              loteId: r.loteId,
              tipo: 'liberacao_reserva',
              q: r.liberar,
              fisico: 0,
              reservado: -1,
              refTipo: 'entrega',
              refId: d.entregaId as string,
            }),
            atualizarLote(c, r.loteId, 0, -r.liberar),
          );
        const resta = r.restante - r.consumido - r.liberar;
        escritas.push(
          db
            .prepare(
              `UPDATE reservas_pedido SET restante_milesimos = ?, estado = ?, versao = versao + 1 WHERE empresa_id = ? AND id = ?`,
            )
            .bind(
              resta,
              resta > 0 ? 'ativa' : r.consumido > 0 ? 'consumida' : 'liberada',
              emp,
              r.reservaId,
            ),
        );
      }
      escritas.push(
        audit('estoque.baixa_venda', 'entregas', d.entregaId as string, {
          lotes: consumos.map((k) => k.loteId),
          data_efetiva: d.dataEfetiva,
        }),
      );
      return { guardas, escritas };
    }

    case 'entrega.registrar': {
      const itens = d.itens as {
        id: string;
        pedidoItemId: string;
        loteId: string;
        q: number;
        movimentoId: string;
        reservaPedidoId: string | null;
        preco: number;
        fatoId: string;
      }[];
      const guardaPedido = g(
        'entrega_pedido_versao',
        `SELECT 1 FROM pedidos WHERE empresa_id = ? AND id = ? AND versao = ? AND estado IN ${ESTADOS_ENTREGAVEIS}`,
        emp,
        d.pedidoId,
        d.pedidoVersao,
      );
      // Venda de balcão: o pedido nasce no MESMO conjunto atômico; a guarda roda depois dele.
      const guardas = [
        ...(d.pedidoNovo ? [] : [guardaPedido]),
        ...(d.ocorrenciaId
          ? [
              g(
                'ocorrencia_pendente',
                `SELECT 1 FROM ocorrencias_entrega WHERE empresa_id = ? AND id = ? AND pedido_id = ? AND estado = 'pendente' AND versao = ? AND data_efetiva = ?`,
                emp,
                d.ocorrenciaId,
                d.pedidoId,
                d.ocorrenciaVersao,
                d.dataEfetiva,
              ),
            ]
          : []),
      ];
      return {
        guardas,
        escritas: [
          ...(d.pedidoNovo ? [guardaPedido] : []),
          db
            .prepare(
              `INSERT INTO entregas (id, empresa_id, pedido_id, data_efetiva, evidencia, ocorrencia_id, proposta_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.pedidoId,
              d.dataEfetiva,
              d.evidencia,
              n(d.ocorrenciaId),
              p.id,
              agora,
            ),
          ...itens.flatMap((i) => [
            db
              .prepare(
                `INSERT INTO entrega_itens (id, empresa_id, entrega_id, pedido_item_id, lote_id, quantidade, movimento_id, reserva_pedido_id, preco_unitario_centavos, valor_centavos)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(
                i.id,
                emp,
                d.id,
                i.pedidoItemId,
                i.loteId,
                i.q,
                i.movimentoId,
                n(i.reservaPedidoId),
                i.preco,
                i.q * i.preco,
              ),
            // Q9: reconhecimento gerencial na entrega, competência na data EFETIVA.
            db
              .prepare(
                `INSERT INTO faturamento_fatos (id, empresa_id, tipo, sinal, pedido_id, entrega_item_id, competencia, valor_centavos, proposta_id, criado_em)
                 VALUES (?, ?, 'reconhecimento', 1, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(i.fatoId, emp, d.pedidoId, i.id, d.dataEfetiva, i.q * i.preco, p.id, agora),
            // Q7: custo unitário vigente NA ENTREGA, preservado (NULL = desconhecido; nunca zero).
            db
              .prepare(
                `INSERT INTO custo_venda_historico (id, empresa_id, entrega_item_id, produto_id, custo_unitario_exato, ficha_id, ficha_status, registrado_em)
                 SELECT ?, ?, ?, pi.produto_id, f.unitario_exato, f.id, f.status, ?
                   FROM pedido_itens pi
                   LEFT JOIN fichas_tecnicas f ON f.id = (
                     SELECT f2.id FROM fichas_tecnicas f2
                       JOIN receita_versoes v ON v.id = f2.receita_versao_id AND v.empresa_id = f2.empresa_id
                       JOIN receitas r ON r.id = v.receita_id AND r.empresa_id = v.empresa_id
                      WHERE f2.empresa_id = pi.empresa_id AND r.produto_id = pi.produto_id AND v.status = 'vigente'
                      ORDER BY f2.calculada_em DESC, f2.id DESC LIMIT 1)
                  WHERE pi.id = ? AND pi.empresa_id = ?`,
              )
              .bind(`cvh-${i.id}`, emp, i.id, agora, i.pedidoItemId, emp),
          ]),
          db
            .prepare(
              `UPDATE pedidos SET estado = ?, versao = versao + 1 WHERE empresa_id = ? AND id = ?`,
            )
            .bind(d.novoEstado, emp, d.pedidoId),
          ...(d.concluirCompromisso
            ? [
                db
                  .prepare(
                    `UPDATE compromissos SET estado = 'concluido', evidencia_conclusao = ?, versao = versao + 1, concluido_em = ?
                      WHERE empresa_id = ? AND tipo = 'entrega' AND origem_tipo = 'pedido' AND origem_id = ? AND estado = 'pendente'`,
                  )
                  .bind(
                    `entrega ${d.id as string}: ${d.evidencia as string}`,
                    agora,
                    emp,
                    d.pedidoId,
                  ),
              ]
            : []),
          ...(d.ocorrenciaId
            ? [
                db
                  .prepare(
                    `UPDATE ocorrencias_entrega SET estado = 'regularizada', entrega_id = ?, versao = versao + 1 WHERE empresa_id = ? AND id = ?`,
                  )
                  .bind(d.id, emp, d.ocorrenciaId),
              ]
            : []),
          audit('entrega.confirmada', 'entregas', d.id as string, {
            pedido: d.pedidoId,
            data_efetiva: d.dataEfetiva,
            itens: itens.length,
            faturamento_centavos: itens.reduce((t, i) => t + i.q * i.preco, 0),
            regulariza: d.ocorrenciaId ?? null,
          }),
          evento(db, {
            empresaId: emp,
            agora,
            tipo: 'venda.confirmada',
            objetoTipo: 'entrega',
            objetoId: d.id as string,
            objetoVersao: 1,
            correlacaoId: c.correlacaoId,
            causaId: p.id,
            payload: { pedidoId: d.pedidoId, entregaId: d.id },
          }),
        ],
      };
    }

    case 'ocorrencia_entrega.registrar':
      return {
        guardas: [
          g(
            'ocorrencia_inedita',
            `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM ocorrencias_entrega WHERE empresa_id = ? AND chave_negocio = ?)`,
            emp,
            d.chaveNegocio,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO ocorrencias_entrega (id, empresa_id, pedido_id, chave_negocio, data_efetiva, evidencia, itens, valor_relatado_centavos, motivo, estado, versao, entrada_id, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendente', 1, ?, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.pedidoId,
              d.chaveNegocio,
              d.dataEfetiva,
              d.evidencia,
              JSON.stringify(d.itens),
              d.valorRelatado,
              d.motivo,
              n(d.entradaId),
              p.id,
              agora,
            ),
          audit('entrega.ocorrencia_divergente', 'ocorrencias_entrega', d.id as string, {
            pedido: d.pedidoId,
            data_efetiva: d.dataEfetiva,
            valor_relatado: d.valorRelatado,
            motivo: d.motivo,
            faturamento_confirmado: false,
          }),
        ],
      };

    case 'pedido.cancelar': {
      const itens = d.itens as { cancelamentoId: string; pedidoItemId: string; q: number }[];
      const liberacoes = d.liberacoes as {
        reservaId: string;
        loteId: string;
        restante: number;
        versao: number;
        movimentoId: string;
      }[];
      return {
        guardas: [
          g(
            'cancelar_pedido_versao',
            `SELECT 1 FROM pedidos WHERE empresa_id = ? AND id = ? AND versao = ? AND estado IN ${ESTADOS_ENTREGAVEIS}`,
            emp,
            d.pedidoId,
            d.pedidoVersao,
          ),
          ...liberacoes.map((r) =>
            g(
              'cancelar_reserva_ativa',
              `SELECT 1 FROM reservas_pedido WHERE empresa_id = ? AND id = ? AND estado = 'ativa' AND restante_milesimos = ? AND versao = ?`,
              emp,
              r.reservaId,
              r.restante,
              r.versao,
            ),
          ),
        ],
        escritas: [
          ...itens.map((i) =>
            db
              .prepare(
                `INSERT INTO pedido_cancelamentos (id, empresa_id, pedido_item_id, quantidade, motivo, proposta_id, criado_em, data_efetiva) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(
                i.cancelamentoId,
                emp,
                i.pedidoItemId,
                i.q,
                d.motivo,
                p.id,
                agora,
                d.dataEfetiva,
              ),
          ),
          ...liberacoes.flatMap((r) => [
            movimento(c, {
              id: r.movimentoId,
              loteId: r.loteId,
              tipo: 'liberacao_reserva',
              q: r.restante,
              fisico: 0,
              reservado: -1,
              refTipo: 'pedido',
              refId: d.pedidoId as string,
              motivo: d.motivo,
            }),
            atualizarLote(c, r.loteId, 0, -r.restante),
            db
              .prepare(
                `UPDATE reservas_pedido SET restante_milesimos = 0, estado = 'liberada', versao = versao + 1 WHERE empresa_id = ? AND id = ?`,
              )
              .bind(emp, r.reservaId),
          ]),
          db
            .prepare(
              `UPDATE pedidos SET estado = ?, versao = versao + 1 WHERE empresa_id = ? AND id = ?`,
            )
            .bind(d.novoEstado, emp, d.pedidoId),
          ...(d.encerrarCompromisso
            ? [
                db
                  .prepare(
                    `UPDATE compromissos SET estado = ?, motivo_cancelamento = ?, evidencia_conclusao = ?, versao = versao + 1, concluido_em = ?
                      WHERE empresa_id = ? AND tipo = 'entrega' AND origem_tipo = 'pedido' AND origem_id = ? AND estado = 'pendente'`,
                  )
                  .bind(
                    d.novoEstado === 'cancelado' ? 'cancelado' : 'concluido',
                    d.novoEstado === 'cancelado' ? d.motivo : null,
                    d.novoEstado === 'cancelado' ? null : `saldo cancelado: ${d.motivo as string}`,
                    agora,
                    emp,
                    d.pedidoId,
                  ),
              ]
            : []),
          audit('pedido.saldo_cancelado', 'pedidos', d.pedidoId as string, {
            itens,
            motivo: d.motivo,
            estado: d.novoEstado,
            caixa_estornado: false,
          }),
        ],
      };
    }

    case 'devolucao.registrar':
      return {
        guardas: [
          g(
            'devolucao_pedido_versao',
            `SELECT 1 FROM pedidos WHERE empresa_id = ? AND id = ? AND versao = ?`,
            emp,
            d.pedidoId,
            d.pedidoVersao,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO devolucoes (id, empresa_id, entrega_item_id, pedido_id, quantidade, tipo, destino_fisico, data_efetiva, motivo, evidencia, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.entregaItemId,
              d.pedidoId,
              d.q,
              d.tipoDevolucao,
              d.destinoFisico,
              d.dataEfetiva,
              d.motivo,
              d.evidencia,
              p.id,
              agora,
            ),
          db
            .prepare(
              `INSERT INTO faturamento_fatos (id, empresa_id, tipo, sinal, pedido_id, entrega_item_id, devolucao_id, competencia, valor_centavos, proposta_id, criado_em)
               VALUES (?, ?, 'devolucao', -1, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              d.fatoId,
              emp,
              d.pedidoId,
              d.entregaItemId,
              d.id,
              d.dataEfetiva,
              d.valor,
              p.id,
              agora,
            ),
          db
            .prepare(
              `UPDATE pedidos SET estado = ?, versao = versao + 1 WHERE empresa_id = ? AND id = ?`,
            )
            .bind(d.novoEstado, emp, d.pedidoId),
          audit('pedido.devolucao', 'devolucoes', d.id as string, {
            quantidade: d.q,
            tipo: d.tipoDevolucao,
            destino: d.destinoFisico,
            retorno_ao_estoque: false,
          }),
        ],
      };

    case 'compromisso.criar':
      return {
        guardas: [],
        escritas: [
          db
            .prepare(
              `INSERT INTO compromissos (id, empresa_id, tipo, origem_tipo, origem_id, responsavel, descricao, prazo, estado, versao, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendente', 1, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.tipo,
              d.origemTipo,
              d.origemId,
              d.responsavel,
              d.descricao,
              n(d.prazo),
              p.id,
              agora,
            ),
          audit('compromisso.criado', 'compromissos', d.id as string, {
            tipo: d.tipo,
            prazo: d.prazo,
            responsavel: d.responsavel,
          }),
        ],
      };

    case 'rotina.criar':
      return {
        guardas: [],
        escritas: [
          db
            .prepare(
              `INSERT INTO rotinas (id, empresa_id, tipo, titulo, descricao, responsavel, frequencia, intervalo, dias_semana, dia_do_mes, inicio, fim, antecedencia_dias, estado, versao, proposta_id, criado_em, atualizado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativa', 1, ?, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.tipo,
              d.titulo,
              n(d.descricao),
              d.responsavel,
              d.frequencia,
              d.intervalo,
              n(d.diasSemana),
              n(d.diaDoMes),
              d.inicio,
              n(d.fim),
              n(d.antecedenciaDias),
              p.id,
              agora,
              agora,
            ),
          audit('rotina.criada', 'rotinas', d.id as string, {
            tipo: d.tipo,
            frequencia: d.frequencia,
            inicio: d.inicio,
            fim: d.fim,
          }),
        ],
      };

    case 'rotina.estado':
      return {
        guardas: [
          g(
            'rotina_versao',
            `SELECT 1 FROM rotinas WHERE empresa_id = ? AND id = ? AND versao = ? AND estado <> 'encerrada'`,
            emp,
            d.id,
            d.versaoEsperada,
          ),
        ],
        escritas: [
          db
            .prepare(
              `UPDATE rotinas SET estado = ?, versao = versao + 1, atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
            )
            .bind(d.estado, agora, emp, d.id),
          audit(`rotina.${d.estado as string}`, 'rotinas', d.id as string, {}),
        ],
      };

    case 'rotina.ocorrencia':
      return {
        guardas: [
          g(
            'rotina_ativa',
            `SELECT 1 FROM rotinas WHERE empresa_id = ? AND id = ? AND versao = ? AND estado = 'ativa'`,
            emp,
            d.id,
            d.versaoEsperada,
          ),
          g(
            'ocorrencia_nao_registrada',
            `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM rotinas_ocorrencias WHERE empresa_id = ? AND rotina_id = ? AND data = ?)`,
            emp,
            d.id,
            d.data,
          ),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO rotinas_ocorrencias (empresa_id, rotina_id, data, estado, evidencia, motivo, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(emp, d.id, d.data, d.estado, n(d.evidencia), n(d.motivo), p.id, agora),
          audit(`rotina.ocorrencia_${d.estado as string}`, 'rotinas', d.id as string, {
            data: d.data,
          }),
        ],
      };

    case 'compromisso.encerrar':
      return {
        guardas: [
          g(
            'compromisso_versao',
            `SELECT 1 FROM compromissos WHERE empresa_id = ? AND id = ? AND versao = ? AND estado = 'pendente'`,
            emp,
            d.id,
            d.versaoEsperada,
          ),
        ],
        escritas: [
          db
            .prepare(
              `UPDATE compromissos SET estado = ?, evidencia_conclusao = ?, motivo_cancelamento = ?, versao = versao + 1, concluido_em = ? WHERE empresa_id = ? AND id = ?`,
            )
            .bind(d.estado, n(d.evidencia), n(d.motivo), agora, emp, d.id),
          audit(`compromisso.${d.estado as string}`, 'compromissos', d.id as string, {
            evidencia: d.evidencia,
            motivo: d.motivo,
          }),
        ],
      };

    default:
      return null;
  }
}
