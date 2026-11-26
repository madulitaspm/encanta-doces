/**
 * Fase 02B — compras, estoque, produção e validade (Auditoria 008).
 * Cobre T-04, T-07, T-08, T-09, T-11, T-12 e T-13 no escopo da 02B, além de identidade
 * concorrente de compras, atomicidade, reservas, consumo real, rastreabilidade de lotes,
 * validade conservadora, reconciliação e alertas. DADOS FICTÍCIOS; D1 local.
 * Relógio dos testes: 1_800_000_000_000 ms → dia local da empresa 2027-01-15.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  criarMundo,
  enviarEProcessar,
  aprovarGrupo,
  receitaFicticia,
  type Mundo,
  type GrupoResposta,
} from './apoio-02a';
import { gerarAlertasEmpresa } from '../src/alertas/servico';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const HOJE = '2027-01-15';
const prop = (g: GrupoResposta, action: string) =>
  g.propostas.find((p) => p.action_type === action)!;
const proposta = async (id: string) =>
  (
    await m.json<{
      proposta: {
        estado_decisao: string;
        estado_execucao: string;
        versao: number;
        motivo_estado: string | null;
        payload: { assumptions?: string[]; premissas?: string[] } & Record<string, unknown>;
      };
    }>('GET', `/api/aprovacoes/propostas/${id}`)
  ).corpo.proposta;
const decidir = (id: string, versao: number, usuario = 'dona') =>
  m.json('POST', `/api/aprovacoes/propostas/${id}/decisao`, usuario, { acao: 'aprovar', versao });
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

async function insumos() {
  await aprovarGrupo(m, await enviarEProcessar(m, receitaFicticia()));
  const mistura = await um<{ id: string }>(
    `SELECT id FROM insumos WHERE empresa_id = 'emp-a' AND nome = 'Mistura fictícia'`,
  );
  const pote = await um<{ id: string }>(
    `SELECT id FROM insumos WHERE empresa_id = 'emp-a' AND nome = 'Pote fictício'`,
  );
  const receita = await um<{ id: string; produto_id: string }>(
    `SELECT id, produto_id FROM receitas WHERE empresa_id = 'emp-a'`,
  );
  return { mistura: mistura.id, pote: pote.id, receita: receita.id, produto: receita.produto_id };
}

/** Chave NF-e FICTÍCIA com dígito verificador (módulo 11) calculado. */
function chaveFicticia(base43: string) {
  let soma = 0;
  let peso = 2;
  for (let i = 42; i >= 0; i--) {
    soma += Number(base43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return base43 + String(resto < 2 ? 0 : 11 - resto);
}

let seq = 0;
// Cada compra do helper tem número e DATA distintos (senão fornecedor + data + total = candidato fraco).
const compra = (extra: Record<string, unknown> = {}, item: Record<string, unknown> = {}) => ({
  tipo: 'compra',
  fornecedor: 'Atacado Fictício',
  novo_fornecedor_confirmado: true,
  numero: String(100 + ++seq),
  serie: '1',
  data_compra: `2026-12-${String(1 + (seq % 28)).padStart(2, '0')}`,
  total_centavos: 3000,
  pagamento: { forma: 'pix fictício' },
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
async function comprar(extra: Record<string, unknown> = {}, item: Record<string, unknown> = {}) {
  const g = await enviarEProcessar(m, compra(extra, item));
  await aprovarGrupo(m, g);
  return g;
}
const loteDe = (insumoId: string, ordem = 'criado_em DESC, id') =>
  um<{
    id: string;
    saldo_milesimos: number;
    reservado_milesimos: number;
    estado: string;
    versao: number;
    validade_status: string;
  }>(
    `SELECT * FROM lotes WHERE empresa_id = 'emp-a' AND insumo_id = ? ORDER BY ${ordem} LIMIT 1`,
    insumoId,
  );

/** Saldo e reservado de TODO lote = soma dos deltas dos seus movimentos (reconciliação). */
async function reconciliar() {
  const r = await m.db
    .prepare(
      `SELECT l.id, l.saldo_milesimos, l.reservado_milesimos,
              COALESCE(SUM(mv.delta_fisico), 0) AS fisico, COALESCE(SUM(mv.delta_reservado), 0) AS reservado
         FROM lotes l LEFT JOIN movimentos_estoque mv ON mv.lote_id = l.id AND mv.empresa_id = l.empresa_id
        GROUP BY l.id`,
    )
    .all<{
      id: string;
      saldo_milesimos: number;
      reservado_milesimos: number;
      fisico: number;
      reservado: number;
    }>();
  for (const l of r.results) {
    expect(l.saldo_milesimos, `saldo ${l.id}`).toBe(l.fisico);
    expect(l.reservado_milesimos, `reservado ${l.id}`).toBe(l.reservado);
  }
  return r.results.length;
}

describe('compra: documento atômico, pagamento não confirmado, custo separável', () => {
  it('Produção → Financeiro → Precificação → Planner: compra, itens, lote, movimento e custo com origem unívoca', async () => {
    const ids = await insumos();
    const g = await enviarEProcessar(m, compra());
    expect(g.propostas.map((p) => [p.action_type, p.agente_id]).sort()).toEqual([
      ['compra.registrar', 'financeiro'],
      ['custo.registrar', 'precificacao'],
      ['estoque.entrada_compra', 'producao'],
      ['fornecedor.criar', 'producao'],
    ]);
    const c = prop(g, 'compra.registrar');
    const lotes = prop(g, 'estoque.entrada_compra');
    const custo = prop(g, 'custo.registrar');
    const inseparavel = (a: string, b: string) =>
      g.dependencias.some(
        (d) => d.proposta_id === a && d.depende_de_id === b && d.inseparavel === 1,
      );
    expect(inseparavel(lotes.id, c.id)).toBe(true);
    expect(
      g.dependencias.some(
        (d) => d.proposta_id === custo.id && d.depende_de_id === c.id && d.inseparavel === 0,
      ),
    ).toBe(true);
    // Compra isolada (sem lote) é recusada: conjunto inseparável.
    expect((await decidir(c.id, c.versao)).status).toBe(409);
    await aprovarGrupo(m, g);
    const compraBd = await um<{
      id: string;
      status_pagamento: string;
      pagamento_informado: string;
    }>(`SELECT * FROM compras`);
    expect(compraBd.status_pagamento).toBe('nao_confirmado');
    expect(await m.contar('compra_itens')).toBe(1);
    const lote = await loteDe(ids.mistura);
    expect(lote).toMatchObject({
      saldo_milesimos: 2_000_000,
      estado: 'disponivel',
      validade_status: 'confirmada',
    });
    expect(await m.contar('movimentos_estoque', `tipo = 'entrada_compra'`)).toBe(1);
    const item = await um<{ id: string }>(`SELECT id FROM compra_itens`);
    expect(await m.contar('precos_insumo', 'compra_item_id = ?', item.id)).toBe(1);
    expect(await m.contar('lotes', 'compra_item_id = ?', item.id)).toBe(1);
    // Nenhuma conta a pagar (02C) e nenhum preço de venda alterado.
    expect(await m.contar('precos_produto')).toBe(0);
    expect(await m.contar('auditoria', `acao = 'compra.registrada'`)).toBe(1);
    expect(await reconciliar()).toBe(1);
  });

  it('total divergente e insumo desconhecido bloqueiam; nada é gravado', async () => {
    await insumos();
    const g = await enviarEProcessar(
      m,
      compra({
        total_centavos: 9999,
        itens: [
          {
            insumo: 'Fictício inexistente',
            quantidade: '1',
            unidade: 'kg',
            preco_total_centavos: 3000,
          },
        ],
      }),
    );
    const c = prop(g, 'compra.registrar');
    expect(c.bloqueios.join(' ')).toMatch(/TOTAL_DIVERGENTE/);
    expect(c.bloqueios.join(' ')).toMatch(/não cadastrado/);
    await aprovarGrupo(m, g);
    expect(await m.contar('compras')).toBe(0);
    expect(await m.contar('lotes')).toBe(0);
  });

  it('custo é etapa separável: falha no custo não desfaz a compra e a retomada conclui sem duplicar', async () => {
    await insumos();
    const g = await enviarEProcessar(m, compra());
    await m.db
      .prepare(
        `CREATE TRIGGER falha_custo BEFORE INSERT ON precos_insumo BEGIN SELECT RAISE(ABORT, 'FALHA_INJETADA'); END`,
      )
      .run();
    await aprovarGrupo(m, g);
    expect(await m.contar('compras')).toBe(1);
    expect(await m.contar('lotes')).toBe(1);
    const custo = prop(g, 'custo.registrar');
    expect((await proposta(custo.id)).estado_execucao).toBe('falhou');
    await m.db.prepare(`DROP TRIGGER falha_custo`).run();
    expect(
      (await m.json('POST', `/api/aprovacoes/propostas/${custo.id}/execucao/retomar`)).status,
    ).toBe(202);
    await m.cron(3);
    expect((await proposta(custo.id)).estado_execucao).toBe('concluida');
    expect(await m.contar('precos_insumo', 'compra_item_id IS NOT NULL')).toBe(1);
    expect(await m.contar('compras')).toBe(1);
  });
});

describe('T-04 e identidade de compras (Auditoria 008)', () => {
  it('mesma nota (fornecedor + número + série, normalizados) → DUPLICATA; sem compra, estoque ou custo duplicados', async () => {
    await insumos();
    await comprar({ numero: '123' });
    const g = await enviarEProcessar(m, compra({ numero: ' 000123 ' }));
    expect(prop(g, 'compra.registrar').bloqueios.join(' ')).toMatch(/DUPLICATA/);
    await aprovarGrupo(m, g);
    expect(await m.contar('compras')).toBe(1);
    expect(await m.contar('lotes')).toBe(1);
    expect(await m.contar('precos_insumo', 'compra_item_id IS NOT NULL')).toBe(1);
  });

  it('chave NF-e repetida bloqueia (proposta e restrição atômica), mesmo com fornecedor e número diferentes', async () => {
    await insumos();
    const chave = chaveFicticia('3527011234567800019955001000000123100000123');
    await comprar({ chave_nfe: chave });
    const g = await enviarEProcessar(
      m,
      compra({ chave_nfe: chave, fornecedor: 'Outro Fictício', numero: '999' }),
    );
    expect(prop(g, 'compra.registrar').bloqueios.join(' ')).toMatch(/DUPLICATA/);
    await aprovarGrupo(m, g);
    expect(await m.contar('compras')).toBe(1);
    expect(
      await tenta(
        `INSERT INTO compras (id, empresa_id, fornecedor_id, chave_nfe, data_compra, proposta_id, criado_em)
         SELECT 'x', empresa_id, fornecedor_id, chave_nfe, '2027-01-01', proposta_id, 0 FROM compras`,
      ),
    ).toBe(false);
    const invalida = await enviarEProcessar(
      m,
      compra({ chave_nfe: chave.slice(0, 43) + String((Number(chave[43]) + 1) % 10) }),
    );
    expect(prop(invalida, 'compra.registrar').bloqueios.join(' ')).toMatch(/NF-e inválida/);
  });

  it('número sem série não é chave forte: vira candidato e exige confirmação; ocorrência distinta confirmada é aceita', async () => {
    await insumos();
    await comprar({ numero: '555', serie: undefined });
    const g = await enviarEProcessar(
      m,
      compra({ numero: '555', serie: undefined, data_compra: '2027-01-11' }),
    );
    const b = prop(g, 'compra.registrar').bloqueios.join(' ');
    expect(b).toMatch(/COMPRA_A_CONFIRMAR/);
    const existente = await um<{ id: string }>(`SELECT id FROM compras`);
    await comprar({
      numero: '555',
      serie: undefined,
      data_compra: '2027-01-11',
      identidade: { tipo: 'distinta', compras_conhecidas: [existente.id] },
    });
    expect(await m.contar('compras')).toBe(2);
  });

  it('coincidência fraca (fornecedor + data + total) é só candidata, sem UNIQUE no banco', async () => {
    await insumos();
    await comprar({ numero: undefined, serie: undefined, data_compra: '2027-01-10' });
    const g = await enviarEProcessar(
      m,
      compra({ numero: undefined, serie: undefined, data_compra: '2027-01-10' }),
    );
    expect(prop(g, 'compra.registrar').bloqueios.join(' ')).toMatch(/COMPRA_A_CONFIRMAR/);
    const idx = await m.db
      .prepare(
        `SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'compras' AND sql LIKE '%UNIQUE%'`,
      )
      .all<{ sql: string }>();
    for (const i of idx.results) expect(i.sql).not.toMatch(/data_compra|total_centavos|hash/);
  });

  it('concorrência: duas propostas da mesma nota aprovadas → exatamente uma compra', async () => {
    await insumos();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'fornecedor',
        nome: 'Atacado Fictício',
        contato_oficial: 'contato fictício',
      }),
    );
    const a = await enviarEProcessar(m, compra({ numero: '777' }));
    const b = await enviarEProcessar(m, compra({ numero: '777' }));
    await aprovarGrupo(m, a);
    await aprovarGrupo(m, b);
    expect(await m.contar('compras')).toBe(1);
    expect(await m.contar('lotes')).toBe(1);
    const cb = await proposta(prop(b, 'compra.registrar').id);
    expect(cb.estado_execucao).not.toBe('concluida');
  });

  it('concorrência sem chave forte: candidato novo surgido depois da proposta exige reconfirmação', async () => {
    await insumos();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'fornecedor',
        nome: 'Atacado Fictício',
        contato_oficial: 'contato fictício',
      }),
    );
    const fraca = { numero: undefined, serie: undefined, data_compra: '2027-01-10' };
    const a = await enviarEProcessar(m, compra(fraca));
    const b = await enviarEProcessar(m, compra(fraca));
    expect(prop(a, 'compra.registrar').bloqueios).toEqual([]);
    expect(prop(b, 'compra.registrar').bloqueios).toEqual([]);
    await aprovarGrupo(m, a);
    const r = await aprovarGrupo(m, b);
    expect(await m.contar('compras')).toBe(1);
    expect(JSON.stringify(r.corpo)).toMatch(/NOVOS_CANDIDATOS/);
  });

  it('chave de idempotência presa ao conteúdo: reuso com conteúdo diferente → 409', async () => {
    await insumos();
    const corpo = (c: unknown) => ({
      tipo: 'estruturada',
      conteudo: c,
      chave_idempotencia: 'compra-ficticia-001',
    });
    const c = compra({ numero: '900' });
    expect((await m.json('POST', '/api/entradas', 'dona', corpo(c))).status).toBe(202);
    const mesma = await m.json<{ reenvio: boolean }>('POST', '/api/entradas', 'dona', corpo(c));
    expect(mesma.status).toBe(200);
    expect(mesma.corpo.reenvio).toBe(true);
    const outra = await m.json<{ erro: string }>(
      'POST',
      '/api/entradas',
      'dona',
      corpo({ ...c, numero: '901' }),
    );
    expect(outra.status).toBe(409);
    expect(outra.corpo.erro).toBe('CHAVE_IDEMPOTENCIA_CONFLITANTE');
  });
});

