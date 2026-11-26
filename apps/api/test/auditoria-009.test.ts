/**
 * Auditoria 009 — correções pontuais da Fase 02B (regressões específicas):
 *  1. dimensão da quantidade × item do lote em todo movimento (sem conversão implícita);
 *  2. versão esperada do lote revalidada na decisão e atomicamente na execução;
 *  3. alertas recorrentes (resolvido → nova ocorrência), histórico e dedupe de ativos;
 *  4. "não aplicável" nunca libera alimento nem dispensa conservação; reclassificação entre
 *     proposta e execução;
 *  5. caminhos críticos do guardião de estoque.
 * DADOS FICTÍCIOS; D1 local. Dia local da empresa nos testes: 2027-01-15.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  aprovarGrupo,
  criarMundo,
  enviarEProcessar,
  receitaFicticia,
  type GrupoResposta,
  type Mundo,
} from './apoio-02a';
import { gerarAlertasEmpresa } from '../src/alertas/servico';
import { instrucoesEstoque } from '../src/central/efeitos-estoque';
import { executarLote } from '../src/db/lote';
import type { EfeitoBanco, PropostaBanco } from '../src/central/tipos';
import { aplicarMigracao, criarBancoTeste, MIGRACOES, semearDev } from './d1';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const HOJE = '2027-01-15';
const prop = (g: GrupoResposta, action: string) =>
  g.propostas.find((p) => p.action_type === action)!;
const bloqueios = (g: GrupoResposta, action: string) => prop(g, action).bloqueios.join(' ');
const um = async <T = Record<string, unknown>>(sql: string, ...p: unknown[]) =>
  (await m.db
    .prepare(sql)
    .bind(...p)
    .first<T>())!;
const tenta = async (sql: string, ...p: unknown[]) => {
  try {
    await m.db
      .prepare(sql)
      .bind(...p)
      .run();
    return true;
  } catch {
    return false;
  }
};
const estadoProposta = async (id: string) =>
  (
    await m.json<{
      proposta: { estado_decisao: string; estado_execucao: string; motivo_estado: string | null };
    }>('GET', `/api/aprovacoes/propostas/${id}`)
  ).corpo.proposta;
/** Aprova sem processar a fila: a execução só ocorre no próximo `m.cron()`. */
const decidirLote = (g: GrupoResposta) =>
  m.json('POST', '/api/aprovacoes/lote', 'dona', {
    propostas: g.propostas
      .filter((p) => p.individual === 0)
      .map((p) => ({ id: p.id, versao: p.versao })),
  });

async function base() {
  await aprovarGrupo(m, await enviarEProcessar(m, receitaFicticia()));
  const id = async (nome: string) =>
    (
      await um<{ id: string }>(
        `SELECT id FROM insumos WHERE empresa_id = 'emp-a' AND nome = ?`,
        nome,
      )
    ).id;
  const receita = await um<{ id: string }>(`SELECT id FROM receitas WHERE empresa_id = 'emp-a'`);
  return {
    mistura: await id('Mistura fictícia'),
    pote: await id('Pote fictício'),
    receita: receita.id,
  };
}
let seq = 0;
const compra = (item: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  tipo: 'compra',
  fornecedor: 'Atacado Fictício',
  novo_fornecedor_confirmado: true,
  numero: String(5000 + ++seq),
  serie: '1',
  data_compra: `2026-11-${String(1 + (seq % 28)).padStart(2, '0')}`,
  itens: [
    {
      insumo: 'Mistura fictícia',
      quantidade: '2',
      unidade: 'kg',
      preco_total_centavos: 3000,
      validade: '2027-03-01',
      conservacao_adequada: true,
      ...item,
    },
  ],
  ...extra,
});
const comprar = async (item: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  aprovarGrupo(m, await enviarEProcessar(m, compra(item, extra)));
const potes = {
  insumo: 'Pote fictício',
  quantidade: '20',
  unidade: 'un',
  preco_total_centavos: 1000,
  validade: undefined,
};
const loteDe = (insumoId: string) =>
  um<{
    id: string;
    saldo_milesimos: number;
    reservado_milesimos: number;
    estado: string;
    versao: number;
    validade_status: string;
    conservacao_status: string;
  }>(
    `SELECT * FROM lotes WHERE empresa_id = 'emp-a' AND insumo_id = ? ORDER BY criado_em DESC, id LIMIT 1`,
    insumoId,
  );
const perda = (loteId: string, quantidade = '100', unidade = 'g') => ({
  tipo: 'perda',
  lote_id: loteId,
  quantidade,
  unidade,
  evidencia: 'Registro fictício',
  motivo: 'Teste de regressão',
});
const classificar = async (
  insumoId: string,
  nome: string,
  validade_aplicavel: 'obrigatoria' | 'nao_aplicavel',
) =>
  aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'insumo_parametros',
      insumo: nome,
      insumo_id: insumoId,
      validade_aplicavel,
    }),
  );

