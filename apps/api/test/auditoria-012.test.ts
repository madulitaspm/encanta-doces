/**
 * Auditoria 012 — correções da Fase 02C:
 *  P1 apuração temporal (fatos pela data EFETIVA até o corte; pagamento/estorno posteriores
 *     não alteram o histórico);
 *  P1 consistência dos fechamentos (identificação canônica dos fatos e versões, a mesma na
 *     leitura, na decisão e no lote atômico);
 *  P1 revisão de períodos antigos (rodízio limitado, sem duplicar propostas);
 *  P1 isolamento financeiro (caminhos indiretos: entradas, entregas, compromissos, alertas).
 * DADOS FICTÍCIOS; D1 local; dia local 2027-01-15.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  aprovarGrupo,
  criarMundo,
  enviarEProcessar,
  type GrupoResposta,
  type Mundo,
} from './apoio-02a';
import { cenarioProduto, decidirLote, PRECO, um } from './apoio-02c';
import { prepararFechamentos } from '../src/fechamentos/servico';
import { impressaoCanonica, lerPeriodo, type Apuracao } from '../src/indicadores/consultas';
import { aplicarMigracao, criarBancoTeste, MIGRACOES, semearDev } from './d1';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const DEZ = { inicio: '2026-12-01', fim: '2026-12-31' };
async function conta(saldo = 0, referencia = '2026-11-30') {
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'conta_financeira',
      nome: 'Conta fictícia',
      tipo_conta: 'conta_pagamento',
    }),
  );
  const id = (await um<{ id: string }>(m, `SELECT id FROM contas_financeiras`)).id;
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'saldo_inicial',
      conta_id: id,
      data_referencia: referencia,
      valor_centavos: saldo,
      evidencia: 'Extrato fictício',
    }),
  );
  return id;
}
/** Venda de balcão em dezembro (lote fabricado antes da data efetiva). */
async function vendaDezembro(q = 2) {
  const x = await cenarioProduto(m, 1, '2027-01-25');
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'producao_realizada',
      receita_id: x.receita,
      unidades_produzidas: 5,
      data_fabricacao: '2026-12-18',
      validade: '2027-01-20',
      conservacao_adequada: true,
      evidencia: 'Produção fictícia de dezembro',
      consumos: [{ insumo_id: x.mistura, quantidade: '100', unidade: 'g' }],
    }),
  );
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'venda_balcao',
      data_efetiva: '2026-12-20',
      evidencia: 'Relato fictício',
      itens: [{ produto: 'Bolo de pote fictício', quantidade: q }],
    }),
  );
  return (await um<{ id: string }>(m, `SELECT id FROM pedidos ORDER BY criado_em DESC LIMIT 1`)).id;
}
const indicadores = async (p: { inicio: string; fim: string }) =>
  (await m.json<Apuracao>('GET', `/api/indicadores?inicio=${p.inicio}&fim=${p.fim}`)).corpo;
const gruposFechamento = async () =>
  (
    await m.db
      .prepare(
        `SELECT id, correlacao_id FROM grupos_aprovacao WHERE correlacao_id LIKE 'fechamento:%' ORDER BY criado_em, id`,
      )
      .all<{ id: string; correlacao_id: string }>()
  ).results;
const grupo = async (id: string) =>
  (await m.json<GrupoResposta>('GET', `/api/aprovacoes/grupos/${id}`)).corpo;
async function aprovarFechamentosPendentes() {
  for (const g of await gruposFechamento()) {
    const gr = await grupo(g.id);
    if (gr.propostas.some((p) => p.estado_decisao === 'pendente')) await aprovarGrupo(m, gr);
  }
}