describe('validade conservadora, conservação e T-09', () => {
  it('sem validade → lote bloqueado; confirmação com evidência libera; histórico preservado', async () => {
    const ids = await insumos();
    await comprar({}, { validade: undefined });
    let lote = await loteDe(ids.mistura);
    expect(lote).toMatchObject({ estado: 'bloqueado', validade_status: 'a_confirmar' });
    const g = await enviarEProcessar(m, {
      tipo: 'confirmacao_lote',
      lote_id: lote.id,
      validade: '2027-02-20',
      conservacao_adequada: true,
      evidencia: 'Rótulo fictício fotografado',
    });
    await aprovarGrupo(m, g);
    lote = await loteDe(ids.mistura);
    expect(lote).toMatchObject({ estado: 'disponivel', validade_status: 'confirmada' });
    expect(await m.contar('lote_confirmacoes', 'lote_id = ?', lote.id)).toBe(1);
    // Correção direta sem confirmação registrada é recusada pelo banco.
    expect(
      await tenta(
        `UPDATE lotes SET validade = '2027-12-31', versao = versao + 1 WHERE id = ?`,
        lote.id,
      ),
    ).toBe(false);
  });

  it('T-09: no dia da validade o lote já está bloqueado para uso e reserva; alerta gerado e deduplicado', async () => {
    const ids = await insumos();
    await comprar({}, { validade: HOJE });
    const lote = await loteDe(ids.mistura);
    const l = await m.json<{
      lotes: { id: string; uso: { pode_usar: boolean; pode_reservar: boolean } }[];
    }>('GET', '/api/estoque/lotes');
    expect(l.corpo.lotes.find((x) => x.id === lote.id)!.uso).toMatchObject({
      pode_usar: false,
      pode_reservar: false,
    });
    const plano = await enviarEProcessar(m, {
      tipo: 'producao_planejada',
      receita_id: ids.receita,
      unidades: 10,
      data: HOJE,
    });
    await aprovarGrupo(m, plano);
    const prod = await um<{ id: string }>(`SELECT id FROM producoes`);
    const res = await enviarEProcessar(m, {
      tipo: 'reserva',
      producao_id: prod.id,
      itens: [{ lote_id: lote.id, quantidade: '100' }],
    });
    expect(prop(res, 'estoque.reserva').bloqueios.join(' ')).toMatch(/não liberado/);
    // Guarda do banco também recusa (sem depender do Cron).
    await gerarAlertasEmpresa(m.db, 'emp-a', m.relogio.agora);
    await gerarAlertasEmpresa(m.db, 'emp-a', m.relogio.agora);
    expect(
      await m.contar(
        'alertas',
        `dominio = 'validade_alimentar' AND item_id = ? AND estado = 'aberto'`,
        lote.id,
      ),
    ).toBe(1);
    const al = await m.json<{ alertas: { janela: string; detalhes: { acoes: string[] } }[] }>(
      'GET',
      '/api/alertas',
    );
    expect(al.corpo.alertas[0]!.janela).toBe('hoje');
    expect(al.corpo.alertas[0]!.detalhes.acoes).toContain('bloquear_oferta_e_reserva');
  });

  it('conservação inadequada ou não confirmada impede liberação', async () => {
    const ids = await insumos();
    await comprar({}, { conservacao_adequada: false });
    expect((await loteDe(ids.mistura)).estado).toBe('bloqueado');
    await comprar({}, { conservacao_adequada: undefined });
    expect((await loteDe(ids.mistura)).estado).toBe('bloqueado');
    expect(
      await tenta(
        `UPDATE lotes SET estado = 'disponivel', versao = versao + 1 WHERE insumo_id = ?`,
        ids.mistura,
      ),
    ).toBe(false);
  });

  it('"não aplicável" só com classificação explícita do insumo (embalagem)', async () => {
    const ids = await insumos();
    await comprar(
      { total_centavos: 500 },
      {
        insumo: 'Pote fictício',
        quantidade: '10',
        unidade: 'un',
        preco_total_centavos: 500,
        validade: undefined,
        conservacao_adequada: undefined,
      },
    );
    const lote = await loteDe(ids.pote);
    expect(lote.estado).toBe('bloqueado');
    const antes = await enviarEProcessar(m, {
      tipo: 'confirmacao_lote',
      lote_id: lote.id,
      validade_nao_aplicavel: true,
      conservacao_adequada: true,
      evidencia: 'Embalagem fictícia lacrada',
    });
    expect(prop(antes, 'lote.confirmar').bloqueios.join(' ')).toMatch(/classificação explícita/);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'insumo_parametros',
        insumo: 'Pote fictício',
        insumo_id: ids.pote,
        validade_aplicavel: 'nao_aplicavel',
      }),
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'confirmacao_lote',
        lote_id: lote.id,
        validade_nao_aplicavel: true,
        conservacao_adequada: true,
        evidencia: 'Embalagem fictícia lacrada',
      }),
    );
    expect(await loteDe(ids.pote)).toMatchObject({
      estado: 'disponivel',
      validade_status: 'nao_aplicavel',
    });
    // Ingrediente não classificado não aceita "não aplicável" nem por escrita direta.
    expect(
      await tenta(
        `INSERT INTO lotes (id, empresa_id, item_tipo, insumo_id, origem_tipo, validade_status, conservacao_status, estado, saldo_milesimos, criado_em)
         VALUES ('lx', 'emp-a', 'insumo', ?, 'ajuste', 'nao_aplicavel', 'adequada', 'disponivel', 1, 0)`,
        ids.mistura,
      ),
    ).toBe(false);
  });
});