/** Guardas de um efeito montadas diretamente (sem guardião), executadas num lote que nada grava. */
async function guardasPassam(tipo: string, dados: Record<string, unknown>) {
  const est = instrucoesEstoque(
    {
      db: m.db,
      proposta: { id: 'p-teste', empresa_id: 'emp-a' } as PropostaBanco,
      correlacaoId: 'c',
      agora: m.relogio.agora,
      hoje: HOJE,
    },
    { tipo, dados: JSON.stringify(dados) } as EfeitoBanco,
  )!;
  return (await executarLote(m.db, est.guardas)).ok;
}

describe('1. dimensão da quantidade × item do lote', () => {
  it('perda, descarte e ajustes em unidade incompatível são bloqueados (massa ≠ volume ≠ unidade)', async () => {
    const ids = await base();
    await comprar();
    const lote = await loteDe(ids.mistura);
    for (const [tipo, unidade] of [
      ['perda', 'mL'],
      ['descarte', 'L'],
      ['ajuste_positivo', 'un'],
      ['ajuste_negativo', 'mL'],
    ] as const) {
      const g = await enviarEProcessar(m, { ...perda(lote.id, '1', unidade), tipo });
      expect(bloqueios(g, `estoque.${tipo}`), `${tipo} em ${unidade}`).toMatch(/incompatível/);
      await aprovarGrupo(m, g);
    }
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(2_000_000);
    expect(await m.contar('movimentos_estoque', `tipo <> 'entrada_compra'`)).toBe(0);
    // Mesma dimensão em outra unidade (kg → g) continua válida.
    await aprovarGrupo(m, await enviarEProcessar(m, perda(lote.id, '0.1', 'kg')));
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(1_900_000);
  });

  it('lote de produto acabado só aceita unidade', async () => {
    const ids = await base();
    await comprar();
    const mistura = await loteDe(ids.mistura);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'producao_realizada',
        receita_id: ids.receita,
        unidades_produzidas: 5,
        data_fabricacao: HOJE,
        validade: '2027-01-20',
        conservacao_adequada: true,
        evidencia: 'Registro fictício',
        consumos: [
          {
            insumo_id: ids.mistura,
            quantidade: '500',
            unidade: 'g',
            lotes: [{ lote_id: mistura.id, quantidade: '500' }],
          },
        ],
      }),
    );
    const acabado = await um<{ id: string }>(`SELECT id FROM lotes WHERE item_tipo = 'produto'`);
    expect(
      bloqueios(await enviarEProcessar(m, perda(acabado.id, '100', 'g')), 'estoque.perda'),
    ).toMatch(/incompatível/);
    expect(
      bloqueios(await enviarEProcessar(m, perda(acabado.id, '1', 'un')), 'estoque.perda'),
    ).toBe('');
  });

  it('a guarda atômica recusa dimensão divergente ou ausente mesmo sem o guardião', async () => {
    const ids = await base();
    await comprar();
    const l = await loteDe(ids.mistura);
    const dados = {
      id: 'mv',
      loteId: l.id,
      tipo: 'perda',
      q: 1000,
      versaoEsperada: l.versao,
      evidencia: 'x',
      motivo: 'y',
    };
    expect(await guardasPassam('movimento.registrar', { ...dados, dimensao: 'massa' })).toBe(true);
    expect(await guardasPassam('movimento.registrar', { ...dados, dimensao: 'volume' })).toBe(
      false,
    );
    expect(await guardasPassam('movimento.registrar', { ...dados, dimensao: 'unidade' })).toBe(
      false,
    );
    expect(await guardasPassam('movimento.registrar', dados)).toBe(false); // sem dimensão: fail-closed
  });
});