describe('P1 apuração temporal', () => {
  it('pagamento em MÊS POSTERIOR não altera o histórico: dezembro segue a receber; janeiro mostra o caixa', async () => {
    const c = await conta();
    const pedido = await vendaDezembro(2);
    const antes = await indicadores(DEZ);
    expect(antes.contas_a_receber.aberto_centavos).toBe(2 * PRECO);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'recebimento',
        conta_id: c,
        data: '2027-01-05',
        valor_centavos: 2 * PRECO,
        evidencia: 'Pix fictício em janeiro',
        pedido_id: pedido,
      }),
    );
    const depois = await indicadores(DEZ);
    expect(depois.contas_a_receber.aberto_centavos).toBe(2 * PRECO);
    expect(depois.caixa.contas[0]!.saldo_final).toBe(0);
    expect(depois.faturamento.liquido_centavos).toBe(2 * PRECO);
    const jan = await indicadores({ inicio: '2027-01-01', fim: '2027-01-31' });
    expect(jan.caixa.por_tipo_centavos.recebimento).toBe(2 * PRECO);
    expect(jan.contas_a_receber.aberto_centavos).toBe(0);
    // A alocação tem data efetiva do pagamento (não a do registro nem a do pedido).
    expect(
      (await um<{ data_efetiva: string }>(m, `SELECT data_efetiva FROM alocacoes`)).data_efetiva,
    ).toBe('2027-01-05');
  });

  it('ESTORNO posterior não reabre o passado: dezembro quitado; janeiro reaberto; fechamento de dezembro sem revisão', async () => {
    const c = await conta();
    const pedido = await vendaDezembro(1);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'recebimento',
        conta_id: c,
        data: '2026-12-28',
        valor_centavos: PRECO,
        evidencia: 'Pix fictício',
        pedido_id: pedido,
      }),
    );
    await prepararFechamentos(m.db, m.relogio.agora);
    await aprovarFechamentosPendentes();
    const dez = await um<{ numero: number; completo: number }>(
      m,
      `SELECT * FROM fechamentos WHERE periodicidade = 'mensal'`,
    );
    expect(dez).toMatchObject({ numero: 1, completo: 1 });
    const r = await um<{ id: string }>(
      m,
      `SELECT id FROM movimentos_financeiros WHERE tipo = 'recebimento'`,
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'estorno_financeiro',
        movimento_id: r.id,
        motivo: 'Pix contestado (fictício)',
        evidencia: 'Registro fictício',
        data: '2027-01-12',
      }),
    );
    expect((await indicadores(DEZ)).contas_a_receber.aberto_centavos).toBe(0);
    expect(
      (await indicadores({ inicio: '2027-01-01', fim: '2027-01-15' })).contas_a_receber
        .aberto_centavos,
    ).toBe(PRECO);
    const antes = (await gruposFechamento()).length;
    await prepararFechamentos(m.db, m.relogio.agora);
    expect(
      (await gruposFechamento()).filter((g) => g.correlacao_id.includes('mensal:2026-12-01'))
        .length,
    ).toBe(1);
    expect((await gruposFechamento()).length).toBeGreaterThanOrEqual(antes);
    expect(await m.contar('fechamentos', `periodicidade = 'mensal'`)).toBe(1);
  });

  it('cancelamento e ajuste contam pela data EFETIVA; estado atual do pedido não é projetado no passado', async () => {
    const x = await cenarioProduto(m);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'pedido',
        data_pedido: '2026-12-10',
        data_entrega_prevista: '2026-12-20',
        modalidade: 'retirada',
        itens: [{ produto: 'Bolo de pote fictício', produto_id: x.produto, quantidade: 3 }],
      }),
    );
    const p = (await um<{ id: string }>(m, `SELECT id FROM pedidos`)).id;
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'pedido_cancelamento',
        pedido_id: p,
        motivo: 'Desistência fictícia em janeiro',
        data_efetiva: '2027-01-10',
      }),
    );
    const dez = await indicadores(DEZ);
    expect(dez.pedidos_no_corte).toEqual({ nao_entregue: 1 });
    expect(dez.contas_a_receber.aberto_centavos).toBe(3 * PRECO);
    expect(dez.previsao.valor_a_entregar_centavos).toBe(3 * PRECO);
    const jan = await indicadores({ inicio: '2027-01-01', fim: '2027-01-15' });
    expect(jan.pedidos_no_corte).toEqual({ cancelado: 1 });
    expect(jan.contas_a_receber.aberto_centavos).toBe(0);
    const futuro = await enviarEProcessar(m, {
      tipo: 'pedido_cancelamento',
      pedido_id: p,
      motivo: 'Data futura fictícia',
      data_efetiva: '2027-02-01',
    });
    expect(futuro.propostas).toHaveLength(0);
  });
});