describe('movimentos: T-08, perdas, descartes, ajustes e estornos', () => {
  it('T-08: saída acima do disponível é bloqueada; o banco nunca aceita saldo negativo', async () => {
    const ids = await insumos();
    await comprar();
    const lote = await loteDe(ids.mistura);
    const g = await enviarEProcessar(m, {
      tipo: 'perda',
      lote_id: lote.id,
      quantidade: '3',
      unidade: 'kg',
      evidencia: 'Contagem fictícia',
      motivo: 'Derramou',
    });
    expect(prop(g, 'estoque.perda').bloqueios.join(' ')).toMatch(/DISPONÍVEL/);
    await aprovarGrupo(m, g);
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(2_000_000);
    expect(
      await tenta(
        `UPDATE lotes SET saldo_milesimos = -1, versao = versao + 1 WHERE id = ?`,
        lote.id,
      ),
    ).toBe(false);
    expect(await tenta(`DELETE FROM lotes WHERE id = ?`, lote.id)).toBe(false);
  });

  it('perda e ajuste exigem evidência e motivo (esquema e banco); descarte é irreversível', async () => {
    const ids = await insumos();
    await comprar();
    const lote = await loteDe(ids.mistura);
    const sem = await m.json('POST', '/api/entradas', 'dona', {
      tipo: 'estruturada',
      conteudo: { tipo: 'perda', lote_id: lote.id, quantidade: '1', unidade: 'kg', motivo: 'x' },
    });
    expect(sem.status).toBe(400);
    expect(
      await tenta(
        `INSERT INTO movimentos_estoque (id, empresa_id, lote_id, tipo, quantidade_milesimos, delta_fisico, delta_reservado, referencia_tipo, referencia_id, proposta_id, criado_em) VALUES ('mx', 'emp-a', ?, 'perda', 1, -1, 0, 'ajuste', 'x', 'p', 0)`,
        lote.id,
      ),
    ).toBe(false);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'perda',
        lote_id: lote.id,
        quantidade: '500',
        unidade: 'g',
        evidencia: 'Foto fictícia',
        motivo: 'Embalagem rasgada',
      }),
    );
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(1_500_000);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'descarte',
        lote_id: lote.id,
        quantidade: '1.5',
        unidade: 'kg',
        evidencia: 'Registro fictício',
        motivo: 'Suspeita de contaminação',
      }),
    );
    expect(await loteDe(ids.mistura)).toMatchObject({ saldo_milesimos: 0, estado: 'descartado' });
    const ajuste = await enviarEProcessar(m, {
      tipo: 'ajuste_positivo',
      lote_id: lote.id,
      quantidade: '1',
      unidade: 'kg',
      evidencia: 'Recontagem fictícia',
      motivo: 'Erro de contagem',
    });
    expect(prop(ajuste, 'estoque.ajuste_positivo').bloqueios.join(' ')).toMatch(/descartado/);
    expect(
      await tenta(
        `UPDATE lotes SET estado = 'disponivel', versao = versao + 1 WHERE id = ?`,
        lote.id,
      ),
    ).toBe(false);
    await reconciliar();
  });

  it('estorno: compensatório, único, e nunca de perda/descarte/consumo', async () => {
    const ids = await insumos();
    await comprar();
    const lote = await loteDe(ids.mistura);
    const entrada = await um<{ id: string }>(
      `SELECT id FROM movimentos_estoque WHERE tipo = 'entrada_compra'`,
    );
    const a = await enviarEProcessar(m, {
      tipo: 'estorno',
      movimento_id: entrada.id,
      evidencia: 'Devolução fictícia',
      motivo: 'Lançado em duplicidade',
    });
    const b = await enviarEProcessar(m, {
      tipo: 'estorno',
      movimento_id: entrada.id,
      evidencia: 'Devolução fictícia',
      motivo: 'Lançado em duplicidade',
    });
    await aprovarGrupo(m, a);
    await aprovarGrupo(m, b);
    expect(await m.contar('movimentos_estoque', 'estorno_de = ?', entrada.id)).toBe(1);
    expect(await m.contar('movimentos_estoque', 'id = ?', entrada.id)).toBe(1); // original preservado
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(0);
    await comprar();
    const lote2 = await loteDe(ids.mistura);
    expect(lote2.id).not.toBe(lote.id);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'perda',
        lote_id: lote2.id,
        quantidade: '100',
        unidade: 'g',
        evidencia: 'Foto fictícia',
        motivo: 'Caiu',
      }),
    );
    const perda = await um<{ id: string }>(
      `SELECT id FROM movimentos_estoque WHERE tipo = 'perda'`,
    );
    const e = await enviarEProcessar(m, {
      tipo: 'estorno',
      movimento_id: perda.id,
      evidencia: 'x fictício',
      motivo: 'tentativa',
    });
    expect(prop(e, 'estoque.estorno').bloqueios.join(' ')).toMatch(/não é estornável/);
    expect(
      await tenta(`UPDATE movimentos_estoque SET quantidade_milesimos = 1 WHERE id = ?`, perda.id),
    ).toBe(false);
    await reconciliar();
  });

  it('estoque inicial: contagem com evidência cria lotes por ajuste positivo', async () => {
    const ids = await insumos();
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'estoque_inicial',
        evidencia: 'Contagem fictícia de abertura',
        itens: [
          {
            insumo: 'Mistura fictícia',
            quantidade: '1',
            unidade: 'kg',
            validade: '2027-02-01',
            conservacao_adequada: true,
          },
        ],
      }),
    );
    const lote = await loteDe(ids.mistura);
    expect(lote).toMatchObject({ saldo_milesimos: 1_000_000, estado: 'disponivel' });
    expect(
      await m.contar('movimentos_estoque', `tipo = 'ajuste_positivo' AND evidencia IS NOT NULL`),
    ).toBe(1);
  });
});