describe('2. versão esperada do lote: decisão e execução atômica', () => {
  it('na DECISÃO: aprovação sobre versão antiga do lote é recusada (409 OBSOLETA), nada é aplicado', async () => {
    const ids = await base();
    await comprar();
    const l = await loteDe(ids.mistura);
    const a = await enviarEProcessar(m, perda(l.id));
    const b = await enviarEProcessar(m, perda(l.id));
    await aprovarGrupo(m, a);
    const r = await aprovarGrupo(m, b);
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.corpo)).toMatch(/OBSOLETA/);
    // Central da 02A: a decisão recusada não muda a proposta (segue pendente para corrigir/rejeitar).
    expect((await estadoProposta(prop(b, 'estoque.perda').id)).estado_decisao).toBe('pendente');
    expect(
      await m.contar(
        'decisoes',
        `proposta_id = ? AND acao = 'aprovar'`,
        prop(b, 'estoque.perda').id,
      ),
    ).toBe(0);
    expect(await m.contar('movimentos_estoque', `tipo = 'perda'`)).toBe(1);
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(1_900_000);
  });

  it('entre decisão e EXECUÇÃO: as duas aprovadas, só a primeira executa; a outra não é aplicada em silêncio', async () => {
    const ids = await base();
    await comprar();
    const l = await loteDe(ids.mistura);
    const a = await enviarEProcessar(m, perda(l.id));
    const b = await enviarEProcessar(m, perda(l.id));
    expect((await decidirLote(a)).status).toBe(200);
    expect((await decidirLote(b)).status).toBe(200); // ambas válidas no momento da decisão
    await m.cron(4);
    const estados = await Promise.all(
      [a, b].map((g) => estadoProposta(prop(g, 'estoque.perda').id)),
    );
    expect(estados.filter((e) => e.estado_execucao === 'concluida')).toHaveLength(1);
    const outra = estados.find((e) => e.estado_execucao !== 'concluida')!;
    expect(outra.estado_decisao === 'invalidada' || outra.estado_execucao === 'falhou').toBe(true);
    expect(outra.motivo_estado).toMatch(/OBSOLETA|GUARDA|movimento_lote_possivel/);
    expect(await m.contar('movimentos_estoque', `tipo = 'perda'`)).toBe(1);
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(1_900_000);
  });

  it('a guarda atômica recusa versão diferente (movimento, estorno e reserva)', async () => {
    const ids = await base();
    await comprar();
    const l = await loteDe(ids.mistura);
    const mv = {
      id: 'mv',
      loteId: l.id,
      tipo: 'perda',
      q: 1000,
      dimensao: 'massa',
      evidencia: 'x',
      motivo: 'y',
    };
    expect(await guardasPassam('movimento.registrar', { ...mv, versaoEsperada: l.versao })).toBe(
      true,
    );
    expect(
      await guardasPassam('movimento.registrar', { ...mv, versaoEsperada: l.versao - 1 }),
    ).toBe(false);
    expect(await guardasPassam('movimento.registrar', { ...mv, versaoEsperada: null })).toBe(false);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'producao_planejada',
        receita_id: ids.receita,
        unidades: 10,
        data: HOJE,
      }),
    );
    const prod = await um<{ id: string }>(`SELECT id FROM producoes`);
    const res = { id: 'r', loteId: l.id, producaoId: prod.id, q: 1000, movimentoId: 'm' };
    expect(await guardasPassam('reserva.criar', { ...res, versaoEsperada: l.versao })).toBe(true);
    expect(await guardasPassam('reserva.criar', { ...res, versaoEsperada: l.versao + 1 })).toBe(
      false,
    );
  });

  it('reserva e estorno propostos antes de outra mudança no lote também são invalidados', async () => {
    const ids = await base();
    await comprar();
    const l = await loteDe(ids.mistura);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'producao_planejada',
        receita_id: ids.receita,
        unidades: 10,
        data: HOJE,
      }),
    );
    const prod = await um<{ id: string }>(`SELECT id FROM producoes`);
    const reserva = await enviarEProcessar(m, {
      tipo: 'reserva',
      producao_id: prod.id,
      itens: [{ lote_id: l.id, quantidade: '100' }],
    });
    const entrada = await um<{ id: string }>(
      `SELECT id FROM movimentos_estoque WHERE tipo = 'entrada_compra'`,
    );
    const estorno = await enviarEProcessar(m, {
      tipo: 'estorno',
      movimento_id: entrada.id,
      evidencia: 'Devolução fictícia',
      motivo: 'Teste',
    });
    await aprovarGrupo(m, await enviarEProcessar(m, perda(l.id)));
    expect(JSON.stringify((await aprovarGrupo(m, reserva)).corpo)).toMatch(/OBSOLETA/);
    expect(JSON.stringify((await aprovarGrupo(m, estorno)).corpo)).toMatch(/OBSOLETA/);
    expect(await m.contar('reservas')).toBe(0);
    expect(await m.contar('movimentos_estoque', 'estorno_de IS NOT NULL')).toBe(0);
  });
});