describe('P1 consistência dos fechamentos', () => {
  it('identificação canônica lista fatos e versões; snapshot é função das MESMAS linhas lidas', async () => {
    await conta(1000);
    await vendaDezembro(2);
    const l = await lerPeriodo(m.db, 'emp-a', DEZ.inicio, DEZ.fim);
    expect(l.canonico).toMatch(/^v2\|2026-12-01\.\.2026-12-31\|F=/);
    for (const [rotulo, n] of Object.entries(l.apuracao.fatos)) {
      const seg = l.canonico
        .split('|')
        .find((s) => s.startsWith(`${rotulo}=`))!
        .slice(2);
      expect(seg ? seg.split(';').length : 0, rotulo).toBe(n);
    }
    expect((await lerPeriodo(m.db, 'emp-a', DEZ.inicio, DEZ.fim)).canonico).toBe(l.canonico);
    expect(await impressaoCanonica(l.canonico)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('fato alterado entre DECISÃO e EXECUÇÃO: a guarda atômica impede gravar snapshot divergente', async () => {
    const c = await conta();
    await vendaDezembro(1);
    await prepararFechamentos(m.db, m.relogio.agora);
    const mensal = (await gruposFechamento()).find((g) => g.correlacao_id.includes('mensal'))!;
    expect((await decidirLote(m, await grupo(mensal.id))).status).toBe(200);
    // Fato retroativo gravado entre a decisão e a execução (mesmo valor e contagem que não mudariam somas por tipo).
    await m.db
      .prepare(
        `INSERT INTO movimentos_financeiros (id, empresa_id, conta_id, tipo, data_caixa, valor_centavos, delta_centavos, contraparte, evidencia, proposta_id, criado_em)
         VALUES ('mv-concorrente', 'emp-a', ?, 'aporte', '2026-12-15', 100, 100, 'proprietaria', 'Concorrência fictícia', 'p', 0)`,
      )
      .bind(c)
      .run();
    await m.cron(3);
    expect(await m.contar('fechamentos')).toBe(0);
    const p = await um<{ estado_decisao: string; estado_execucao: string; motivo_estado: string }>(
      m,
      `SELECT * FROM propostas WHERE action_type = 'fechamento.registrar' AND grupo_id = ?`,
      mensal.id,
    );
    expect(p.estado_execucao === 'falhou' || p.estado_decisao === 'invalidada').toBe(true);
    // Novo preparo reflete o estado atual (proposta deduplicada pela identificação).
    await prepararFechamentos(m.db, m.relogio.agora);
    await prepararFechamentos(m.db, m.relogio.agora);
    expect(
      (await gruposFechamento()).filter((g) => g.correlacao_id.includes('mensal')).length,
    ).toBe(2);
  });
});

describe('P1 revisão de períodos antigos', () => {
  it('fato retroativo em período ANTIGO gera revisão vinculada; rodízio limitado e sem duplicar', async () => {
    const c = await conta(0, '2026-11-30');
    // Dois períodos antigos fechados (semana 28/12–03/01 e mês de dezembro).
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'aporte',
        conta_id: c,
        data: '2026-12-30',
        valor_centavos: 500,
        evidencia: 'Aporte fictício',
      }),
    );
    for (const f of [
      { periodicidade: 'semanal', inicio: '2026-12-28' },
      { periodicidade: 'mensal', inicio: '2026-12-01' },
    ])
      await aprovarGrupo(m, await enviarEProcessar(m, { tipo: 'fechamento', ...f }));
    expect(await m.contar('fechamentos')).toBe(2);
    // Fato legítimo retroativo registrado agora, com data efetiva em 29/12.
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'retirada',
        conta_id: c,
        data: '2026-12-29',
        valor_centavos: 200,
        evidencia: 'Retirada fictícia esquecida',
      }),
    );
    const r1 = await prepararFechamentos(m.db, m.relogio.agora, 1);
    expect(r1.verificados).toBe(1);
    const r2 = await prepararFechamentos(m.db, m.relogio.agora, 1);
    expect(r2.verificados).toBe(1);
    await prepararFechamentos(m.db, m.relogio.agora, 1);
    const revisoes = (await gruposFechamento()).filter((g) => g.correlacao_id.includes(':v2:'));
    expect(revisoes.map((g) => g.correlacao_id.split(':').slice(1, 3).join(':')).sort()).toEqual([
      'mensal:2026-12-01',
      'semanal:2026-12-28',
    ]);
    await aprovarFechamentosPendentes();
    const v = await m.db
      .prepare(
        `SELECT periodicidade, numero, revisa_id, snapshot FROM fechamentos WHERE inicio IN ('2026-12-01', '2026-12-28') ORDER BY periodicidade, numero`,
      )
      .all<{ periodicidade: string; numero: number; revisa_id: string | null; snapshot: string }>();
    expect(v.results.map((x) => `${x.periodicidade}:${x.numero}`)).toEqual([
      'mensal:1',
      'mensal:2',
      'semanal:1',
      'semanal:2',
    ]);
    expect(JSON.parse(v.results[0]!.snapshot).caixa.por_tipo_centavos.retirada).toBeUndefined();
    expect(JSON.parse(v.results[1]!.snapshot).caixa.por_tipo_centavos.retirada).toBe(-200);
    // Depois de revisados, novos ciclos não criam propostas.
    const n = (await gruposFechamento()).length;
    await prepararFechamentos(m.db, m.relogio.agora);
    expect((await gruposFechamento()).length).toBe(n);
  });
});

