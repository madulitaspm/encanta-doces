import { guardaCondicao } from '../db/lote';
import { auditoria } from './auditar';
import type { ContextoEstoque, InstrucoesEfeito } from './efeitos-estoque';
import type { EfeitoBanco } from './tipos';
import { sqlCanonico } from '../indicadores/consultas';
import { sqlMetasParaFechamento } from '../metas/servico';

/**
 * Efeitos da Fase 02C-2 (financeiro empresarial): contas, saldo inicial versionado, movimentos
 * de caixa, transferências (dois lados atômicos), alocações/conciliação, estornos
 * compensatórios (movimento + alocações) e renegociação sem perda de histórico. Mesmo contrato
 * {guardas, escritas}: guardas revalidadas na decisão e repetidas no lote de execução.
 */
type D = Record<string, unknown>;
const n = (v: unknown) => (v === undefined ? null : (v as string | number | null));
const SINAL: Record<string, number> = {
  recebimento: 1,
  pagamento: -1,
  aporte: 1,
  retirada: -1,
  transferencia_saida: -1,
  transferencia_entrada: 1,
  taxa: -1,
  reembolso: -1,
};

export function instrucoesFinanceiro(
  c: ContextoEstoque,
  efeito: EfeitoBanco,
): InstrucoesEfeito | null {
  const { db, proposta: p, agora } = c;
  const emp = p.empresa_id;
  const d = JSON.parse(efeito.dados) as D;
  const g = (rotulo: string, sql: string, ...params: unknown[]) =>
    guardaCondicao(db, rotulo, sql, ...params);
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
  const inserirMovimento = (m: D) =>
    db
      .prepare(
        `INSERT INTO movimentos_financeiros (id, empresa_id, conta_id, tipo, data_caixa, valor_centavos, delta_centavos, meio, identificador_externo,
           contraparte, descricao, transferencia_par_id, referencia_movimento_id, estorno_de, evidencia, entrada_id, proposta_id, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        m.id,
        emp,
        m.contaId,
        m.tipo,
        m.dataCaixa,
        m.valor,
        m.delta ?? (SINAL[m.tipo as string] ?? 0) * (m.valor as number),
        n(m.meio),
        n(m.identificador),
        n(m.contraparte),
        n(m.descricao),
        n(m.parId),
        n(m.referenciaMovimentoId),
        n(m.estornoDe),
        m.evidencia,
        n(m.entradaId),
        p.id,
        agora,
      );
  const inserirAlocacao = (a: D, movimentoId: unknown) =>
    db
      .prepare(
        // Data EFETIVA derivada do fato de origem: caixa do movimento (alocação) ou do estorno.
        `INSERT INTO alocacoes (id, empresa_id, movimento_id, parcela_id, valor_centavos, estorno_de, proposta_id, criado_em, data_efetiva)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8,
                 CASE WHEN ?5 > 0 THEN (SELECT data_caixa FROM movimentos_financeiros WHERE id = ?3 AND empresa_id = ?2)
                      ELSE (SELECT data_caixa FROM movimentos_financeiros WHERE estorno_de = ?3 AND empresa_id = ?2) END)`,
      )
      .bind(a.id, emp, movimentoId, a.parcelaId, a.valor, n(a.estornoDe), p.id, agora);
  // Identidade (mesma regra da proposta): forte por identificador na conta; fraca por tipo + data + valor.
  const guardaIdentidade = (m: D) =>
    g(
      'movimento_sem_novos_candidatos',
      `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM movimentos_financeiros x WHERE x.empresa_id = ? AND x.conta_id = ? AND x.tipo <> 'estorno'
         AND x.id NOT IN (SELECT value FROM json_each(?)) AND (
           (? IS NOT NULL AND x.identificador_externo = ?)
           OR (x.tipo = ? AND x.data_caixa = ? AND x.valor_centavos = ? AND (? IS NULL OR x.identificador_externo IS NULL OR x.identificador_externo = ?))))`,
      emp,
      m.contaId,
      JSON.stringify(m.conhecidos ?? []),
      n(m.identificador),
      n(m.identificador),
      m.tipo,
      m.dataCaixa,
      m.valor,
      n(m.identificador),
      n(m.identificador),
    );
  const guardaReembolso = (m: D) =>
    g(
      'reembolso_dentro_do_excedente',
      `SELECT 1 WHERE ?4 <= (
         SELECT COALESCE(SUM(al.v), 0) - COALESCE(SUM(pa.v), 0) FROM (
           SELECT pa.id AS pid,
                  pa.valor_centavos + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes aj WHERE aj.empresa_id = pa.empresa_id AND aj.parcela_id = pa.id) AS v
             FROM parcelas pa JOIN titulos t ON t.id = pa.titulo_id AND t.empresa_id = pa.empresa_id
            WHERE pa.empresa_id = ?2 AND t.origem_tipo = 'pedido' AND t.origem_id = ?3 AND t.natureza = 'receber') pa
         LEFT JOIN (SELECT parcela_id, SUM(valor_centavos) AS v FROM alocacoes WHERE empresa_id = ?2 GROUP BY parcela_id) al ON al.parcela_id = pa.pid
       ) - (SELECT COALESCE(SUM(valor_centavos), 0) FROM reembolsos_pedido WHERE empresa_id = ?2 AND pedido_id = ?3)`,
      emp,
      m.pedidoReembolso,
      m.valor,
    );
  const guardaCapacidade = (a: { parcelaId: string; valor: number }) =>
    g(
      'parcela_com_saldo',
      `SELECT 1 FROM parcelas pa JOIN titulos t ON t.id = pa.titulo_id AND t.empresa_id = pa.empresa_id
        WHERE pa.empresa_id = ? AND pa.id = ? AND t.estado = 'aberto'
          AND pa.valor_centavos + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes aj WHERE aj.empresa_id = pa.empresa_id AND aj.parcela_id = pa.id)
            - (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes al WHERE al.empresa_id = pa.empresa_id AND al.parcela_id = pa.id) >= ?`,
      emp,
      a.parcelaId,
      a.valor,
    );

  switch (efeito.tipo as string) {
    case 'conta.criar':
      return {
        guardas: [
          g(
            'conta_inedita',
            `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM contas_financeiras WHERE empresa_id = ? AND nome_normalizado = ?)`,
            emp,
            d.nomeNormalizado,
          ),
        ],
        escritas: [
          db
            .prepare(
              // Data LOCAL de abertura (fuso da empresa), não a data UTC do registro.
              `INSERT INTO contas_financeiras (id, empresa_id, nome, nome_normalizado, tipo, natureza, ativa, proposta_id, criado_em, data_abertura) VALUES (?, ?, ?, ?, ?, 'empresarial', 1, ?, ?, ?)`,
            )
            .bind(d.id, emp, d.nome, d.nomeNormalizado, d.tipo, p.id, agora, c.hoje),
          audit('conta.criada', 'contas_financeiras', d.id as string, {
            nome: d.nome,
            tipo: d.tipo,
            natureza: 'empresarial',
          }),
        ],
      };

    case 'saldo_inicial.definir':
      return {
        // Auditoria 013: CORREÇÃO substitui a linha ativa da mesma referência; NOVA REFERÊNCIA
        // não substitui nada. `vigente` marca só a referência ativa mais recente (saldo atual).
        guardas: [
          g(
            'saldo_vigente_esperado',
            `SELECT 1 WHERE (SELECT id FROM saldos_iniciais WHERE empresa_id = ? AND conta_id = ? AND vigente = 1) IS ?`,
            emp,
            d.contaId,
            n(d.vigenteEsperadoId),
          ),
          ...(d.substituiId
            ? [
                g(
                  'saldo_corrigido_ativo',
                  `SELECT 1 FROM saldos_iniciais s WHERE s.empresa_id = ? AND s.id = ? AND s.data_referencia = ?
                     AND NOT EXISTS (SELECT 1 FROM saldos_iniciais x WHERE x.empresa_id = s.empresa_id AND x.substitui_id = s.id)`,
                  emp,
                  d.substituiId,
                  d.dataReferencia,
                ),
              ]
            : []),
          g(
            'conta_ativa',
            `SELECT 1 FROM contas_financeiras WHERE empresa_id = ? AND id = ? AND ativa = 1`,
            emp,
            d.contaId,
          ),
        ],
        escritas: [
          ...(d.vigente && d.vigenteEsperadoId
            ? [
                db
                  .prepare(
                    `UPDATE saldos_iniciais SET vigente = 0 WHERE empresa_id = ? AND id = ? AND vigente = 1`,
                  )
                  .bind(emp, d.vigenteEsperadoId),
              ]
            : []),
          db
            .prepare(
              `INSERT INTO saldos_iniciais (id, empresa_id, conta_id, numero, data_referencia, valor_centavos, evidencia, vigente, substitui_id, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.contaId,
              d.numero,
              d.dataReferencia,
              d.valor,
              d.evidencia,
              d.vigente ? 1 : 0,
              n(d.substituiId),
              p.id,
              agora,
            ),
          audit('saldo_inicial.definido', 'saldos_iniciais', d.id as string, {
            conta: d.contaId,
            fronteira: d.dataReferencia,
            valor: d.valor,
            modo: d.substituiId ? 'correcao' : 'nova_referencia',
            substitui: d.substituiId ?? null,
          }),
        ],
      };

    case 'movimento_financeiro.registrar': {
      const alocacoes = (d.alocacoes as { id: string; parcelaId: string; valor: number }[]) ?? [];
      return {
        guardas: [
          guardaIdentidade(d),
          g(
            'conta_ativa',
            `SELECT 1 FROM contas_financeiras WHERE empresa_id = ? AND id = ? AND ativa = 1`,
            emp,
            d.contaId,
          ),
          ...alocacoes.map(guardaCapacidade),
          // D07: reembolso nunca passa do excedente do pedido, descontados os já registrados.
          ...(d.pedidoReembolso ? [guardaReembolso(d)] : []),
        ],
        escritas: [
          inserirMovimento(d),
          ...(d.pedidoReembolso
            ? [
                db
                  .prepare(
                    `INSERT INTO reembolsos_pedido (empresa_id, movimento_id, pedido_id, valor_centavos, proposta_id, criado_em)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                  )
                  .bind(emp, d.id, d.pedidoReembolso, d.valor, p.id, agora),
              ]
            : []),
          ...alocacoes.map((a) => inserirAlocacao(a, d.id)),
          audit(`financeiro.${d.tipo as string}`, 'movimentos_financeiros', d.id as string, {
            conta: d.contaId,
            valor: d.valor,
            data_caixa: d.dataCaixa,
            alocado: alocacoes.reduce((t, a) => t + a.valor, 0),
            contraparte: d.contraparte ?? null,
          }),
        ],
      };
    }

    case 'transferencia.registrar':
      return {
        guardas: [
          g(
            'transferencia_contas',
            `SELECT 1 WHERE ? <> ? AND (SELECT COUNT(*) FROM contas_financeiras WHERE empresa_id = ? AND id IN (?, ?) AND ativa = 1) = 2`,
            d.contaOrigem,
            d.contaDestino,
            emp,
            d.contaOrigem,
            d.contaDestino,
          ),
          guardaIdentidade({ ...d, contaId: d.contaOrigem, tipo: 'transferencia_saida' }),
        ],
        escritas: [
          inserirMovimento({
            ...d,
            id: d.saidaId,
            contaId: d.contaOrigem,
            tipo: 'transferencia_saida',
            parId: d.entradaMovId,
          }),
          inserirMovimento({
            ...d,
            id: d.entradaMovId,
            contaId: d.contaDestino,
            tipo: 'transferencia_entrada',
            parId: d.saidaId,
            identificador: null,
          }),
          audit('financeiro.transferencia', 'movimentos_financeiros', d.saidaId as string, {
            de: d.contaOrigem,
            para: d.contaDestino,
            valor: d.valor,
            resultado: false,
          }),
        ],
      };

    case 'alocacao.registrar': {
      const alocacoes = d.alocacoes as { id: string; parcelaId: string; valor: number }[];
      return {
        guardas: [
          g(
            'movimento_nao_estornado',
            `SELECT 1 FROM movimentos_financeiros m WHERE m.empresa_id = ? AND m.id = ? AND NOT EXISTS (SELECT 1 FROM movimentos_financeiros e WHERE e.empresa_id = m.empresa_id AND e.estorno_de = m.id)`,
            emp,
            d.movimentoId,
          ),
          g(
            'movimento_saldo_alocavel',
            `SELECT 1 FROM movimentos_financeiros m WHERE m.empresa_id = ? AND m.id = ?
               AND m.valor_centavos - (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes a WHERE a.empresa_id = m.empresa_id AND a.movimento_id = m.id) >= ?`,
            emp,
            d.movimentoId,
            alocacoes.reduce((t, a) => t + a.valor, 0),
          ),
          ...alocacoes.map(guardaCapacidade),
        ],
        escritas: [
          ...alocacoes.map((a) => inserirAlocacao(a, d.movimentoId)),
          audit('financeiro.conciliacao', 'movimentos_financeiros', d.movimentoId as string, {
            alocacoes: alocacoes.length,
            valor: alocacoes.reduce((t, a) => t + a.valor, 0),
          }),
        ],
      };
    }

    case 'movimento_financeiro.estornar': {
      const estornos = d.estornos as {
        id: string;
        originalId: string;
        contaId: string;
        valor: number;
        delta: number;
        dataCaixa: string;
        alocadoEsperado: number;
      }[];
      const alocacoes = d.alocacoesEstorno as {
        id: string;
        alocacaoId: string;
        movimentoId: string;
        parcelaId: string;
        valor: number;
      }[];
      return {
        guardas: estornos.flatMap((e) => [
          g(
            'movimento_nao_estornado',
            `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM movimentos_financeiros WHERE empresa_id = ? AND estorno_de = ?)`,
            emp,
            e.originalId,
          ),
          // Alocações líquidas iguais às vistas na proposta: nenhuma quantia fica duplamente usada.
          g(
            'alocacoes_esperadas',
            `SELECT 1 WHERE (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes WHERE empresa_id = ? AND movimento_id = ?) = ?`,
            emp,
            e.originalId,
            e.alocadoEsperado,
          ),
        ]),
        escritas: [
          ...estornos.map((e) =>
            inserirMovimento({
              id: e.id,
              contaId: e.contaId,
              tipo: 'estorno',
              dataCaixa: e.dataCaixa,
              valor: e.valor,
              delta: -e.delta,
              estornoDe: e.originalId,
              evidencia: d.evidencia,
              descricao: d.motivo,
              entradaId: d.entradaId,
            }),
          ),
          ...alocacoes.map((a) =>
            inserirAlocacao(
              { id: a.id, parcelaId: a.parcelaId, valor: -a.valor, estornoDe: a.alocacaoId },
              a.movimentoId,
            ),
          ),
          audit('financeiro.estorno', 'movimentos_financeiros', estornos[0]?.originalId ?? '', {
            movimentos: estornos.map((e) => e.originalId),
            alocacoes_compensadas: alocacoes.length,
            motivo: d.motivo,
          }),
        ],
      };
    }

    case 'titulo.renegociar': {
      const ajustes = d.ajustes as {
        id: string;
        parcelaId: string;
        valor: number;
        liquidoEsperado: number;
      }[];
      const novas = d.novas as { id: string; numero: number; vencimento: string; valor: number }[];
      return {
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
              `SELECT 1 FROM parcelas pa WHERE pa.empresa_id = ? AND pa.id = ?
                 AND pa.valor_centavos + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes aj WHERE aj.empresa_id = pa.empresa_id AND aj.parcela_id = pa.id) = ?`,
              emp,
              a.parcelaId,
              a.liquidoEsperado,
            ),
          ),
        ],
        escritas: [
          ...ajustes.map((a) =>
            db
              .prepare(
                `INSERT INTO parcela_ajustes (id, empresa_id, parcela_id, valor_centavos, motivo, referencia_tipo, referencia_id, proposta_id, criado_em, data_efetiva) VALUES (?, ?, ?, ?, 'renegociacao', 'titulo', ?, ?, ?, ?)`,
              )
              .bind(a.id, emp, a.parcelaId, a.valor, d.tituloId, p.id, agora, d.dataEfetiva),
          ),
          ...novas.map((x) =>
            db
              .prepare(
                // Parcela de renegociação nasce na data da renegociação (Auditoria 013).
                `INSERT INTO parcelas (id, empresa_id, titulo_id, numero, vencimento, valor_centavos, proposta_id, criado_em, data_efetiva) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(
                x.id,
                emp,
                d.tituloId,
                x.numero,
                x.vencimento,
                x.valor,
                p.id,
                agora,
                d.dataEfetiva,
              ),
          ),
          // Obrigação líquida total preservada (renegociar não cria nem apaga dívida).
          g(
            'renegociacao_preserva_total',
            `SELECT 1 WHERE (SELECT COALESCE(SUM(pa.valor_centavos), 0) + (SELECT COALESCE(SUM(aj.valor_centavos), 0) FROM parcela_ajustes aj JOIN parcelas p2 ON p2.id = aj.parcela_id AND p2.empresa_id = aj.empresa_id WHERE aj.empresa_id = ? AND p2.titulo_id = ?)
                FROM parcelas pa WHERE pa.empresa_id = ? AND pa.titulo_id = ?) = ?`,
            emp,
            d.tituloId,
            emp,
            d.tituloId,
            d.totalEsperado,
          ),
          audit('titulo.renegociado', 'titulos', d.tituloId as string, {
            motivo: d.motivo,
            parcelas_novas: novas.length,
            total: d.totalEsperado,
          }),
        ],
      };
    }

    case 'fechamento.registrar': {
      // Identificação canônica dos fatos e versões usados: idêntica à do preparo (B4; Auditoria 012).
      const can = sqlCanonico(emp, d.inicio as string, d.fim as string);
      const metas =
        typeof d.metasLimitesProducao === 'string'
          ? sqlMetasParaFechamento(emp, d.inicio as string, d.fim as string, d.metasLimitesProducao)
          : null;
      return {
        guardas: [
          g(
            'fechamento_fatos_identicos',
            `SELECT 1 WHERE ${can.sql} = ?`,
            ...can.params,
            d.canonico,
          ),
          g(
            'fechamento_numeracao',
            `SELECT 1 WHERE (SELECT COALESCE(MAX(numero), 0) FROM fechamentos WHERE empresa_id = ? AND periodicidade = ? AND inicio = ?) = ?`,
            emp,
            d.periodicidade,
            d.inicio,
            (d.numero as number) - 1,
          ),
          ...(metas
            ? [
                g(
                  'fechamento_metas_identicas',
                  `SELECT 1 WHERE (${metas.sql}) = ?`,
                  ...metas.params,
                  d.metasMarca,
                ),
              ]
            : typeof d.metasMarca === 'string'
              ? [
                  // Propostas persistidas antes da guarda por período ainda usam a marca legada.
                  g(
                    'fechamento_metas_identicas',
                    `SELECT 1 WHERE (SELECT COUNT(*) || ':' || COALESCE(MAX(atualizado_em), 0) || ':' || COALESCE(SUM(fora_do_fechamento), 0) FROM metas WHERE empresa_id = ?2)
                 || '|' || (SELECT COUNT(*) || ':' || COALESCE(MAX(criado_em), 0) FROM meta_registros WHERE empresa_id = ?2) = ?3`,
                    emp,
                    d.metasMarca,
                  ),
                ]
              : []),
        ],
        escritas: [
          db
            .prepare(
              `INSERT INTO fechamentos (id, empresa_id, periodicidade, inicio, fim, fuso, corte_instante, numero, revisa_id, impressao, snapshot, pendencias, completo, proposta_id, criado_em)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              d.id,
              emp,
              d.periodicidade,
              d.inicio,
              d.fim,
              d.fuso,
              d.corte,
              d.numero,
              n(d.revisaId),
              d.impressao,
              JSON.stringify(d.snapshot),
              JSON.stringify(d.pendencias),
              d.completo ? 1 : 0,
              p.id,
              agora,
            ),
          audit('fechamento.aprovado', 'fechamentos', d.id as string, {
            periodo: `${d.inicio as string}..${d.fim as string}`,
            numero: d.numero,
            completo: d.completo,
            revisa: d.revisaId ?? null,
          }),
        ],
      };
    }

    default:
      return null;
  }
}
