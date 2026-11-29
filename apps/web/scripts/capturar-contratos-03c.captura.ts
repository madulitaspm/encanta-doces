/* eslint-disable @typescript-eslint/no-explicit-any -- script de captura: respostas são JSON arbitrário do Worker */
/**
 * Captura RESPOSTAS REAIS do Worker (Hono + D1 local, dados 100% fictícios) das telas da Fase 03C
 * (Pedidos, Financeiro, Receitas, Produção e Estoque) e as grava em
 * apps/web/src/testes/contratos/03c/*.json. Somente LÊ o backend (helpers de teste da API).
 *   pnpm exec vitest run --config apps/web/scripts/vitest.capturar-03c.config.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { aprovarGrupo, criarMundo, enviarEProcessar } from '../../api/test/apoio-02a';
import {
  cenarioProduto,
  HOJE,
  itemDoPedido,
  pedido,
  pedidoCriado,
  PRECO,
} from '../../api/test/apoio-02c';

const DESTINO = new URL('../src/testes/contratos/03c/', import.meta.url).pathname;
mkdirSync(DESTINO, { recursive: true });
const gravar = (nome: string, status: number, corpo: unknown) =>
  writeFileSync(`${DESTINO}${nome}.json`, JSON.stringify({ status, corpo }, null, 2) + '\n');

it('captura os contratos reais da 03C', async () => {
  const m = await criarMundo();
  const GET = async (nome: string, caminho: string, usuario = 'dona') => {
    const r = await m.json('GET', caminho, usuario);
    gravar(nome, r.status, r.corpo);
    return r.corpo as any;
  };
  const dono = 'dev-proprietaria';

  // ---- mundo fictício ----
  const cen = await cenarioProduto(m, 10);
  const c = await enviarEProcessar(m, {
    tipo: 'conta_financeira',
    nome: 'Conta Pix fictícia',
    tipo_conta: 'conta_pagamento',
  });
  await aprovarGrupo(m, c);
  const conta = (await m.db
    .prepare(`SELECT id FROM contas_financeiras WHERE nome = ?`)
    .bind('Conta Pix fictícia')
    .first<{ id: string }>())!.id;
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'saldo_inicial',
      conta_id: conta,
      data_referencia: '2027-01-10',
      valor_centavos: 20_000,
      evidencia: 'Extrato fictício',
    }),
  );
  await aprovarGrupo(
    m,
    await enviarEProcessar(
      m,
      pedido(cen.produto, 4, {
        cliente: { nome: 'Cliente SENTINELA_NOME', contato: 'SENTINELA_CONTATO' },
        canal: 'WhatsApp fictício',
        observacoes: 'SENTINELA_OBSERVACOES',
      }),
    ),
  );
  const p1 = await pedidoCriado(m);
  const item = await itemDoPedido(m, p1.id);
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'recebimento',
      conta_id: conta,
      data: HOJE,
      valor_centavos: PRECO,
      evidencia: 'Comprovante fictício',
      pedido_id: p1.id,
    }),
  ).catch(() => undefined);
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'entrega',
      pedido_id: p1.id,
      data_efetiva: HOJE,
      evidencia: 'Retirada fictícia',
      itens: [{ pedido_item_id: item.id, quantidade: 2 }],
    }),
  );
  await m.cron(3);

  // ---- Pedidos ----
  for (const [perfil, u] of [
    ['proprietaria', dono],
    ['atendimento', 'dev-atendimento'],
    ['producao', 'dev-producao'],
    ['marketing', 'dev-marketing'],
  ] as const) {
    await GET(`pedidos-lista-${perfil}`, '/api/pedidos', u);
    await GET(`pedido-detalhe-${perfil}`, `/api/pedidos/${p1.id}`, u);
  }
  // Paginação e filtro no servidor (03D): respostas reais, com `total` e `proximo_cursor`.
  await GET('pedidos-pagina-1-proprietaria', '/api/pedidos?limite=1', dono);
  await GET('pedidos-filtro-estado-proprietaria', '/api/pedidos?estado=entregue', dono);
  await GET('pedidos-pagina-1-producao', '/api/pedidos?limite=1', 'dev-producao');
  const det = await GET('pedido-detalhe-proprietaria', `/api/pedidos/${p1.id}`, dono);
  const entregaId = det.entregas?.[0]?.id;
  if (entregaId) {
    await GET('entrega-detalhe-proprietaria', `/api/entregas/${entregaId}`, dono);
    await GET('entrega-detalhe-producao', `/api/entregas/${entregaId}`, 'dev-producao');
  }
  await GET('ocorrencias-pendentes-proprietaria', '/api/ocorrencias-entrega', dono);
  await GET('ocorrencias-pendentes-producao', '/api/ocorrencias-entrega', 'dev-producao');
  await GET('pedido-inexistente', '/api/pedidos/nao-existe', dono);

  // ---- Financeiro ----
  for (const [perfil, u] of [
    ['proprietaria', dono],
    ['producao', 'dev-producao'],
    ['atendimento', 'dev-atendimento'],
  ] as const) {
    await GET(`fin-contas-${perfil}`, '/api/financeiro/contas', u);
    await GET(`fin-titulos-${perfil}`, '/api/financeiro/titulos', u);
    await GET(`fin-movimentos-${perfil}`, '/api/financeiro/movimentos', u);
  }
  const contas = await GET('fin-contas-proprietaria', '/api/financeiro/contas', dono);
  if (contas.contas?.[0])
    await GET('fin-conta-detalhe', `/api/financeiro/contas/${contas.contas[0].id}`, dono);
  const titulos = await GET('fin-titulos-proprietaria', '/api/financeiro/titulos', dono);
  if (titulos.titulos?.[0])
    await GET('fin-titulo-detalhe', `/api/financeiro/titulos/${titulos.titulos[0].id}`, dono);

  // ---- Receitas ----
  for (const [perfil, u] of [
    ['proprietaria', dono],
    ['producao', 'dev-producao'],
    ['atendimento', 'dev-atendimento'],
  ] as const) {
    await GET(`receitas-lista-${perfil}`, '/api/memoria/receitas', u);
    await GET(`receita-detalhe-${perfil}`, `/api/memoria/receitas/${cen.receita}`, u);
  }
  await GET('insumos-lista-proprietaria', '/api/memoria/insumos', dono);

  // ---- Produção ----
  for (const [perfil, u] of [
    ['proprietaria', dono],
    ['producao', 'dev-producao'],
    ['atendimento', 'dev-atendimento'],
  ] as const)
    await GET(`producoes-lista-${perfil}`, '/api/producoes', u);
  const prods = await GET('producoes-lista-proprietaria', '/api/producoes', dono);
  if (prods.producoes?.[0]) {
    await GET('producao-detalhe-proprietaria', `/api/producoes/${prods.producoes[0].id}`, dono);
    await GET(
      'producao-detalhe-producao',
      `/api/producoes/${prods.producoes[0].id}`,
      'dev-producao',
    );
  }

  // ---- Estoque ----
  for (const [perfil, u] of [
    ['proprietaria', dono],
    ['producao', 'dev-producao'],
    ['atendimento', 'dev-atendimento'],
  ] as const) {
    await GET(`estoque-${perfil}`, '/api/estoque', u);
    await GET(`estoque-lotes-${perfil}`, '/api/estoque/lotes', u);
    await GET(`estoque-movimentos-${perfil}`, '/api/estoque/movimentos', u);
  }
  await GET('estoque-lote-detalhe', `/api/estoque/lotes/${cen.lote}`, dono);
  await GET('estoque-lote-detalhe-producao', `/api/estoque/lotes/${cen.lote}`, 'dev-producao');
  await m.fechar();
});