describe('3. alertas recorrentes', () => {
  it('estoque baixo → reposição → novo estoque baixo: novo alerta, histórico preservado, sem duplicar ativos', async () => {
    const ids = await base();
    await comprar({ quantidade: '1' });
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'insumo_parametros',
        insumo: 'Mistura fictícia',
        insumo_id: ids.mistura,
        estoque_minimo: { quantidade: '2', unidade: 'kg' },
      }),
    );
    const rodar = () => gerarAlertasEmpresa(m.db, 'emp-a', m.relogio.agora);
    const contar = (estado: string) =>
      m.contar('alertas', `dominio = 'estoque_minimo' AND estado = ?`, estado);
    await rodar();
    await rodar();
    expect([await contar('aberto'), await contar('resolvido')]).toEqual([1, 0]);
    await comprar(); // reposição: 3 kg
    await rodar();
    expect([await contar('aberto'), await contar('resolvido')]).toEqual([0, 1]);
    const lote = await loteDe(ids.mistura);
    await aprovarGrupo(m, await enviarEProcessar(m, perda(lote.id, '1.5', 'kg'))); // 1,5 kg < 2 kg
    m.relogio.agora += 60_000;
    await rodar();
    await rodar();
    expect([await contar('aberto'), await contar('resolvido')]).toEqual([1, 1]);
    const linhas = await m.db
      .prepare(
        `SELECT chave_base, chave_dedupe, estado FROM alertas WHERE dominio = 'estoque_minimo' ORDER BY criado_em`,
      )
      .all<{ chave_base: string; chave_dedupe: string; estado: string }>();
    expect(new Set(linhas.results.map((l) => l.chave_base)).size).toBe(1);
    expect(new Set(linhas.results.map((l) => l.chave_dedupe)).size).toBe(2);
    // Histórico imutável: sem reabertura, sem alteração e sem exclusão; um único ativo por chave.
    expect(
      await tenta(
        `UPDATE alertas SET estado = 'aberto', resolvido_em = NULL WHERE estado = 'resolvido'`,
      ),
    ).toBe(false);
    expect(await tenta(`UPDATE alertas SET detalhes = '{}' WHERE estado = 'resolvido'`)).toBe(
      false,
    );
    expect(await tenta(`DELETE FROM alertas`)).toBe(false);
    expect(
      await tenta(
        `INSERT INTO alertas (id, empresa_id, dominio, item_tipo, item_id, janela, chave_dedupe, chave_base, criado_em)
         SELECT 'dup', empresa_id, dominio, item_tipo, item_id, janela, 'outra', chave_base, 0 FROM alertas WHERE estado = 'aberto'`,
      ),
    ).toBe(false);
    expect(
      await tenta(
        `INSERT INTO alertas (id, empresa_id, dominio, item_tipo, item_id, janela, chave_dedupe, criado_em) VALUES ('s', 'emp-a', 'estoque_minimo', 'insumo', 'x', 'abaixo', 'k', 0)`,
      ),
    ).toBe(false);
  });

  it('validade: lote que volta a ficar a confirmar após correção gera nova ocorrência', async () => {
    const ids = await base();
    await comprar({ validade: undefined });
    const lote = await loteDe(ids.mistura);
    const rodar = () => gerarAlertasEmpresa(m.db, 'emp-a', m.relogio.agora);
    await rodar();
    expect(
      await m.contar(
        'alertas',
        `item_id = ? AND estado = 'aberto' AND janela = 'a_confirmar'`,
        lote.id,
      ),
    ).toBe(1);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'confirmacao_lote',
        lote_id: lote.id,
        validade: '2027-03-01',
        conservacao_adequada: true,
        evidencia: 'Rótulo fictício',
      }),
    );
    await rodar();
    expect(await m.contar('alertas', `item_id = ? AND estado = 'aberto'`, lote.id)).toBe(0);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'confirmacao_lote',
        lote_id: lote.id,
        conservacao_adequada: true,
        evidencia: 'Rótulo ilegível (fictício)',
      }),
    );
    m.relogio.agora += 60_000;
    await rodar();
    expect(await m.contar('alertas', `item_id = ? AND janela = 'a_confirmar'`, lote.id)).toBe(2);
    expect(await m.contar('alertas', `item_id = ? AND estado = 'aberto'`, lote.id)).toBe(1);
  });
});

