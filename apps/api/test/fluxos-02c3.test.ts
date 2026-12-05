/**
 * Fase 02C-3 — indicadores (sem IA), compromissos persistentes, alertas recorrentes por
 * domínio, fechamentos semanal/mensal (B4) e simulação de promoção (T-10).
 * DADOS FICTÍCIOS; D1 local. Dia local 2027-01-15 (sexta): última semana completa
 * 2027-01-04..2027-01-10; último mês completo 2026-12.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  aprovarGrupo,
  criarMundo,
  enviarEProcessar,
  type GrupoResposta,
  type Mundo,
} from './apoio-02a';
import { bloqueios, cenarioProduto, decidirLote, PRECO, tenta, um } from './apoio-02c';
import { gerarAlertasPrazos } from '../src/alertas/servico';
import { periodosFechados, prepararFechamentos } from '../src/fechamentos/servico';
import type { Apuracao } from '../src/indicadores/consultas';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const SEMANA = { inicio: '2027-01-04', fim: '2027-01-10' };
async function conta(nome = 'Conta fictícia') {
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, { tipo: 'conta_financeira', nome, tipo_conta: 'conta_pagamento' }),
  );
  return (await um<{ id: string }>(m, `SELECT id FROM contas_financeiras WHERE nome = ?`, nome)).id;
}
/** Venda de balcão com data efetiva na semana fechada (lote fabricado antes). */
async function vendaNaSemana(q = 2, data = '2027-01-08') {
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'venda_balcao',
      data_efetiva: data,
      evidencia: 'Relato fictício',
      itens: [{ produto: 'Bolo de pote fictício', quantidade: q }],
    }),
  );
  return um<{ id: string }>(m, `SELECT id FROM pedidos ORDER BY criado_em DESC, id LIMIT 1`);
}
async function cenarioSemana() {
  const x = await cenarioProduto(m, 10, '2027-01-25');
  // Lote fabricado em 2027-01-15 não pode ter sido vendido em 08/01: produção anterior registrada.
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'producao_realizada',
      receita_id: x.receita,
      unidades_produzidas: 5,
      data_fabricacao: '2027-01-06',
      validade: '2027-01-20',
      conservacao_adequada: true,
      evidencia: 'Produção fictícia da semana',
      consumos: [{ insumo_id: x.mistura, quantidade: '100', unidade: 'g' }],
    }),
  );
  return x;
}
const gruposFechamento = async () =>
  (
    await m.db
      .prepare(
        `SELECT id FROM grupos_aprovacao WHERE correlacao_id LIKE 'fechamento:%' ORDER BY criado_em, id`,
      )
      .all<{ id: string }>()
  ).results;
const grupo = async (id: string) =>
  (await m.json<GrupoResposta>('GET', `/api/aprovacoes/grupos/${id}`)).corpo;

