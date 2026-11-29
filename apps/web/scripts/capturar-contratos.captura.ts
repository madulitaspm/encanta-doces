/* eslint-disable @typescript-eslint/no-explicit-any -- script de captura: as respostas são JSON arbitrário do Worker */
/**
 * Captura RESPOSTAS REAIS do Worker (Hono + D1 local via Miniflare, dados 100% fictícios) e as
 * grava em apps/web/src/testes/contratos/*.json. Esses arquivos são o "contrato" contra o qual os
 * validadores do front-end são testados (nenhuma resposta é escrita à mão).
 * Somente LÊ o backend (helpers de teste da API); não altera nada em apps/api.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { gerarAlertasPrazos } from '../../api/src/alertas/servico';
import {
  aprovarGrupo,
  criarMundo,
  enviarEProcessar,
  receitaFicticia,
} from '../../api/test/apoio-02a';

const DESTINO = new URL('../src/testes/contratos/', import.meta.url).pathname;
mkdirSync(DESTINO, { recursive: true });
const gravar = (nome: string, status: number, corpo: unknown) =>
  writeFileSync(`${DESTINO}${nome}.json`, JSON.stringify({ status, corpo }, null, 2) + '\n');

it('captura os contratos reais', async () => {
  const m = await criarMundo();
  const GET = async (nome: string, caminho: string, usuario = 'dona') => {
    const r = await m.json('GET', caminho, usuario);
    gravar(nome, r.status, r.corpo);
    return r.corpo as Record<string, unknown> & any;
  };
  const POST = async (nome: string, caminho: string, corpo: unknown, usuario = 'dona') => {
    const r = await m.json('POST', caminho, usuario, corpo);
    gravar(nome, r.status, r.corpo);
    return r;
  };

  // Sessão por perfil
  for (const [perfil, u] of [
    ['proprietaria', 'dev-proprietaria'],
    ['producao', 'dev-producao'],
    ['atendimento', 'dev-atendimento'],
    ['marketing', 'dev-marketing'],
  ] as const)
    await GET(`sessao-${perfil}`, '/api/sessao', u);
  gravar(
    'sessao-sem-identidade',
    (await m.req('GET', '/api/sessao', 'inexistente')).status,
    await (await m.req('GET', '/api/sessao', 'inexistente')).json(),
  );

  // Grupo A: receita com preço (propostas dependentes + decisão individual de preço)
  const A = await enviarEProcessar(m, receitaFicticia({ preco_venda_centavos: 1290 }));
  // Grupo B: outra receita (para rejeição, adiamento, revisão)
  const B = await enviarEProcessar(
    m,
    receitaFicticia({
      nome: 'Brigadeiro fictício',
      produto: { nome: 'Brigadeiro fictício' },
      itens: [{ nome: 'Chocolate fictício', quantidade: '1', unidade: 'kg' }],
    }),
  );

  await GET('aprovacoes-pendentes', '/api/aprovacoes?estado=pendente');
  await GET('aprovacoes-todas', '/api/aprovacoes');
  const grupoA = await GET('grupo-a', `/api/aprovacoes/grupos/${A.grupo.id}`);
  const grupoB = await GET('grupo-b', `/api/aprovacoes/grupos/${B.grupo.id}`);
  await GET('proposta-detalhe-pendente', `/api/aprovacoes/propostas/${grupoA.propostas[0].id}`);

  // Erros previstos
  const indiv = grupoA.propostas.find((p: any) => p.individual === 1);
  const normal = grupoA.propostas.filter((p: any) => p.individual === 0);
  const pB = grupoB.propostas[0];
  await POST('erro-decisao-versao-obsoleta', `/api/aprovacoes/propostas/${pB.id}/decisao`, {
    acao: 'adiar',
    versao: pB.versao + 5,
  });
  await POST('erro-decisao-corpo-invalido', `/api/aprovacoes/propostas/${pB.id}/decisao`, {
    acao: 'destruir',
    versao: 1,
  });
  await POST('erro-decisao-nao-encontrada', `/api/aprovacoes/propostas/nao-existe/decisao`, {
    acao: 'adiar',
    versao: 1,
  });
  await POST(
    'erro-decisao-sem-permissao',
    `/api/aprovacoes/propostas/${pB.id}/decisao`,
    { acao: 'adiar', versao: pB.versao },
    'dev-producao',
  );
  if (indiv)
    await POST('erro-lote-recusado', '/api/aprovacoes/lote', {
      propostas: [{ id: indiv.id, versao: indiv.versao }],
    });
  await POST(
    'erro-retomada-nao-aplicavel',
    `/api/aprovacoes/propostas/${pB.id}/execucao/retomar`,
    {},
  );
  gravar(
    'erro-aprovacoes-sem-permissao',
    (await m.req('GET', '/api/aprovacoes', 'dev-producao')).status,
    await (await m.req('GET', '/api/aprovacoes', 'dev-producao')).json(),
  );

  // Adiar / retomar / revisar / rejeitar em B (uma proposta por ação)
  const [b1, b2, ...resto] = grupoB.propostas;
  await POST('decisao-adiar', `/api/aprovacoes/propostas/${b1.id}/decisao`, {
    acao: 'adiar',
    versao: b1.versao,
    motivo: 'Aguardar fornecedor',
  });
  const b1depois = await GET('proposta-detalhe-adiada', `/api/aprovacoes/propostas/${b1.id}`);
  await POST('decisao-retomar', `/api/aprovacoes/propostas/${b1.id}/decisao`, {
    acao: 'retomar',
    versao: b1depois.proposta.versao,
  });
  await POST('decisao-revisar', `/api/aprovacoes/propostas/${b2.id}/decisao`, {
    acao: 'revisar',
    versao: b2.versao,
  });
  const b2depois = await GET('proposta-detalhe-em-revisao', `/api/aprovacoes/propostas/${b2.id}`);
  await POST('erro-transicao-invalida', `/api/aprovacoes/propostas/${b2.id}/decisao`, {
    acao: 'aprovar',
    versao: b2depois.proposta.versao + 0,
  }).catch(() => undefined);
  const rej = resto[0] ?? b2;
  const rejDet = await GET(
    'proposta-detalhe-antes-rejeitar',
    `/api/aprovacoes/propostas/${rej.id}`,
  );
  await POST('decisao-rejeitar', `/api/aprovacoes/propostas/${rej.id}/decisao`, {
    acao: 'rejeitar',
    versao: rejDet.proposta.versao,
    motivo: 'Não faz sentido agora',
  });
  await GET('grupo-b-apos-decisoes', `/api/aprovacoes/grupos/${B.grupo.id}`);
  // Rejeitar sem motivo é recusado pelo servidor (03D): contrato real do erro.
  await POST('erro-rejeitar-sem-motivo', `/api/aprovacoes/propostas/${rej.id}/decisao`, {
    acao: 'rejeitar',
    versao: 1,
  });
  // Paginação e filtro por guardião (03D): respostas reais, com `total` e `proximo_cursor`.
  await GET('aprovacoes-pagina-1', '/api/aprovacoes?limite=2');
  await GET('aprovacoes-por-guardiao', '/api/aprovacoes?guardiao=producao');

  // Grupo A: lote (não individuais), repetição idempotente, execução e preço individual
  const itens = normal.map((p: any) => ({ id: p.id, versao: p.versao }));
  await POST('decisao-lote', '/api/aprovacoes/lote', { propostas: itens });
  await POST('decisao-lote-repetida', '/api/aprovacoes/lote', { propostas: itens });
  await m.cron(3);
  await GET('grupo-a-apos-lote', `/api/aprovacoes/grupos/${A.grupo.id}`);
  if (indiv) {
    const iv = (await GET('proposta-individual-antes', `/api/aprovacoes/propostas/${indiv.id}`))
      .proposta;
    await POST('decisao-individual-preco', `/api/aprovacoes/propostas/${indiv.id}/decisao`, {
      acao: 'aprovar',
      versao: iv.versao,
    });
    await m.cron(3);
    await GET('proposta-individual-executada', `/api/aprovacoes/propostas/${indiv.id}`);
  }
  await GET('aprovacoes-aprovadas', '/api/aprovacoes?estado=aprovada');
  await GET('aprovacoes-pendentes-depois', '/api/aprovacoes?estado=pendente');

  // Compromissos e alertas reais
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
  await gerarAlertasPrazos(m.db, 'emp-a', m.relogio.agora);
  await GET('compromissos-proprietaria', '/api/compromissos');
  await GET('compromissos-producao', '/api/compromissos', 'dev-producao');
  await GET(
    'alertas-prazos-compromisso-proprietaria',
    '/api/alertas/prazos?dominio=compromisso&estado=aberto',
  );
  await GET(
    'alertas-prazos-compromisso-producao',
    '/api/alertas/prazos?dominio=compromisso&estado=aberto',
    'dev-producao',
  );
  await GET(
    'alertas-prazos-financeiro-proprietaria',
    '/api/alertas/prazos?dominio=vencimento_financeiro&estado=aberto',
  );
  await GET(
    'alertas-prazos-financeiro-producao',
    '/api/alertas/prazos?dominio=vencimento_financeiro&estado=aberto',
    'dev-producao',
  );
  await GET('alertas-operacionais', '/api/alertas?estado=aberto');
  await GET('indicadores-periodo', '/api/indicadores?inicio=2027-01-01&fim=2027-01-31');
  await GET('indicadores-periodo-invalido', '/api/indicadores?inicio=2027-02-01&fim=2027-01-01');
  await GET(
    'indicadores-sem-permissao',
    '/api/indicadores?inicio=2027-01-01&fim=2027-01-31',
    'dev-producao',
  );
  await m.fechar();
});