describe('4. "não aplicável" e segurança alimentar', () => {
  it('alimento nunca é classificado "não aplicável" (guardião, guarda e banco)', async () => {
    const ids = await base();
    const g = await enviarEProcessar(m, {
      tipo: 'insumo_parametros',
      insumo: 'Mistura fictícia',
      insumo_id: ids.mistura,
      validade_aplicavel: 'nao_aplicavel',
    });
    expect(bloqueios(g, 'insumo.parametros')).toMatch(/só para embalagem/);
    await aprovarGrupo(m, g);
    expect(
      (
        await um<{ v: string | null }>(
          `SELECT validade_aplicavel AS v FROM insumos WHERE id = ?`,
          ids.mistura,
        )
      ).v,
    ).toBeNull();
    const versao = (
      await um<{ versao: number }>(`SELECT versao FROM insumos WHERE id = ?`, ids.mistura)
    ).versao;
    expect(
      await guardasPassam('insumo.parametros', {
        insumoId: ids.mistura,
        versaoEsperada: versao,
        validadeAplicavel: 'nao_aplicavel',
      }),
    ).toBe(false);
    expect(
      await tenta(
        `UPDATE insumos SET validade_aplicavel = 'nao_aplicavel', versao = versao + 1 WHERE id = ?`,
        ids.mistura,
      ),
    ).toBe(false);
    for (const status of [
      "validade_status = 'nao_aplicavel', validade = NULL",
      "conservacao_status = 'nao_aplicavel'",
    ])
      expect(
        await tenta(
          `INSERT INTO lotes (id, empresa_id, item_tipo, insumo_id, origem_tipo, validade, validade_status, conservacao_status, estado, saldo_milesimos, criado_em)
           SELECT 'lx', 'emp-a', 'insumo', ?, 'ajuste', '2030-01-01', 'confirmada', 'adequada', 'bloqueado', 1, 0`.replace(
            "'2030-01-01', 'confirmada', 'adequada'",
            status.startsWith('validade')
              ? "NULL, 'nao_aplicavel', 'adequada'"
              : "'2030-01-01', 'confirmada', 'nao_aplicavel'",
          ),
          ids.mistura,
        ),
        status,
      ).toBe(false);
  });

  it('embalagem "não aplicável" continua exigindo conservação confirmada', async () => {
    const ids = await base();
    await classificar(ids.pote, 'Pote fictício', 'nao_aplicavel');
    await comprar({ ...potes, conservacao_adequada: undefined }, { total_centavos: 1000 });
    const l = await loteDe(ids.pote);
    expect(l).toMatchObject({
      validade_status: 'nao_aplicavel',
      conservacao_status: 'a_confirmar',
      estado: 'bloqueado',
    });
    await comprar({ ...potes, conservacao_adequada: false }, { total_centavos: 1000 });
    expect(await loteDe(ids.pote)).toMatchObject({
      conservacao_status: 'inadequada',
      estado: 'bloqueado',
    });
    await comprar({ ...potes, conservacao_adequada: true }, { total_centavos: 1000 });
    expect(await loteDe(ids.pote)).toMatchObject({
      conservacao_status: 'adequada',
      estado: 'disponivel',
    });
  });

  it('reclassificação entre proposta e execução: compra com lote "não aplicável" é invalidada', async () => {
    const ids = await base();
    await classificar(ids.pote, 'Pote fictício', 'nao_aplicavel');
    const g = await enviarEProcessar(
      m,
      compra({ ...potes, conservacao_adequada: true }, { total_centavos: 1000 }),
    );
    await classificar(ids.pote, 'Pote fictício', 'obrigatoria');
    expect(JSON.stringify((await aprovarGrupo(m, g)).corpo)).toMatch(/OBSOLETA/);
    expect(await m.contar('lotes', `validade_status = 'nao_aplicavel'`)).toBe(0);
    expect(await m.contar('compras')).toBe(0);
  });

  it('reclassificação entre DECISÃO e EXECUÇÃO também impede o lote "não aplicável"', async () => {
    const ids = await base();
    await classificar(ids.pote, 'Pote fictício', 'nao_aplicavel');
    const g = await enviarEProcessar(
      m,
      compra({ ...potes, conservacao_adequada: true }, { total_centavos: 1000 }),
    );
    const re = await enviarEProcessar(m, {
      tipo: 'insumo_parametros',
      insumo: 'Pote fictício',
      insumo_id: ids.pote,
      validade_aplicavel: 'obrigatoria',
    });
    expect((await decidirLote(g)).status).toBe(200);
    expect((await decidirLote(re)).status).toBe(200);
    // Executa a reclassificação antes da compra (ordem adversa) e então a compra.
    const insumo = await um<{ versao: number }>(
      `SELECT versao FROM insumos WHERE id = ?`,
      ids.pote,
    );
    await m.db
      .prepare(
        `UPDATE insumos SET validade_aplicavel = 'obrigatoria', versao = versao + 1 WHERE id = ? AND versao = ?`,
      )
      .bind(ids.pote, insumo.versao)
      .run();
    await m.cron(4);
    expect(await m.contar('lotes', `validade_status = 'nao_aplicavel'`)).toBe(0);
    expect(await m.contar('compras')).toBe(0);
  });

  it('lote já liberado como "não aplicável" deixa de ser usável assim que a classificação é revogada', async () => {
    const ids = await base();
    await classificar(ids.pote, 'Pote fictício', 'nao_aplicavel');
    await comprar({ ...potes, conservacao_adequada: true }, { total_centavos: 1000 });
    const l = await loteDe(ids.pote);
    const uso = async () =>
      (
        await m.json<{ lotes: { id: string; uso: { pode_usar: boolean } }[] }>(
          'GET',
          '/api/estoque/lotes',
        )
      ).corpo.lotes.find((x) => x.id === l.id)!.uso.pode_usar;
    expect(await uso()).toBe(true);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'producao_planejada',
        receita_id: ids.receita,
        unidades: 10,
        data: HOJE,
      }),
    );
    const prod = await um<{ id: string }>(`SELECT id FROM producoes`);
    const reserva = await enviarEProcessar(m, {
      tipo: 'reserva',
      producao_id: prod.id,
      itens: [{ lote_id: l.id, quantidade: '5' }],
    });
    expect(bloqueios(reserva, 'estoque.reserva')).toBe('');
    await classificar(ids.pote, 'Pote fictício', 'obrigatoria');
    expect(await uso()).toBe(false);
    expect(JSON.stringify((await aprovarGrupo(m, reserva)).corpo)).toMatch(/OBSOLETA/);
    expect(await m.contar('reservas')).toBe(0);
    const nova = await enviarEProcessar(m, {
      tipo: 'reserva',
      producao_id: prod.id,
      itens: [{ lote_id: l.id, quantidade: '5' }],
    });
    expect(bloqueios(nova, 'estoque.reserva')).toMatch(/não liberado/);
    const versao = (await loteDe(ids.pote)).versao;
    expect(
      await guardasPassam('reserva.criar', {
        id: 'r',
        loteId: l.id,
        producaoId: prod.id,
        q: 1,
        versaoEsperada: versao,
        movimentoId: 'm',
      }),
    ).toBe(false);
    await gerarAlertasEmpresa(m.db, 'emp-a', m.relogio.agora);
    expect(
      await m.contar(
        'alertas',
        `item_id = ? AND janela = 'a_confirmar' AND estado = 'aberto'`,
        l.id,
      ),
    ).toBe(1);
  });

  it('confirmação "não aplicável" proposta antes da revogação é invalidada', async () => {
    const ids = await base();
    await comprar({ ...potes, conservacao_adequada: true }, { total_centavos: 1000 });
    const l = await loteDe(ids.pote);
    await classificar(ids.pote, 'Pote fictício', 'nao_aplicavel');
    const conf = await enviarEProcessar(m, {
      tipo: 'confirmacao_lote',
      lote_id: l.id,
      validade_nao_aplicavel: true,
      conservacao_adequada: true,
      evidencia: 'Embalagem fictícia lacrada',
    });
    expect(bloqueios(conf, 'lote.confirmar')).toBe('');
    await classificar(ids.pote, 'Pote fictício', 'obrigatoria');
    expect(JSON.stringify((await aprovarGrupo(m, conf)).corpo)).toMatch(/OBSOLETA/);
    expect(await loteDe(ids.pote)).toMatchObject({
      validade_status: 'a_confirmar',
      estado: 'bloqueado',
    });
  });
});