describe('indicadores sem IA: confirmado, relatado e previsão', () => {
  it('faturamento confirmado ≠ caixa; ocorrência relatada à parte; lucro indisponível (Q7)', async () => {
    const x = await cenarioSemana();
    const c = await conta();
    const p = await vendaNaSemana(2);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'aporte',
        conta_id: c,
        data: '2027-01-08',
        valor_centavos: 50_000,
        evidencia: 'Aporte fictício',
      }),
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'recebimento',
        conta_id: c,
        data: '2027-01-08',
        valor_centavos: PRECO,
        evidencia: 'Pix fictício',
        pedido_id: p.id,
      }),
    );
    // Pedido futuro (previsão) e relato divergente (sem estoque para 50 un).
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'pedido',
        data_pedido: '2027-01-05',
        data_entrega_prevista: '2027-01-09',
        modalidade: 'retirada',
        itens: [{ produto: 'Bolo de pote fictício', produto_id: x.produto, quantidade: 50 }],
      }),
    );
    const futuro = await um<{ id: string }>(
      m,
      `SELECT id FROM pedidos WHERE data_entrega_prevista = '2027-01-09'`,
    );
    const item = await um<{ id: string }>(
      m,
      `SELECT id FROM pedido_itens WHERE pedido_id = ?`,
      futuro.id,
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'entrega',
        pedido_id: futuro.id,
        data_efetiva: '2027-01-09',
        evidencia: 'Cliente fictício retirou',
        itens: [{ pedido_item_id: item.id, quantidade: 50 }],
      }),
    );
    const r = await m.json<Apuracao & { calculado_sem_ia: boolean }>(
      'GET',
      `/api/indicadores?inicio=${SEMANA.inicio}&fim=${SEMANA.fim}`,
    );
    expect(r.status).toBe(200);
    expect(r.corpo.calculado_sem_ia).toBe(true);
    expect(r.corpo.faturamento).toMatchObject({
      liquido_centavos: 2 * PRECO,
      qualidade: 'confirmado',
    });
    expect(r.corpo.relatado).toMatchObject({
      ocorrencias_pendentes: 1,
      valor_relatado_centavos: 50 * PRECO,
    });
    expect(r.corpo.previsao.valor_a_entregar_centavos).toBe(50 * PRECO);
    expect(r.corpo.caixa.por_tipo_centavos).toMatchObject({ aporte: 50_000, recebimento: PRECO });
    expect(r.corpo.resultado).toMatchObject({ lucro: null, margem: null, motivo: 'Q7_PENDENTE' });
    expect(r.corpo.completo).toBe(false);
    expect(r.corpo.pendencias.join(' ')).toMatch(
      /OCORRENCIA_ENTREGA_PENDENTE.*SALDO_DESCONHECIDO|SALDO_DESCONHECIDO.*OCORRENCIA/s,
    );
    expect(
      (
        await m.json(
          'GET',
          `/api/indicadores?inicio=${SEMANA.inicio}&fim=${SEMANA.fim}`,
          'dev-producao',
        )
      ).status,
    ).toBe(403);
    expect((await m.json('GET', `/api/indicadores?inicio=x&fim=${SEMANA.fim}`)).status).toBe(400);
  });
});

