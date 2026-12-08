/** R04/R08: inteligência comercial determinística. Dados FICTÍCIOS inseridos direto no banco de teste. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarMundo, type Mundo } from './apoio-02a';
import {
  analiseDeCampanhas,
  coocorrencia,
  ritmoContraMeta,
  sugestoesDeVenda,
} from '../src/comercial/inteligencia';

let m: Mundo;
beforeEach(async () => {
  m = await criarMundo();
});
afterEach(async () => m.fechar());

const run = (sql: string, ...p: unknown[]) =>
  m.db
    .prepare(sql)
    .bind(...p)
    .run();

async function produto(id: string, nome: string, categoria: string, preco: number) {
  await run(
    `INSERT INTO produtos (id, empresa_id, nome, nome_normalizado, categoria, criado_em) VALUES (?, 'emp-a', ?, ?, ?, 1)`,
    id,
    nome,
    nome.toLowerCase(),
    categoria,
  );
  await run(
    `INSERT INTO precos_produto (id, empresa_id, produto_id, preco_centavos, proposta_id, registrado_em) VALUES (?, 'emp-a', ?, ?, 'x', 1)`,
    `pp-${id}`,
    id,
    preco,
  );
}
async function pedidoCom(id: string, data: string, estado: string, itens: string[]) {
  await run(
    `INSERT INTO pedidos (id, empresa_id, origem, data_pedido, data_entrega_prevista, modalidade, estado, proposta_id, criado_em)
     VALUES (?, 'emp-a', 'balcao', ?, ?, 'retirada', ?, 'x', 1)`,
    id,
    data,
    data,
    estado,
  );
  let ordem = 1;
  for (const p of itens)
    await run(
      `INSERT INTO pedido_itens (id, empresa_id, pedido_id, ordem, produto_id, quantidade, preco_unitario_centavos, produto_versao, total_centavos)
       VALUES (?, 'emp-a', ?, ?, ?, 1, 1000, 1, 1000)`,
      `${id}-${ordem}`,
      id,
      ordem++,
      p,
    );
}

describe('co-ocorrência, combos, venda cruzada e upsell', () => {
  it('conta só pedidos vigentes e marca tudo como comprovado; upsell é estimativa', async () => {
    await produto('p1', 'Brigadeiro', 'doces', 500);
    await produto('p2', 'Beijinho', 'doces', 600);
    await produto('p3', 'Bolo de pote', 'bolos', 1500);
    await pedidoCom('o1', '2027-01-01', 'confirmado', ['p1', 'p2']);
    await pedidoCom('o2', '2027-01-02', 'entregue', ['p1', 'p2', 'p3']);
    await pedidoCom('o3', '2027-01-03', 'cancelado', ['p1', 'p2']);
    await pedidoCom('o4', '2027-01-04', 'rascunho', ['p1', 'p3']);
    const co = await coocorrencia(m.db, 'emp-a');
    expect(co.total_pedidos).toBe(2);
    expect(co.pares[0]).toMatchObject({
      produto_a: 'p1',
      produto_b: 'p2',
      pedidos_juntos: 2,
      evidencia: 'comprovado',
    });
    expect(co.pares).toHaveLength(1);
    const s = await sugestoesDeVenda(m.db, 'emp-a');
    expect(s.combos[0]!.nomes).toEqual(['Brigadeiro', 'Beijinho']);
    expect(s.venda_cruzada[0]).toMatchObject({
      ao_levar: 'p1',
      oferecer: 'p2',
      confianca_pb: 10_000,
    });
    expect(s.upsell).toEqual([
      expect.objectContaining({
        de: 'p1',
        para: 'p2',
        diferenca_centavos: 100,
        evidencia: 'estimativa',
      }),
    ]);
    expect(s.aviso).toMatch(/Poucos pedidos/);
    // período filtra
    expect((await coocorrencia(m.db, 'emp-a', { inicio: '2027-01-02' })).pares).toHaveLength(0);
  });
});

describe('ritmo × meta (puro)', () => {
  const meta = {
    id: 'm',
    nome: 'Janeiro',
    categoria: 'faturamento',
    inicio: '2027-01-01',
    fim: '2027-01-10',
    alvo: 1000,
    status: 'ativa',
  };
  it('previsto, projeção linear (estimativa) e situação', () => {
    const [a] = ritmoContraMeta([{ ...meta, progresso: 300 }], '2027-01-05');
    expect(a).toMatchObject({
      dias_total: 10,
      dias_decorridos: 5,
      previsto_ate_hoje: 500,
      projecao_linear: 600,
      projecao_atinge_alvo: false,
      situacao: 'abaixo_do_ritmo',
      evidencia_projecao: 'estimativa',
    });
    expect(ritmoContraMeta([{ ...meta, progresso: 600 }], '2027-01-05')[0]!.situacao).toBe(
      'no_ritmo',
    );
    expect(ritmoContraMeta([{ ...meta, progresso: 1000 }], '2027-01-05')[0]!.situacao).toBe(
      'atingida',
    );
    expect(ritmoContraMeta([{ ...meta, progresso: 0 }], '2026-12-20')[0]).toMatchObject({
      situacao: 'nao_iniciada',
      projecao_linear: null,
    });
    expect(
      ritmoContraMeta(
        [
          { ...meta, categoria: 'producao', progresso: 1 },
          { ...meta, status: 'encerrada', progresso: 1 },
        ],
        '2027-01-05',
      ),
    ).toHaveLength(0);
  });
});

describe('campanhas: correlação, nunca atribuição', () => {
  it('compara janelas e mantém vendas atribuídas em 0', async () => {
    await produto('p1', 'Brigadeiro', 'doces', 500);
    await run(
      `INSERT INTO conteudos (id, empresa_id, categoria, titulo, plataforma, formato, data_prevista, status, proposta_id, criado_em, atualizado_em)
       VALUES ('c1', 'emp-a', 'campanha', 'Páscoa fictícia', 'instagram', 'feed', '2027-01-10', 'rascunho', 'x', 1, 1)`,
    );
    await pedidoCom('a1', '2027-01-08', 'confirmado', ['p1']);
    await pedidoCom('d1', '2027-01-11', 'confirmado', ['p1']);
    await pedidoCom('d2', '2027-01-12', 'entregue', ['p1']);
    const [c] = await analiseDeCampanhas(m.db, 'emp-a', 7);
    expect(c).toMatchObject({
      pedidos_antes: 1,
      pedidos_depois: 2,
      vendas_atribuidas_centavos: 0,
      atribuicao: 'nao_comprovada',
      evidencia: 'correlacao',
    });
  });
});

describe('rota /api/comercial/inteligencia', () => {
  it('exige financeiro:ler e valida o período', async () => {
    expect((await m.req('GET', '/api/comercial/inteligencia', 'dona')).status).toBe(200);
    expect(
      (await m.req('GET', '/api/comercial/inteligencia?inicio=2027-02-01&fim=2027-01-01', 'dona'))
        .status,
    ).toBe(400);
    expect((await m.req('GET', '/api/comercial/inteligencia?janela=99', 'dona')).status).toBe(400);
    const r = await m.json<{ calculado_sem_ia: boolean; vendas: { combos: unknown[] } }>(
      'GET',
      '/api/comercial/inteligencia',
      'dona',
    );
    expect(r.corpo.calculado_sem_ia).toBe(true);
    expect(r.corpo.vendas.combos).toEqual([]);
  });
});

describe('R07: histórico da automação', () => {
  it('lista execuções sem payload nem texto de erro e aponta as interrompidas (lease vencido)', async () => {
    const agora = Date.now();
    await run(
      `INSERT INTO tarefas (id, tipo, payload, status, tentativas, max_tentativas, lease_dono, lease_ate, proxima_tentativa_em, ultimo_erro, criado_em, atualizado_em, empresa_id)
       VALUES ('t1', 'social.publicar', '{"segredo":"x"}', 'executando', 1, 5, 'w1', ?, ?, 'erro interno', 1, ?, 'emp-a')`,
      agora - 60_000,
      agora,
      agora,
    );
    const r = await m.json<{ interrompidas: number; tarefas: Record<string, unknown>[] }>(
      'GET',
      '/api/automacao/historico',
      'dona',
    );
    expect(r.status).toBe(200);
    expect(r.corpo.interrompidas).toBe(1);
    expect(r.corpo.tarefas[0]).toMatchObject({ id: 't1', interrompida: true, com_erro: true });
    expect(JSON.stringify(r.corpo)).not.toContain('segredo');
    expect(JSON.stringify(r.corpo)).not.toContain('erro interno');
  });
});

describe('F05: venda atribuída só com evidência verificável', () => {
  it('pedido_origem passa pela Central; sem evidência nada é atribuído; origem é imutável', async () => {
    const { aprovarGrupo, enviarEProcessar } = await import('./apoio-02a');
    await produto('p1', 'Brigadeiro', 'doces', 500);
    await run(
      `INSERT INTO conteudos (id, empresa_id, categoria, titulo, plataforma, formato, data_prevista, status, proposta_id, criado_em, atualizado_em)
       VALUES ('c1', 'emp-a', 'campanha', 'Páscoa fictícia', 'instagram', 'feed', '2027-01-10', 'rascunho', 'x', 1, 1)`,
    );
    await pedidoCom('d1', '2027-01-11', 'confirmado', ['p1']);
    let [c] = await analiseDeCampanhas(m.db, 'emp-a', 7);
    expect(c).toMatchObject({ vendas_atribuidas_centavos: 0, atribuicao: 'nao_comprovada' });
    const g = await enviarEProcessar(m, {
      tipo: 'pedido_origem',
      pedido_id: 'd1',
      campanha_id: 'c1',
      evidencia_tipo: 'cupom',
      referencia: 'PASCOA10',
    });
    expect(await m.contar('pedido_origens')).toBe(0); // nada vale antes da aprovação
    await aprovarGrupo(m, g);
    expect(await m.contar('pedido_origens')).toBe(1);
    [c] = await analiseDeCampanhas(m.db, 'emp-a', 7);
    expect(c).toMatchObject({
      pedidos_com_evidencia: 1,
      vendas_atribuidas_centavos: 1000,
      atribuicao: 'comprovada_por_evidencia',
      evidencia: 'correlacao',
    });
    await expect(m.db.prepare(`UPDATE pedido_origens SET campanha_id = 'x'`).run()).rejects.toThrow(
      /HISTORICO_IMUTAVEL/,
    );
    const dup = await enviarEProcessar(m, {
      tipo: 'pedido_origem',
      pedido_id: 'd1',
      campanha_id: 'c1',
      evidencia_tipo: 'cupom',
      referencia: 'OUTRO10',
    });
    const rej = await aprovarGrupo(m, dup);
    expect((rej as { status: number }).status).toBe(409);
    expect(await m.contar('pedido_origens')).toBe(1);
  });
});