describe('produção: T-07, reservas, consumo real, rastreabilidade e T-11/T-12', () => {
  async function cenario() {
    const ids = await insumos();
    await comprar({}, { validade: '2027-02-10' });
    await comprar(
      { total_centavos: 1000 },
      {
        insumo: 'Pote fictício',
        quantidade: '20',
        unidade: 'un',
        preco_total_centavos: 1000,
        validade: undefined,
        conservacao_adequada: true,
      },
    );
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'insumo_parametros',
        insumo: 'Pote fictício',
        insumo_id: ids.pote,
        validade_aplicavel: 'nao_aplicavel',
      }),
    );
    const pote = await loteDe(ids.pote);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'confirmacao_lote',
        lote_id: pote.id,
        validade_nao_aplicavel: true,
        conservacao_adequada: true,
        evidencia: 'Embalagem fictícia lacrada',
      }),
    );
    return ids;
  }

  it('T-07: produção planejada não movimenta estoque nem cria lote', async () => {
    const ids = await cenario();
    const movs = await m.contar('movimentos_estoque');
    const lotes = await m.contar('lotes');
    const g = await enviarEProcessar(m, {
      tipo: 'producao_planejada',
      receita_id: ids.receita,
      unidades: 10,
      data: HOJE,
    });
    await aprovarGrupo(m, g);
    expect(await m.contar('producoes', `estado = 'planejada'`)).toBe(1);
    expect(await m.contar('movimentos_estoque')).toBe(movs);
    expect(await m.contar('lotes')).toBe(lotes);
  });

  it('reserva não pode ser consumida por outro destino; realização consome a própria, libera a sobra e vincula os lotes', async () => {
    const ids = await cenario();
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
    const mistura = await loteDe(ids.mistura);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'reserva',
        producao_id: prod.id,
        itens: [{ lote_id: mistura.id, quantidade: '1500' }],
      }),
    );
    expect((await loteDe(ids.mistura)).reservado_milesimos).toBe(1_500_000);
    // Outro destino (perda) só alcança o livre (500 g).
    const perda = await enviarEProcessar(m, {
      tipo: 'perda',
      lote_id: mistura.id,
      quantidade: '600',
      unidade: 'g',
      evidencia: 'Foto fictícia',
      motivo: 'Teste',
    });
    expect(prop(perda, 'estoque.perda').bloqueios.join(' ')).toMatch(/DISPONÍVEL/);
    const pote = await loteDe(ids.pote);
    const g = await enviarEProcessar(m, {
      tipo: 'producao_realizada',
      producao_id: prod.id,
      unidades_produzidas: 9,
      perdas_unidades: 1,
      data_fabricacao: HOJE,
      validade: '2027-01-20',
      conservacao_adequada: true,
      evidencia: 'Registro fictício de produção',
      consumos: [
        {
          insumo_id: ids.mistura,
          quantidade: '1.2',
          unidade: 'kg',
          lotes: [{ lote_id: mistura.id, quantidade: '1200' }],
        },
        {
          insumo_id: ids.pote,
          quantidade: '9',
          unidade: 'un',
          lotes: [{ lote_id: pote.id, quantidade: '9' }],
        },
      ],
    });
    const p = prop(g, 'producao.realizar');
    expect(p.bloqueios).toEqual([]);
    const versoesAntes = await m.contar('receita_versoes');
    await aprovarGrupo(m, g);
    expect((await proposta(p.id)).estado_execucao).toBe('concluida');
    const l = await loteDe(ids.mistura);
    expect(l).toMatchObject({ saldo_milesimos: 800_000, reservado_milesimos: 0 });
    expect(await m.contar('reservas', `estado = 'consumida'`)).toBe(1);
    expect(await m.contar('movimentos_estoque', `tipo = 'consumo_producao_reservado'`)).toBe(1);
    expect(await m.contar('movimentos_estoque', `tipo = 'liberacao_reserva'`)).toBe(1);
    const acabado = await um<{
      id: string;
      saldo_milesimos: number;
      estado: string;
      alergenicos: string;
    }>(`SELECT * FROM lotes WHERE item_tipo = 'produto'`);
    expect(acabado).toMatchObject({ saldo_milesimos: 9_000, estado: 'disponivel' });
    const alerg = JSON.parse(acabado.alergenicos) as {
      ausenciaComprovada: boolean;
      incertos: unknown[];
      contaminacaoCruzada: string;
    };
    expect(alerg.ausenciaComprovada).toBe(false);
    expect(alerg.incertos.length).toBeGreaterThan(0);
    expect(alerg.contaminacaoCruzada).toBe('nao_avaliada');
    const det = await m.json<{ consumos_de_origem: { lote_id: string }[] }>(
      'GET',
      `/api/estoque/lotes/${acabado.id}`,
    );
    expect(det.corpo.consumos_de_origem.map((x) => x.lote_id).sort()).toEqual(
      [mistura.id, pote.id].sort(),
    );
    const pr = await um<{ estado: string; unidades_produzidas: number; perdas_unidades: number }>(
      `SELECT * FROM producoes`,
    );
    expect(pr).toMatchObject({ estado: 'realizada', unidades_produzidas: 9, perdas_unidades: 1 });
    expect(await m.contar('receita_versoes')).toBe(versoesAntes); // receita não muda
    await reconciliar();
  });

  it('sem lotes informados, FEFO é SUGESTÃO marcada; vencido e a confirmar não entram', async () => {
    const ids = await cenario();
    await comprar({}, { validade: '2027-01-14' }); // vencido
    await comprar({}, { validade: '2027-01-30' }); // mais próximo válido
    await comprar({}, { validade: undefined }); // a confirmar
    const g = await enviarEProcessar(m, {
      tipo: 'producao_realizada',
      receita_id: ids.receita,
      unidades_produzidas: 1,
      data_fabricacao: HOJE,
      evidencia: 'Registro fictício',
      consumos: [{ insumo_id: ids.mistura, quantidade: '100', unidade: 'g' }],
    });
    const p = prop(g, 'producao.realizar');
    const det = await proposta(p.id);
    const texto = JSON.stringify(det.payload);
    expect(texto).toMatch(/SUGERIDOS/);
    const esperado = await um<{ id: string }>(
      `SELECT id FROM lotes WHERE insumo_id = ? AND validade = '2027-01-30'`,
      ids.mistura,
    );
    expect(texto).toContain(esperado.id);
    // Lote acabado sem validade confirmada fica bloqueado (nada é inventado).
    await aprovarGrupo(m, g);
    expect(
      (await um<{ estado: string }>(`SELECT estado FROM lotes WHERE item_tipo = 'produto'`)).estado,
    ).toBe('bloqueado');
    expect(
      (
        await um<{ saldo_milesimos: number }>(
          `SELECT saldo_milesimos FROM lotes WHERE id = ?`,
          esperado.id,
        )
      ).saldo_milesimos,
    ).toBe(1_900_000);
  });

  it('lote informado vencido é recusado (não é atribuído consumo a lote não liberado)', async () => {
    const ids = await cenario();
    await comprar({}, { validade: '2027-01-14' });
    const vencido = await um<{ id: string }>(`SELECT id FROM lotes WHERE validade = '2027-01-14'`);
    const g = await enviarEProcessar(m, {
      tipo: 'producao_realizada',
      receita_id: ids.receita,
      unidades_produzidas: 1,
      data_fabricacao: HOJE,
      evidencia: 'Registro fictício',
      consumos: [
        {
          insumo_id: ids.mistura,
          quantidade: '100',
          unidade: 'g',
          lotes: [{ lote_id: vencido.id, quantidade: '100' }],
        },
      ],
    });
    expect(prop(g, 'producao.realizar').bloqueios.join(' ')).toMatch(/não liberado/);
  });

  it('T-11: alocação muda entre proposta e decisão → realização invalidada, nada consumido', async () => {
    const ids = await cenario();
    const mistura = await loteDe(ids.mistura);
    const g = await enviarEProcessar(m, {
      tipo: 'producao_realizada',
      receita_id: ids.receita,
      unidades_produzidas: 1,
      data_fabricacao: HOJE,
      evidencia: 'Registro fictício',
      consumos: [
        {
          insumo_id: ids.mistura,
          quantidade: '1.5',
          unidade: 'kg',
          lotes: [{ lote_id: mistura.id, quantidade: '1500' }],
        },
      ],
    });
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'perda',
        lote_id: mistura.id,
        quantidade: '1',
        unidade: 'kg',
        evidencia: 'Foto fictícia',
        motivo: 'Caiu',
      }),
    );
    const r = await aprovarGrupo(m, g);
    expect(JSON.stringify(r.corpo)).toMatch(/OBSOLETA/);
    expect(await m.contar('producoes')).toBe(0);
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(1_000_000);
  });

  it('T-12: falha na realização não deixa efeito parcial; retomada conclui sem duplicar', async () => {
    const ids = await cenario();
    const mistura = await loteDe(ids.mistura);
    const g = await enviarEProcessar(m, {
      tipo: 'producao_realizada',
      receita_id: ids.receita,
      unidades_produzidas: 2,
      data_fabricacao: HOJE,
      validade: '2027-01-18',
      conservacao_adequada: true,
      evidencia: 'Registro fictício',
      consumos: [
        {
          insumo_id: ids.mistura,
          quantidade: '200',
          unidade: 'g',
          lotes: [{ lote_id: mistura.id, quantidade: '200' }],
        },
      ],
    });
    await m.db
      .prepare(
        `CREATE TRIGGER falha_vinculo BEFORE INSERT ON producao_consumos BEGIN SELECT RAISE(ABORT, 'FALHA_INJETADA'); END`,
      )
      .run();
    await aprovarGrupo(m, g);
    const p = prop(g, 'producao.realizar');
    expect((await proposta(p.id)).estado_execucao).toBe('falhou');
    expect(await m.contar('producoes')).toBe(0);
    expect(await m.contar('movimentos_estoque', `tipo LIKE 'consumo%'`)).toBe(0);
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(2_000_000);
    await m.db.prepare(`DROP TRIGGER falha_vinculo`).run();
    expect(
      (await m.json('POST', `/api/aprovacoes/propostas/${p.id}/execucao/retomar`)).status,
    ).toBe(202);
    await m.cron(3);
    await m.json('POST', `/api/aprovacoes/propostas/${p.id}/execucao/retomar`);
    await m.cron(3);
    expect(await m.contar('producoes')).toBe(1);
    expect(await m.contar('producao_consumos')).toBe(1);
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(1_800_000);
    await reconciliar();
  });
});