describe('P1 isolamento financeiro (caminhos indiretos)', () => {
  it('produção não cria entradas financeiras ou comerciais nem lê entradas alheias; outra empresa não vê', async () => {
    const c = await conta();
    const pedido = await vendaDezembro(1);
    const rec = await m.json<{ entrada_id: string }>('POST', '/api/entradas', 'dona', {
      tipo: 'estruturada',
      conteudo: {
        tipo: 'recebimento',
        conta_id: c,
        data: '2027-01-05',
        valor_centavos: PRECO,
        evidencia: 'Pix fictício',
        pedido_id: pedido,
      },
    });
    expect(rec.status).toBe(202);
    for (const conteudo of [
      {
        tipo: 'recebimento',
        conta_id: c,
        data: '2027-01-05',
        valor_centavos: 1,
        evidencia: 'Tentativa fictícia',
      },
      {
        tipo: 'saldo_inicial',
        conta_id: c,
        data_referencia: '2027-01-01',
        valor_centavos: 1,
        evidencia: 'Tentativa fictícia',
      },
      { tipo: 'fechamento', periodicidade: 'mensal', inicio: '2026-12-01' },
      {
        tipo: 'venda_balcao',
        data_efetiva: '2027-01-15',
        evidencia: 'Tentativa fictícia',
        itens: [{ produto: 'Bolo de pote fictício', quantidade: 1 }],
      },
    ]) {
      const r = await m.json<{ erro: string }>('POST', '/api/entradas', 'dev-producao', {
        tipo: 'estruturada',
        conteudo,
      });
      expect(r.status, conteudo.tipo).toBe(403);
      expect(r.corpo.erro).toBe('SEM_PERMISSAO_PARA_O_TIPO');
    }
    expect(
      (await m.json('GET', `/api/entradas/${rec.corpo.entrada_id}`, 'dev-producao')).status,
    ).toBe(404);
    expect((await m.json('GET', `/api/entradas/${rec.corpo.entrada_id}`, 'dona')).status).toBe(200);
    expect((await m.json('GET', `/api/entradas/${rec.corpo.entrada_id}`, 'dona-b')).status).toBe(
      404,
    );
    expect(
      (await m.json('GET', `/api/entradas/${rec.corpo.entrada_id}`, 'dev-atendimento')).status,
    ).toBe(403);
    // A própria entrada operacional continua legível pela produção.
    const own = await m.json<{ entrada_id: string }>('POST', '/api/entradas', 'dev-producao', {
      tipo: 'estruturada',
      conteudo: { tipo: 'compromisso', tipo_compromisso: 'tarefa', descricao: 'Tarefa fictícia' },
    });
    expect(
      (await m.json('GET', `/api/entradas/${own.corpo.entrada_id}`, 'dev-producao')).status,
    ).toBe(200);
  });

  it('entrega, compromissos e alertas não expõem faturamento nem obrigações financeiras à produção; empresas isoladas', async () => {
    await conta();
    await vendaDezembro(1);
    const ent = await um<{ id: string }>(m, `SELECT id FROM entregas`);
    const prod = await m.json<Record<string, unknown>>(
      'GET',
      `/api/entregas/${ent.id}`,
      'dev-producao',
    );
    expect(prod.corpo).not.toHaveProperty('faturamento');
    expect(JSON.stringify(prod.corpo)).not.toMatch(/centavos|preco/);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'compromisso',
        tipo_compromisso: 'obrigacao',
        descricao: 'Imposto fictício',
        prazo: '2027-01-16',
      }),
    );
    const { gerarAlertasPrazos } = await import('../src/alertas/servico');
    await gerarAlertasPrazos(m.db, 'emp-a', m.relogio.agora);
    const alertas = await m.json<{ alertas: { tipo_compromisso: string }[] }>(
      'GET',
      '/api/alertas/prazos?dominio=compromisso',
      'dev-producao',
    );
    expect(alertas.corpo.alertas.map((a) => a.tipo_compromisso)).not.toContain('obrigacao');
    expect(
      JSON.stringify((await m.json('GET', '/api/compromissos', 'dev-producao')).corpo),
    ).not.toMatch(/obrigacao|Imposto/);
    for (const rota of [
      '/api/financeiro/contas',
      '/api/financeiro/titulos',
      '/api/financeiro/movimentos',
      '/api/fechamentos',
      `/api/indicadores?inicio=${DEZ.inicio}&fim=${DEZ.fim}`,
      '/api/aprovacoes',
      '/api/auditoria',
    ])
      expect((await m.json('GET', rota, 'dev-producao')).status, rota).toBe(403);
    const b = await m.json<Apuracao>(
      'GET',
      `/api/indicadores?inicio=${DEZ.inicio}&fim=${DEZ.fim}`,
      'dona-b',
    );
    expect(b.corpo.faturamento.liquido_centavos).toBe(0);
    expect(b.corpo.caixa.contas).toHaveLength(0);
    expect(
      (await m.json<{ fechamentos: unknown[] }>('GET', '/api/fechamentos', 'dona-b')).corpo
        .fechamentos,
    ).toHaveLength(0);
  });
});