describe('5. caminhos críticos do guardião de estoque', () => {
  it('fornecedor semelhante exige confirmação; fornecedor_id de outra empresa ou inexistente bloqueia', async () => {
    await base();
    await comprar();
    const g = await enviarEProcessar(
      m,
      compra({}, { fornecedor: 'Atacado Fictício Filial', novo_fornecedor_confirmado: undefined }),
    );
    expect(bloqueios(g, 'compra.registrar')).toMatch(/pode ser/);
    const x = await enviarEProcessar(m, compra({}, { fornecedor_id: 'inexistente' }));
    expect(bloqueios(x, 'compra.registrar')).toMatch(/não existe/);
    // Regressão: bloqueio vindo SÓ dos itens também gera proposta bloqueada (contrato p.28).
    const y = await enviarEProcessar(m, compra({ insumo: 'Insumo inexistente fictício' }));
    expect(bloqueios(y, 'compra.registrar')).toMatch(/não cadastrado/);
    await aprovarGrupo(m, g);
    await aprovarGrupo(m, x);
    await aprovarGrupo(m, y);
    expect(await m.contar('compras')).toBe(1);
    expect(await m.contar('fornecedores')).toBe(1);
  });

  it('estorno de ajuste negativo devolve ao lote; estorno de estorno e de lote descartado são bloqueados', async () => {
    const ids = await base();
    await comprar();
    const l = await loteDe(ids.mistura);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, { ...perda(l.id, '200'), tipo: 'ajuste_negativo' }),
    );
    const aj = await um<{ id: string }>(
      `SELECT id FROM movimentos_estoque WHERE tipo = 'ajuste_negativo'`,
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'estorno',
        movimento_id: aj.id,
        evidencia: 'Recontagem fictícia',
        motivo: 'Ajuste indevido',
      }),
    );
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(2_000_000);
    const est = await um<{ id: string; tipo: string }>(
      `SELECT id, tipo FROM movimentos_estoque WHERE estorno_de = ?`,
      aj.id,
    );
    expect(est.tipo).toBe('estorno_entrada');
    expect(
      bloqueios(
        await enviarEProcessar(m, {
          tipo: 'estorno',
          movimento_id: est.id,
          evidencia: 'x fictício',
          motivo: 'tentativa',
        }),
        'estoque.estorno',
      ),
    ).toMatch(/não pode ser estornado/);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, { ...perda(l.id, '2', 'kg'), tipo: 'descarte' }),
    );
    const entrada = await um<{ id: string }>(
      `SELECT id FROM movimentos_estoque WHERE tipo = 'entrada_compra'`,
    );
    expect(
      bloqueios(
        await enviarEProcessar(m, {
          tipo: 'estorno',
          movimento_id: entrada.id,
          evidencia: 'x fictício',
          motivo: 'tentativa',
        }),
        'estoque.estorno',
      ),
    ).toMatch(/descartado/);
  });

  it('reserva: lote repetido bloqueia; liberação devolve o disponível e é única', async () => {
    const ids = await base();
    await comprar();
    const l = await loteDe(ids.mistura);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'producao_planejada',
        receita_id: ids.receita,
        unidades: 10,
        data: HOJE,
      }),
    );
    const prod = await um<{ id: string }>(`SELECT id FROM producoes`);
    const rep = await enviarEProcessar(m, {
      tipo: 'reserva',
      producao_id: prod.id,
      itens: [
        { lote_id: l.id, quantidade: '100' },
        { lote_id: l.id, quantidade: '50' },
      ],
    });
    expect(bloqueios(rep, 'estoque.reserva')).toMatch(/repetido/);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'reserva',
        producao_id: prod.id,
        itens: [{ lote_id: l.id, quantidade: '300' }],
      }),
    );
    expect((await loteDe(ids.mistura)).reservado_milesimos).toBe(300_000);
    const r = await um<{ id: string }>(`SELECT id FROM reservas`);
    const a = await enviarEProcessar(m, {
      tipo: 'liberacao_reserva',
      reserva_id: r.id,
      motivo: 'Produção adiada (fictício)',
    });
    const b = await enviarEProcessar(m, {
      tipo: 'liberacao_reserva',
      reserva_id: r.id,
      motivo: 'Produção adiada (fictício)',
    });
    await aprovarGrupo(m, a);
    await aprovarGrupo(m, b);
    expect((await loteDe(ids.mistura)).reservado_milesimos).toBe(0);
    expect(await m.contar('movimentos_estoque', `tipo = 'liberacao_reserva'`)).toBe(1);
    expect((await um<{ estado: string }>(`SELECT estado FROM reservas`)).estado).toBe('liberada');
  });

  it('realização: soma dos lotes ≠ consumo e produção já realizada bloqueiam; planejamento estima sem movimentar', async () => {
    const ids = await base();
    await comprar();
    const l = await loteDe(ids.mistura);
    const plano = await enviarEProcessar(m, {
      tipo: 'producao_planejada',
      receita_id: ids.receita,
      unidades: 30,
      data: HOJE,
    });
    const dep = JSON.stringify(
      (
        await m.json<{ proposta: unknown }>(
          'GET',
          `/api/aprovacoes/propostas/${prop(plano, 'producao.planejar').id}`,
        )
      ).corpo,
    );
    expect(dep).toMatch(/falta_estimada/);
    await aprovarGrupo(m, plano);
    const prod = await um<{ id: string }>(`SELECT id FROM producoes`);
    const realizar = (lotes: { lote_id: string; quantidade: string }[]) => ({
      tipo: 'producao_realizada',
      producao_id: prod.id,
      unidades_produzidas: 1,
      data_fabricacao: HOJE,
      evidencia: 'Registro fictício',
      consumos: [{ insumo_id: ids.mistura, quantidade: '300', unidade: 'g', lotes }],
    });
    expect(
      bloqueios(
        await enviarEProcessar(m, realizar([{ lote_id: l.id, quantidade: '200' }])),
        'producao.realizar',
      ),
    ).toMatch(/soma dos lotes/);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, realizar([{ lote_id: l.id, quantidade: '300' }])),
    );
    expect(
      bloqueios(
        await enviarEProcessar(m, realizar([{ lote_id: l.id, quantidade: '300' }])),
        'producao.realizar',
      ),
    ).toMatch(/não está "planejada"/);
    expect(await m.contar('producao_consumos')).toBe(1);
  });
});