describe('estoque mínimo (opcional, aprovado) e alertas', () => {
  it('alerta de mínimo só após parâmetro aprovado; deduplicado; resolvido quando a condição some', async () => {
    const ids = await insumos();
    await comprar({}, { quantidade: '1', preco_total_centavos: 3000 });
    await gerarAlertasEmpresa(m.db, 'emp-a', m.relogio.agora);
    expect(await m.contar('alertas', `dominio = 'estoque_minimo'`)).toBe(0);
    await aprovarGrupo(
      m,
      await enviarEProcessar(m, {
        tipo: 'insumo_parametros',
        insumo: 'Mistura fictícia',
        insumo_id: ids.mistura,
        estoque_minimo: { quantidade: '2', unidade: 'kg' },
      }),
    );
    await gerarAlertasEmpresa(m.db, 'emp-a', m.relogio.agora);
    await gerarAlertasEmpresa(m.db, 'emp-a', m.relogio.agora);
    expect(await m.contar('alertas', `dominio = 'estoque_minimo' AND estado = 'aberto'`)).toBe(1);
    await comprar();
    await gerarAlertasEmpresa(m.db, 'emp-a', m.relogio.agora);
    expect(await m.contar('alertas', `dominio = 'estoque_minimo' AND estado = 'aberto'`)).toBe(0);
    expect(await m.contar('alertas', `dominio = 'estoque_minimo' AND estado = 'resolvido'`)).toBe(
      1,
    );
  });
});