describe('B4: fechamento semanal e mensal', () => {
  it('períodos: última semana (segunda a domingo) e último mês completos', () => {
    expect(periodosFechados('2027-01-15')).toEqual([
      { periodicidade: 'semanal', inicio: '2027-01-04', fim: '2027-01-10' },
      { periodicidade: 'mensal', inicio: '2026-12-01', fim: '2026-12-31' },
    ]);
  });

  it('preparado automaticamente, aprovado na Central; incompleto com pendências; idempotente; snapshot imutável', async () => {
    await cenarioSemana();
    await vendaNaSemana(2);
    await prepararFechamentos(m.db, m.relogio.agora);
    await prepararFechamentos(m.db, m.relogio.agora);
    const gs = await gruposFechamento();
    // Auditoria 012 (apuração temporal): dez/2026 não tem fatos até o corte → só o semanal; sem duplicar.
    expect(gs.length).toBe(1);
    for (const g of gs) await aprovarGrupo(m, await grupo(g.id));
    const f = await um<{ completo: number; pendencias: string; numero: number; snapshot: string }>(
      m,
      `SELECT * FROM fechamentos WHERE periodicidade = 'semanal'`,
    );
    expect(f).toMatchObject({ completo: 0, numero: 1 });
    expect(JSON.parse(f.pendencias).join(' ')).toMatch(/SEM_CONTA_EMPRESARIAL/);
    expect(JSON.parse(f.snapshot).faturamento.liquido_centavos).toBe(2 * PRECO);
    expect(JSON.parse(f.snapshot).resultado.lucro).toBeNull();
    await prepararFechamentos(m.db, m.relogio.agora);
    expect((await gruposFechamento()).length).toBe(1);
    expect(await tenta(m, `UPDATE fechamentos SET completo = 1`)).toBe(false);
    expect(await tenta(m, `DELETE FROM fechamentos`)).toBe(false);
    expect(
      await tenta(
        m,
        `INSERT INTO fechamentos (id, empresa_id, periodicidade, inicio, fim, fuso, corte_instante, numero, impressao, snapshot, pendencias, completo, proposta_id, criado_em) VALUES ('fx', 'emp-a', 'semanal', '2026-12-28', '2027-01-03', 'x', 0, 1, 'i', '{}', '["X"]', 1, 'p', 0)`,
      ),
    ).toBe(false);
  });

  it('completo só sem pendências; fato legítimo posterior gera REVISÃO vinculada preservando o anterior', async () => {
    await cenarioSemana();
    const c = await conta();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'saldo_inicial',
        conta_id: c,
        data_referencia: '2027-01-03',
        valor_centavos: 10_000,
        evidencia: 'Extrato fictício',
      }),
    );
    const p = await vendaNaSemana(2);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'recebimento',
        conta_id: c,
        data: '2027-01-08',
        valor_centavos: 2 * PRECO,
        evidencia: 'Pix fictício',
        pedido_id: p.id,
      }),
    );
    await prepararFechamentos(m.db, m.relogio.agora);
    for (const g of await gruposFechamento()) await aprovarGrupo(m, await grupo(g.id));
    const v1 = await um<{ id: string; completo: number; snapshot: string }>(
      m,
      `SELECT * FROM fechamentos WHERE periodicidade = 'semanal'`,
    );
    expect(v1.completo).toBe(1);
    expect(JSON.parse(v1.snapshot).caixa.contas[0]).toMatchObject({
      saldo_inicial_periodo: 10_000,
      saldo_final: 10_000 + 2 * PRECO,
    });
    // Fato legítimo do período registrado DEPOIS (não é bloqueado).
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'aporte',
        conta_id: c,
        data: '2027-01-09',
        valor_centavos: 1_000,
        evidencia: 'Aporte fictício esquecido',
      }),
    );
    await prepararFechamentos(m.db, m.relogio.agora);
    const gs = await gruposFechamento();
    for (const g of gs) {
      const gr = await grupo(g.id);
      if (gr.propostas.some((x) => x.estado_decisao === 'pendente')) await aprovarGrupo(m, gr);
    }
    const versoes = await m.db
      .prepare(
        `SELECT id, numero, revisa_id, snapshot FROM fechamentos WHERE periodicidade = 'semanal' ORDER BY numero`,
      )
      .all<{ id: string; numero: number; revisa_id: string | null; snapshot: string }>();
    expect(versoes.results.map((v) => v.numero)).toEqual([1, 2]);
    expect(versoes.results[1]!.revisa_id).toBe(v1.id);
    expect(JSON.parse(versoes.results[0]!.snapshot).caixa.por_tipo_centavos.aporte).toBeUndefined();
    expect(JSON.parse(versoes.results[1]!.snapshot).caixa.por_tipo_centavos.aporte).toBe(1_000);
  });

  it('fatos alterados entre preparo e aprovação: aprovação obsoleta; novo preparo reflete o estado atual', async () => {
    await cenarioSemana();
    await vendaNaSemana(1);
    await prepararFechamentos(m.db, m.relogio.agora);
    const antes = await gruposFechamento();
    await vendaNaSemana(1, '2027-01-07');
    const semanal = (await Promise.all(antes.map((g) => grupo(g.id)))).find((g) =>
      JSON.stringify(g).includes('semanal'),
    )!;
    expect(JSON.stringify((await decidirLote(m, semanal)).corpo)).toMatch(/OBSOLETA/);
    await prepararFechamentos(m.db, m.relogio.agora);
    expect((await gruposFechamento()).length).toBeGreaterThan(antes.length);
  });

  it('entrada manual: período em curso ou início inválido não é fechado', async () => {
    await cenarioSemana();
    const g = await enviarEProcessar(m, {
      tipo: 'fechamento',
      periodicidade: 'semanal',
      inicio: '2027-01-11',
    });
    expect(g.propostas).toHaveLength(0);
    expect(g.grupo.perguntas.join(' ')).toMatch(/ainda não encerrado/);
    const h = await enviarEProcessar(m, {
      tipo: 'fechamento',
      periodicidade: 'mensal',
      inicio: '2026-12-02',
    });
    expect(h.grupo.perguntas.join(' ')).toMatch(/inválido/);
    const vazio = await enviarEProcessar(m, {
      tipo: 'fechamento',
      periodicidade: 'mensal',
      inicio: '2026-12-01',
    });
    expect(vazio.grupo.perguntas.join(' ')).toMatch(/sem fatos/);
    await vendaNaSemana(1);
    const ok = await enviarEProcessar(m, {
      tipo: 'fechamento',
      periodicidade: 'semanal',
      inicio: '2027-01-04',
    });
    expect(ok.propostas.map((p) => p.action_type)).toEqual(['fechamento.registrar']);
    await aprovarGrupo(m, ok);
    expect(await m.contar('fechamentos', `periodicidade = 'semanal' AND numero = 1`)).toBe(1);
  });
});