describe('migração 0007 sobre base existente', () => {
  it('preenche chave_base dos alertas já gravados e mantém o ativo único', async () => {
    const b = await criarBancoTeste(MIGRACOES.filter((x) => x < 'migrations/0007'));
    try {
      await semearDev(b.db);
      await b.db
        .prepare(
          `INSERT INTO alertas (id, empresa_id, dominio, item_tipo, item_id, janela, chave_dedupe, criado_em)
           VALUES ('a1', 'emp-a', 'estoque_minimo', 'insumo', 'i', 'abaixo', 'estoque_minimo:i:abaixo', 0)`,
        )
        .run();
      await aplicarMigracao(b.db, 'migrations/0007_auditoria_009.sql');
      const a = await b.db
        .prepare(`SELECT chave_base FROM alertas WHERE id = 'a1'`)
        .first<{ chave_base: string }>();
      expect(a!.chave_base).toBe('estoque_minimo:i:abaixo');
      await expect(
        b.db
          .prepare(
            `INSERT INTO alertas (id, empresa_id, dominio, item_tipo, item_id, janela, chave_dedupe, chave_base, criado_em)
             VALUES ('a2', 'emp-a', 'estoque_minimo', 'insumo', 'i', 'abaixo', 'x', 'estoque_minimo:i:abaixo', 1)`,
          )
          .run(),
      ).rejects.toThrow();
    } finally {
      await b.fechar();
    }
  });
});
