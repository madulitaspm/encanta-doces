/**
 * Auditoria 013 — ajustes finais da apuração temporal:
 *  1. parcelas de renegociação têm data efetiva de ORIGEM e não entram em períodos anteriores;
 *  2. saldo inicial: correção retroativa (mesma referência) ≠ nova referência; períodos antigos
 *     não ficam com saldo desconhecido artificial;
 *  3. identificação canônica só com fatos relevantes ao período (sem revisões por fatos
 *     posteriores irrelevantes) e data LOCAL da empresa na inclusão de contas.
 * DADOS FICTÍCIOS; D1 local; dia local 2027-01-15.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar, type Mundo } from './apoio-02a';
import { cenarioProduto, tenta, um } from './apoio-02c';
import { prepararFechamentos } from '../src/fechamentos/servico';
import { lerPeriodo, type Apuracao } from '../src/indicadores/consultas';
import { aplicarMigracao, criarBancoTeste, MIGRACOES, semearDev } from './d1';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const DEZ = { inicio: '2026-12-01', fim: '2026-12-31' };
const indicadores = async (p: { inicio: string; fim: string }) =>
  (await m.json<Apuracao>('GET', `/api/indicadores?inicio=${p.inicio}&fim=${p.fim}`)).corpo;
const canonicoDez = async () => (await lerPeriodo(m.db, 'emp-a', DEZ.inicio, DEZ.fim)).canonico;
const revisoesDez = async () =>
  (await m.db
    .prepare(
      `SELECT COUNT(*) AS n FROM grupos_aprovacao WHERE correlacao_id LIKE 'fechamento:mensal:2026-12-01:v2:%'`,
    )
    .first<{ n: number }>())!.n;
async function fecharDezembro() {
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'fechamento',
      periodicidade: 'mensal',
      inicio: '2026-12-01',
    }),
  );
  expect(await m.contar('fechamentos', `periodicidade = 'mensal' AND inicio = '2026-12-01'`)).toBe(
    1,
  );
}
async function conta(nome = 'Conta fictícia') {
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, { tipo: 'conta_financeira', nome, tipo_conta: 'conta_bancaria' }),
  );
  return (await um<{ id: string }>(m, `SELECT id FROM contas_financeiras WHERE nome = ?`, nome)).id;
}
const saldo = (contaId: string, data_referencia: string, valor_centavos: number) =>
  enviarEProcessar(m, {
    tipo: 'saldo_inicial',
    conta_id: contaId,
    data_referencia,
    valor_centavos,
    evidencia: `Extrato fictício ${data_referencia}`,
  });

describe('1. renegociação não retroage', () => {
  it('parcelas novas nascem na data da renegociação; dezembro inalterado e sem revisão', async () => {
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'titulo',
        natureza: 'pagar',
        descricao: 'Aluguel fictício',
        competencia: '2026-12-01',
        parcelas: [{ vencimento: '2026-12-20', valor_centavos: 10_000 }],
      }),
    );
    await fecharDezembro();
    const t = await um<{ id: string }>(m, `SELECT id FROM titulos`);
    const antes = await canonicoDez();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'renegociacao',
        titulo_id: t.id,
        motivo: 'Acordo fictício',
        parcelas: [
          { vencimento: '2027-01-30', valor_centavos: 6_000 },
          { vencimento: '2027-02-28', valor_centavos: 4_000 },
        ],
      }),
    );
    const novas = await m.db
      .prepare(`SELECT data_efetiva FROM parcelas WHERE numero > 1 ORDER BY numero`)
      .all<{ data_efetiva: string }>();
    expect(novas.results.map((p) => p.data_efetiva)).toEqual(['2027-01-15', '2027-01-15']);
    const dez = await indicadores(DEZ);
    expect(dez.contas_a_pagar).toMatchObject({ aberto_centavos: 10_000, vencido_centavos: 10_000 });
    expect(await canonicoDez()).toBe(antes);
    await prepararFechamentos(m.db, m.relogio.agora);
    expect(await revisoesDez()).toBe(0);
    const jan = await indicadores({ inicio: '2027-01-01', fim: '2027-01-15' });
    expect(jan.contas_a_pagar).toMatchObject({
      aberto_centavos: 10_000,
      vencido_centavos: 0,
      proximos_30_dias_centavos: 6_000,
    });
    expect(
      await tenta(
        m,
        `INSERT INTO parcelas (id, empresa_id, titulo_id, numero, vencimento, valor_centavos, proposta_id, criado_em, data_efetiva) VALUES ('px', 'emp-a', ?, 9, '2027-03-01', 1, 'p', 0, '2026-11-01')`,
        t.id,
      ),
    ).toBe(false);
  });
});

describe('2. saldo inicial: correção retroativa × nova referência', () => {
  it('nova referência não deixa períodos anteriores com saldo desconhecido nem gera revisão; correção gera', async () => {
    const c = await conta();
    await aprovarGrupo(m, await saldo(c, '2026-11-30', 1_000));
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'aporte',
        conta_id: c,
        data: '2026-12-10',
        valor_centavos: 500,
        evidencia: 'Aporte fictício',
      }),
    );
    await fecharDezembro();
    expect((await indicadores(DEZ)).caixa.contas[0]).toMatchObject({
      saldo_inicial_periodo: 1_000,
      saldo_final: 1_500,
      situacao: 'conhecido',
    });
    const antes = await canonicoDez();
    // NOVA referência (outra data): vale do corte dela em diante.
    const nova = await saldo(c, '2027-01-10', 9_000);
    await aprovarGrupo(m, nova);
    expect(
      (
        await um<{ substitui_id: string | null }>(
          m,
          `SELECT substitui_id FROM saldos_iniciais WHERE data_referencia = '2027-01-10'`,
        )
      ).substitui_id,
    ).toBeNull();
    expect((await indicadores(DEZ)).caixa.contas[0]).toMatchObject({
      saldo_final: 1_500,
      situacao: 'conhecido',
    });
    expect(
      (await indicadores({ inicio: '2027-01-11', fim: '2027-01-15' })).caixa.contas[0]!.saldo_final,
    ).toBe(9_000);
    expect(await canonicoDez()).toBe(antes);
    await prepararFechamentos(m.db, m.relogio.agora);
    expect(await revisoesDez()).toBe(0);
    // CORREÇÃO retroativa da referência de 30/11: dezembro muda e é revisado; a vigente continua a de janeiro.
    await aprovarGrupo(m, await saldo(c, '2026-11-30', 1_200));
    expect((await indicadores(DEZ)).caixa.contas[0]!.saldo_final).toBe(1_700);
    expect(
      (
        await um<{ data_referencia: string }>(
          m,
          `SELECT data_referencia FROM saldos_iniciais WHERE vigente = 1`,
        )
      ).data_referencia,
    ).toBe('2027-01-10');
    expect(await m.contar('saldos_iniciais')).toBe(3);
    await prepararFechamentos(m.db, m.relogio.agora);
    expect(await revisoesDez()).toBe(1);
    const atual = await m.json<{ saldo: { saldoCentavos: number } }>(
      'GET',
      `/api/financeiro/contas/${c}`,
    );
    expect(atual.corpo.saldo.saldoCentavos).toBe(9_000);
    // O banco recusa correção apontando para outra referência e dupla substituição.
    const original = await um<{ id: string }>(m, `SELECT id FROM saldos_iniciais WHERE numero = 1`);
    expect(
      await tenta(
        m,
        `INSERT INTO saldos_iniciais (id, empresa_id, conta_id, numero, data_referencia, valor_centavos, evidencia, vigente, substitui_id, proposta_id, criado_em) VALUES ('sx', 'emp-a', ?, 9, '2026-12-31', 1, 'x x x', 0, ?, 'p', 0)`,
        c,
        original.id,
      ),
    ).toBe(false);
    expect(
      await tenta(
        m,
        `INSERT INTO saldos_iniciais (id, empresa_id, conta_id, numero, data_referencia, valor_centavos, evidencia, vigente, substitui_id, proposta_id, criado_em) VALUES ('sy', 'emp-a', ?, 9, '2026-11-30', 1, 'x x x', 0, ?, 'p', 0)`,
        c,
        original.id,
      ),
    ).toBe(false);
  });
});

describe('3. identificação só com fatos relevantes e data local das contas', () => {
  it('conta, pedido e título posteriores ao corte não alteram dezembro nem geram revisão', async () => {
    const c = await conta('Conta antiga fictícia');
    await aprovarGrupo(m, await saldo(c, '2026-11-30', 0));
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'aporte',
        conta_id: c,
        data: '2026-12-05',
        valor_centavos: 100,
        evidencia: 'Aporte fictício',
      }),
    );
    // A conta "antiga" foi aberta em 15/01 (registro), mas tem fatos até o corte: entra em dezembro.
    await fecharDezembro();
    const antes = await canonicoDez();
    await conta('Conta nova fictícia');
    const x = await cenarioProduto(m);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'pedido',
        data_pedido: '2027-01-15',
        data_entrega_prevista: '2027-01-20',
        modalidade: 'retirada',
        itens: [{ produto: 'Bolo de pote fictício', produto_id: x.produto, quantidade: 1 }],
      }),
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'titulo',
        natureza: 'pagar',
        descricao: 'Despesa fictícia de janeiro',
        competencia: '2027-01-15',
        parcelas: [{ vencimento: '2027-01-30', valor_centavos: 50 }],
      }),
    );
    expect(await canonicoDez()).toBe(antes);
    expect((await indicadores(DEZ)).caixa.contas.map((k) => k.nome)).toEqual([
      'Conta antiga fictícia',
    ]);
    await prepararFechamentos(m.db, m.relogio.agora);
    expect(await revisoesDez()).toBe(0);
  });

  it('a abertura da conta usa a data LOCAL da empresa, não a data UTC', async () => {
    // 2027-01-16T01:00Z = 2027-01-15 22:00 em America/Sao_Paulo.
    m.relogio.agora = Date.UTC(2027, 0, 16, 1, 0, 0);
    const c = await conta('Conta noturna fictícia');
    const d = await um<{ data_abertura: string; criado_em: number }>(
      m,
      `SELECT data_abertura, criado_em FROM contas_financeiras WHERE id = ?`,
      c,
    );
    expect(new Date(d.criado_em).toISOString().slice(0, 10)).toBe('2027-01-16');
    expect(d.data_abertura).toBe('2027-01-15');
    const ate15 = await indicadores({ inicio: '2027-01-15', fim: '2027-01-15' });
    expect(ate15.caixa.contas.map((k) => k.nome)).toEqual(['Conta noturna fictícia']);
    expect(ate15.pendencias.join(' ')).toMatch(/SALDO_DESCONHECIDO:Conta noturna/);
    const ate14 = await indicadores({ inicio: '2027-01-14', fim: '2027-01-14' });
    expect(ate14.caixa.contas).toHaveLength(0);
  });
});

describe('migração 0012 sobre base com dados', () => {
  it('preenche a origem das parcelas (renegociação na data do ajuste) e a abertura das contas', async () => {
    const b = await criarBancoTeste(MIGRACOES.filter((x) => x < 'migrations/0012'));
    try {
      const db = b.db;
      await semearDev(db);
      await db.batch([
        db.prepare(
          `INSERT INTO contas_financeiras (id, empresa_id, nome, nome_normalizado, tipo, proposta_id, criado_em) VALUES ('c1', 'emp-a', 'C', 'c', 'caixa_fisico', 'p', 1798761600000)`,
        ),
        db.prepare(
          `INSERT INTO titulos (id, empresa_id, natureza, origem_tipo, origem_id, competencia, descricao, valor_original_centavos, estado, proposta_id, criado_em) VALUES ('t1', 'emp-a', 'pagar', 'despesa', 't1', '2026-12-01', 'd', 100, 'aberto', 'p-orig', 0)`,
        ),
        db.prepare(
          `INSERT INTO parcelas (id, empresa_id, titulo_id, numero, vencimento, valor_centavos, proposta_id, criado_em) VALUES ('pa1', 'emp-a', 't1', 1, '2026-12-20', 100, 'p-orig', 0)`,
        ),
        db.prepare(
          `INSERT INTO parcela_ajustes (id, empresa_id, parcela_id, valor_centavos, motivo, referencia_tipo, referencia_id, proposta_id, criado_em, data_efetiva) VALUES ('aj1', 'emp-a', 'pa1', -100, 'renegociacao', 'titulo', 't1', 'p-reneg', 0, '2027-01-12')`,
        ),
        db.prepare(
          `INSERT INTO parcelas (id, empresa_id, titulo_id, numero, vencimento, valor_centavos, proposta_id, criado_em) VALUES ('pa2', 'emp-a', 't1', 2, '2027-02-20', 100, 'p-reneg', 0)`,
        ),
      ]);
      await aplicarMigracao(db, 'migrations/0012_auditoria_013.sql');
      const r = await db
        .prepare(`SELECT id, data_efetiva FROM parcelas ORDER BY numero`)
        .all<{ id: string; data_efetiva: string }>();
      expect(r.results.map((x) => x.data_efetiva)).toEqual(['2026-12-01', '2027-01-12']);
      expect(
        (await db
          .prepare(`SELECT data_abertura FROM contas_financeiras`)
          .first<{ data_abertura: string }>())!.data_abertura,
      ).toBe('2027-01-01');
      await expect(
        db.prepare(`UPDATE parcelas SET data_efetiva = '2000-01-01'`).run(),
      ).rejects.toThrow();
      await expect(
        db.prepare(`UPDATE contas_financeiras SET data_abertura = '2000-01-01'`).run(),
      ).rejects.toThrow();
    } finally {
      await b.fechar();
    }
  });
});