describe('compromissos persistentes e alertas recorrentes por domínio', () => {
  it('compromisso com responsável e prazo; conclusão só com evidência; alerta resolvido; sem prazo → a confirmar', async () => {
    const s = await m.json('POST', '/api/entradas', 'dona', {
      tipo: 'estruturada',
      conteudo: { tipo: 'compromisso_conclusao', compromisso_id: 'x' },
    });
    expect(s.status).toBe(400);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'compromisso',
        tipo_compromisso: 'obrigacao',
        descricao: 'Declaração fictícia',
        prazo: '2027-01-16',
      }),
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'compromisso',
        tipo_compromisso: 'tarefa',
        descricao: 'Limpar câmara fria (fictício)',
      }),
    );
    const obrigacao = await um<{ id: string; responsavel: string }>(
      m,
      `SELECT * FROM compromissos WHERE tipo = 'obrigacao'`,
    );
    expect(obrigacao.responsavel).toBe('financeiro');
    await gerarAlertasPrazos(m.db, 'emp-a', m.relogio.agora);
    await gerarAlertasPrazos(m.db, 'emp-a', m.relogio.agora);
    expect(await m.contar('alertas_compromissos', `estado = 'aberto'`)).toBe(2);
    expect(await m.contar('alertas_compromissos', `janela = 'a_confirmar'`)).toBe(1);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'compromisso_conclusao',
        compromisso_id: obrigacao.id,
        evidencia: 'Protocolo fictício 123',
      }),
    );
    await gerarAlertasPrazos(m.db, 'emp-a', m.relogio.agora);
    expect(
      await m.contar('alertas_compromissos', `item_id = ? AND estado = 'resolvido'`, obrigacao.id),
    ).toBe(1);
    expect(
      (
        await um<{ estado: string; evidencia_conclusao: string }>(
          m,
          `SELECT * FROM compromissos WHERE id = ?`,
          obrigacao.id,
        )
      ).estado,
    ).toBe('concluido');
    // Produção vê só compromissos operacionais.
    const prod = await m.json<{ compromissos: { tipo: string }[] }>(
      'GET',
      '/api/compromissos',
      'dev-producao',
    );
    expect(prod.corpo.compromissos.map((x) => x.tipo)).toEqual(['tarefa']);
    expect(
      (await m.json('GET', '/api/alertas/prazos?dominio=vencimento_financeiro', 'dev-producao'))
        .status,
    ).toBe(403);
  });

  it('compromisso de pedido não é concluído manualmente; vencimento financeiro: alerta, quitação, estorno → nova ocorrência', async () => {
    const x = await cenarioProduto(m);
    const c = await conta();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'pedido',
        data_pedido: '2027-01-15',
        data_entrega_prevista: '2027-01-16',
        modalidade: 'retirada',
        itens: [{ produto: 'Bolo de pote fictício', produto_id: x.produto, quantidade: 2 }],
      }),
    );
    const p = await um<{ id: string }>(m, `SELECT id FROM pedidos`);
    const comp = await um<{ id: string }>(
      m,
      `SELECT id FROM compromissos WHERE origem_id = ?`,
      p.id,
    );
    expect(
      bloqueios(
        await enviarEProcessar(m, {
          tipo: 'compromisso_conclusao',
          compromisso_id: comp.id,
          evidencia: 'Tentativa fictícia',
        }),
        'compromisso.concluido',
      ),
    ).toMatch(/entrega ou cancelamento/);
    const rodar = () => gerarAlertasPrazos(m.db, 'emp-a', m.relogio.agora);
    await rodar();
    const fin = () => m.contar('alertas_financeiros', `estado = 'aberto'`);
    expect(await fin()).toBe(1);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'recebimento',
        conta_id: c,
        data: '2027-01-15',
        valor_centavos: 2 * PRECO,
        evidencia: 'Pix fictício',
        pedido_id: p.id,
      }),
    );
    await rodar();
    expect(await fin()).toBe(0);
    const r = await um<{ id: string }>(m, `SELECT id FROM movimentos_financeiros`);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'estorno_financeiro',
        movimento_id: r.id,
        motivo: 'Pix contestado (fictício)',
        evidencia: 'Registro fictício',
      }),
    );
    m.relogio.agora += 60_000;
    await rodar();
    expect(await fin()).toBe(1);
    expect(await m.contar('alertas_financeiros')).toBe(2); // histórico preservado
    expect(
      await tenta(
        m,
        `UPDATE alertas_financeiros SET estado = 'aberto', resolvido_em = NULL WHERE estado = 'resolvido'`,
      ),
    ).toBe(false);
    const visto = await m.json<{ alertas: unknown[] }>(
      'GET',
      '/api/alertas/prazos?dominio=vencimento_financeiro',
    );
    expect(visto.corpo.alertas).toHaveLength(1);
  });
});