describe('T-13: permissões e isolamento por empresa', () => {
  it('produção vê estoque e compras SEM dados de pagamento; não decide; atendimento não vê estoque', async () => {
    await insumos();
    await comprar();
    const dona = await m.json<{ compras: Record<string, unknown>[] }>(
      'GET',
      '/api/compras',
      'dona',
    );
    expect(dona.corpo.compras[0]).toHaveProperty('pagamento_informado');
    const prod = await m.json<{ compras: Record<string, unknown>[] }>(
      'GET',
      '/api/compras',
      'dev-producao',
    );
    expect(prod.status).toBe(200);
    expect(prod.corpo.compras[0]).not.toHaveProperty('pagamento_informado');
    expect(prod.corpo.compras[0]).not.toHaveProperty('status_pagamento');
    const id = prod.corpo.compras[0]!.id as string;
    expect(
      JSON.stringify((await m.json('GET', `/api/compras/${id}`, 'dev-producao')).corpo),
    ).not.toMatch(/pagamento/);
    expect((await m.json('GET', '/api/estoque', 'dev-producao')).status).toBe(200);
    expect((await m.json('GET', '/api/estoque', 'dev-atendimento')).status).toBe(403);
    expect((await m.json('GET', '/api/compras', 'dev-marketing')).status).toBe(403);
    expect(
      (
        await m.json('POST', '/api/aprovacoes/lote', 'dev-producao', {
          propostas: [{ id: 'x', versao: 1 }],
        })
      ).status,
    ).toBe(403);
  });

  it('outra empresa não vê nem afeta lotes, compras ou produções (404 / bloqueio)', async () => {
    const ids = await insumos();
    await comprar();
    const lote = await loteDe(ids.mistura);
    const compraId = (await um<{ id: string }>(`SELECT id FROM compras`)).id;
    expect((await m.json('GET', `/api/estoque/lotes/${lote.id}`, 'dona-b')).status).toBe(404);
    expect((await m.json('GET', `/api/compras/${compraId}`, 'dona-b')).status).toBe(404);
    expect(
      (await m.json<{ lotes: unknown[] }>('GET', '/api/estoque/lotes', 'dona-b')).corpo.lotes,
    ).toHaveLength(0);
    const g = await enviarEProcessar(
      m,
      {
        tipo: 'perda',
        lote_id: lote.id,
        quantidade: '1',
        unidade: 'g',
        evidencia: 'Tentativa fictícia',
        motivo: 'Isolamento',
      },
      'dona-b',
    );
    expect(prop(g, 'estoque.perda').bloqueios.join(' ')).toMatch(/inexistente/);
    await aprovarGrupo(m, g, 'dona-b');
    expect((await loteDe(ids.mistura)).saldo_milesimos).toBe(2_000_000);
    expect(
      await tenta(
        `INSERT INTO compra_itens (id, empresa_id, compra_id, insumo_id, ordem, quantidade_milesimos, dimensao, preco_total_centavos) VALUES ('cx', 'emp-b', ?, ?, 9, 1, 'massa', 1)`,
        compraId,
        ids.mistura,
      ),
    ).toBe(false);
  });
});