describe('migração 0011 sobre base 02C com dados', () => {
  it('preenche data efetiva de alocações, ajustes e cancelamentos existentes e mantém a imutabilidade', async () => {
    const b = await criarBancoTeste(MIGRACOES.filter((x) => x < 'migrations/0011'));
    try {
      const db = b.db;
      await semearDev(db);
      await db.batch([
        db.prepare(
          `INSERT INTO contas_financeiras (id, empresa_id, nome, nome_normalizado, tipo, proposta_id, criado_em) VALUES ('c1', 'emp-a', 'C', 'c', 'caixa_fisico', 'p', 0)`,
        ),
        db.prepare(
          `INSERT INTO titulos (id, empresa_id, natureza, origem_tipo, origem_id, competencia, descricao, valor_original_centavos, estado, proposta_id, criado_em) VALUES ('t1', 'emp-a', 'receber', 'outro', 't1', '2026-12-01', 'd', 100, 'aberto', 'p', 0)`,
        ),
        db.prepare(
          `INSERT INTO parcelas (id, empresa_id, titulo_id, numero, vencimento, valor_centavos, proposta_id, criado_em) VALUES ('pa1', 'emp-a', 't1', 1, '2026-12-10', 100, 'p', 0)`,
        ),
        db.prepare(
          `INSERT INTO movimentos_financeiros (id, empresa_id, conta_id, tipo, data_caixa, valor_centavos, delta_centavos, contraparte, evidencia, proposta_id, criado_em) VALUES ('m1', 'emp-a', 'c1', 'recebimento', '2026-12-05', 40, 40, 'cliente', 'e e e', 'p', 0)`,
        ),
        db.prepare(
          `INSERT INTO alocacoes (id, empresa_id, movimento_id, parcela_id, valor_centavos, proposta_id, criado_em) VALUES ('al1', 'emp-a', 'm1', 'pa1', 40, 'p', 0)`,
        ),
        db.prepare(
          `INSERT INTO parcela_ajustes (id, empresa_id, parcela_id, valor_centavos, motivo, referencia_tipo, referencia_id, proposta_id, criado_em) VALUES ('aj1', 'emp-a', 'pa1', -10, 'cancelamento', 'x', 'x', 'p', 1798761600000)`,
        ),
      ]);
      await aplicarMigracao(db, 'migrations/0011_auditoria_012.sql');
      expect(
        (await db
          .prepare(`SELECT data_efetiva FROM alocacoes WHERE id = 'al1'`)
          .first<{ data_efetiva: string }>())!.data_efetiva,
      ).toBe('2026-12-05');
      expect(
        (await db
          .prepare(`SELECT data_efetiva FROM parcela_ajustes WHERE id = 'aj1'`)
          .first<{ data_efetiva: string }>())!.data_efetiva,
      ).toBe('2027-01-01');
      for (const t of ['alocacoes', 'parcela_ajustes'])
        await expect(
          db.prepare(`UPDATE ${t} SET data_efetiva = '2000-01-01'`).run(),
        ).rejects.toThrow();
      await expect(
        db
          .prepare(
            `INSERT INTO alocacoes (id, empresa_id, movimento_id, parcela_id, valor_centavos, proposta_id, criado_em, data_efetiva) VALUES ('al2', 'emp-a', 'm1', 'pa1', 1, 'p', 0, '2026-12-31')`,
          )
          .run(),
      ).rejects.toThrow();
    } finally {
      await b.fechar();
    }
  });
});