describe('T-10: simulação de promoção sem execução', () => {
  it('sem custo/parâmetros confirmados: margem desconhecida e oferta bloqueada; nada é proposto', async () => {
    const x = await cenarioProduto(m);
    const propostas = await m.contar('propostas');
    const r = await m.json<Record<string, unknown>>('POST', '/api/simulacoes/promocao', 'dona', {
      produto_id: x.produto,
      preco_promocional_centavos: 100,
      quantidade: 10,
    });
    expect(r.corpo).toMatchObject({
      simulacao_sem_gravacao: true,
      executado: false,
      margem: 'desconhecida',
      oferta_definitiva: 'bloqueada',
    });
    expect(await m.contar('propostas')).toBe(propostas);
    expect(
      (
        await m.json('POST', '/api/simulacoes/promocao', 'dev-producao', {
          produto_id: x.produto,
          preco_promocional_centavos: 1,
          quantidade: 1,
        })
      ).status,
    ).toBe(403);
  });

  it('abaixo do equilíbrio: perda exibida e decisão excepcional exigida; nada executado', async () => {
    const x = await cenarioProduto(m);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'preco_insumo',
        insumo: 'Pote fictício',
        preco_centavos: 1000,
        conteudo: '10',
        unidade: 'un',
        data_referencia: '2027-01-10',
      }),
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'parametros',
        valor_hora_centavos: 0,
        taxa_percentual_pb: 0,
        tarifa_fixa_centavos: 0,
      }),
    );
    await m.cron(4);
    const propostas = await m.contar('propostas');
    const r = await m.json<Record<string, unknown>>('POST', '/api/simulacoes/promocao', 'dona', {
      produto_id: x.produto,
      preco_promocional_centavos: 1,
      quantidade: 10,
    });
    expect(r.corpo).toMatchObject({
      executado: false,
      abaixoDoEquilibrio: true,
      exigeDecisaoExcepcional: true,
    });
    expect(r.corpo.perdaEstimadaCentavos as number).toBeGreaterThan(0);
    expect(await m.contar('propostas')).toBe(propostas);
  });
});

describe('D14: metas no snapshot do fechamento', () => {
  const meta = (extra: Record<string, unknown> = {}) => ({
    tipo: 'meta',
    categoria: 'personalizada',
    nome: 'Meta fictícia de indicações',
    status: 'ativa',
    inicio: '2027-01-01',
    fim: '2027-01-31',
    alvo: 10,
    unidade: 'indicações',
    ...extra,
  });
  const semanal = async () => {
    await prepararFechamentos(m.db, m.relogio.agora);
    for (const g of await gruposFechamento()) {
      const gr = await grupo(g.id);
      if (gr.propostas.some((x) => x.estado_decisao === 'pendente')) await aprovarGrupo(m, gr);
    }
    return (
      await m.db
        .prepare(
          `SELECT numero, snapshot FROM fechamentos WHERE periodicidade = 'semanal' ORDER BY numero`,
        )
        .all<{ numero: number; snapshot: string }>()
    ).results.map((v) => ({ numero: v.numero, snap: JSON.parse(v.snapshot) }));
  };

  it('prepara e aprova um período com metas registradas e sem fatos financeiros', async () => {
    await aprovarGrupo(m, await enviarEProcessar(m, meta({ status: 'encerrada' })));
    const r = await semanal();
    expect(r).toHaveLength(1);
    expect(r[0]!.snap.metas).toMatchObject([
      { status: 'encerrada', progresso: null, resultados_considerados: 0 },
    ]);
  });

  it('invalida preparo obsoleto e conserva o corte local para metas de produção', async () => {
    const x = await cenarioProduto(m);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, meta({ categoria: 'producao', alvo: 100, unidade: undefined })),
    );
    await prepararFechamentos(m.db, m.relogio.agora);
    const abertoId = (await gruposFechamento())[0]!.id;
    const aberto = await grupo(abertoId);
    // 01h UTC ainda pertence a 10/01 para a empresa. A produção do cenário em 15/01 fica fora.
    const agora = m.relogio.agora;
    m.relogio.agora = Date.UTC(2027, 0, 11, 1);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'producao_realizada',
        receita_id: x.receita,
        unidades_produzidas: 2,
        data_fabricacao: '2027-01-10',
        validade: '2027-01-25',
        conservacao_adequada: true,
        evidencia: 'Produção fictícia da semana',
        consumos: [{ insumo_id: x.mistura, quantidade: '100', unidade: 'g' }],
      }),
    );
    m.relogio.agora = agora;
    const tentativa = await decidirLote(m, aberto);
    expect(tentativa.status).toBe(409);
    await prepararFechamentos(m.db, m.relogio.agora);
    const alternativas = await gruposFechamento();
    const nova = await grupo(alternativas.find((g) => g.id !== abertoId)!.id);
    await aprovarGrupo(m, nova);
    const { snapshot } = await um<{ snapshot: string }>(
      m,
      "SELECT snapshot FROM fechamentos WHERE periodicidade = 'semanal'",
    );
    expect(JSON.parse(snapshot).metas).toMatchObject([{ progresso: 2 }]);
  });

  it('sem metas, o snapshot não ganha seção de metas (histórico idêntico); com meta, entra com corte no último dia e "sem resultado" ≠ zero', async () => {
    await cenarioSemana();
    await vendaNaSemana(1);
    const v1 = await semanal();
    expect(v1).toHaveLength(1);
    expect(v1[0]!.snap.metas).toBeUndefined();

    await aprovarGrupo(m, await enviarEProcessar(m, meta()));
    const v2 = await semanal();
    expect(v2.map((v) => v.numero)).toEqual([1, 2]);
    expect(v2[0]!.snap.metas).toBeUndefined(); // o snapshot aprovado anterior permanece intacto
    const metas = v2[1]!.snap.metas as {
      nome: string;
      corte: string;
      progresso: number | null;
      atingida: boolean | null;
      status: string;
    }[];
    expect(metas).toHaveLength(1);
    expect(metas[0]).toMatchObject({
      nome: 'Meta fictícia de indicações',
      corte: '2027-01-10',
      progresso: null,
      atingida: null,
      status: 'ativa',
    });
  });

  it('resultado registrado depois gera NOVA revisão; a anterior não muda; meta marcada fora do fechamento não entra', async () => {
    await cenarioSemana();
    await vendaNaSemana(1);
    await aprovarGrupo(m, await enviarEProcessar(m, meta()));
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, meta({ nome: 'Meta fora', fora_do_fechamento: true })),
    );
    const v1 = await semanal();
    const ultima = v1[v1.length - 1]!;
    expect((ultima.snap.metas as { nome: string }[]).map((x) => x.nome)).toEqual([
      'Meta fictícia de indicações',
    ]);
    const id = (
      await m.json<{ metas: { id: string; nome: string }[] }>('GET', '/api/metas')
    ).corpo.metas.find((x) => x.nome === 'Meta fictícia de indicações')!.id;
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'meta_registro',
        meta_id: id,
        data: '2027-01-05',
        valor: 4,
        evidencia: 'Contagem fictícia',
      }),
    );
    const v2 = await semanal();
    expect(v2.length).toBe(v1.length + 1);
    const nova = v2[v2.length - 1]!.snap.metas as { progresso: number | null }[];
    expect(nova[0]!.progresso).toBe(4);
    expect(JSON.stringify(v2[v1.length - 1]!.snap)).toBe(JSON.stringify(ultima.snap));
  });
});
